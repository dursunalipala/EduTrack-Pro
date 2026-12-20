create table private.meeting_minutes_versions (
 id uuid primary key default gen_random_uuid(),
 meeting_id uuid not null references public.meeting_minutes(meeting_id) on delete cascade,
 version int not null check(version>0),
 draft text not null check(char_length(draft) between 10 and 30000),
 status text not null default 'open' check(status in ('open','superseded','final')),
 created_by uuid not null, created_at timestamptz not null default now(),
 finalized_by uuid, finalized_at timestamptz, unique(meeting_id,version)
);
create unique index meeting_minutes_current_review_v1 on private.meeting_minutes_versions(meeting_id) where status in ('open','final');
create table private.meeting_minutes_votes (
 review_id uuid not null references private.meeting_minutes_versions(id) on delete cascade,
 user_id uuid not null,
 choice text not null default 'pending' check(choice in ('pending','approve','change','oppose')),
 note text not null default '' check(char_length(note)<=4000),
 responded_at timestamptz, primary key(review_id,user_id)
);
create table private.meeting_minutes_early_approval_archive (
 meeting_id uuid primary key, draft_text text not null, approved_text text, approved_by uuid, approved_at timestamptz, archived_at timestamptz not null default now()
);
alter table private.meeting_minutes_versions enable row level security;
alter table private.meeting_minutes_votes enable row level security;
alter table private.meeting_minutes_early_approval_archive enable row level security;
revoke all on private.meeting_minutes_versions,private.meeting_minutes_votes,private.meeting_minutes_early_approval_archive from public,anon,authenticated;

-- A meeting that never started cannot have a valid final record. Preserve its original approval and text.
with archived as (
 insert into private.meeting_minutes_early_approval_archive(meeting_id,draft_text,approved_text,approved_by,approved_at)
 select n.meeting_id,n.draft_text,n.approved_text,n.approved_by,n.approved_at
 from public.meeting_minutes n join public.meetings m on m.id=n.meeting_id
 where n.status='approved' and m.status in ('requested','scheduled')
 returning *
)
update public.meeting_minutes n set status='draft',draft_text=coalesce(nullif(a.approved_text,''),a.draft_text),
 approved_text=null,approved_by=null,approved_at=null,updated_at=now()
 from archived a where n.meeting_id=a.meeting_id;

revoke insert,update,delete on public.meeting_minutes from anon,authenticated;

create function public.meeting_minutes_review_v1(p_meeting uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare 
 u uuid:=auth.uid(); m public.meetings%rowtype; n public.meeting_minutes%rowtype;
 v private.meeting_minutes_versions%rowtype; actor text; manage boolean; draft text; choice_ text; note_ text;
 recipients uuid[]; prior_recipients uuid[]; unresolved int; response_list jsonb; approved_count int; total_count int;
begin
 if u is null or p_action is null or p_action not in ('read','save','publish','vote','finalize')
    or jsonb_typeof(p_data) is distinct from 'object' or char_length(p_data::text)>125000 then
    raise exception 'Geçersiz tutanak işlemi.';
 end if;
 if p_action='read' then select * into m from public.meetings where id=p_meeting;
 else select * into m from public.meetings where id=p_meeting for update; end if;
 if not found then raise exception 'Toplantı erişimi yok.' using errcode='42501'; end if;
 select w.role into actor from public.workspace_members w where w.workspace_id=m.workspace_id and w.user_id=u and w.is_active and w.archived_at is null;
 if actor is null or (actor<>'owner' and m.created_by is distinct from u and m.chair_user_id is distinct from u and
 not exists(select 1 from public.meeting_participants p where p.meeting_id=m.id and p.user_id=u)) then
 raise exception 'Toplantı erişimi yok.' using errcode='42501'; end if;
 manage:=coalesce(actor='owner' or (actor='manager' and (m.created_by=u or m.chair_user_id=u)),false);
 select * into n from public.meeting_minutes where meeting_id=m.id;
 select * into v from private.meeting_minutes_versions where meeting_id=m.id and status in ('open','final');
 select array_agg(p.user_id order by p.user_id) filter(where p.attendance='present'),
 count(*) filter(where p.attendance is null or p.attendance='unknown')
 into recipients,unresolved from public.meeting_participants p
 join public.workspace_members w on w.user_id=p.user_id and w.workspace_id=m.workspace_id and w.is_active and w.archived_at is null
 where p.meeting_id=m.id;
 if v.id is not null and (manage or exists(select 1 from private.meeting_minutes_votes z where z.review_id=v.id and z.user_id=u)) then
  select count(*) filter(where z.choice='approve'),count(*),array_agg(z.user_id order by z.user_id),
  coalesce(jsonb_agg(jsonb_build_object('id',z.user_id,'name',coalesce(pr.full_name,'Katılımcı'),'choice',z.choice,'note',z.note) order by pr.full_name) filter(where manage or z.user_id=u),'[]'::jsonb)
  into approved_count,total_count,prior_recipients,response_list
  from private.meeting_minutes_votes z left join public.profiles pr on pr.id=z.user_id where z.review_id=v.id;
 end if;
 if p_action='read' then
  return jsonb_build_object('manage',manage and m.status<>'cancelled','draft',case when manage then n.draft_text else null end,
   'savedAt',case when manage then n.updated_at else null end,
   'finalText',case when n.status='approved' then n.approved_text end,'legacy',n.status='approved' and v.id is null,
   'ready',coalesce(cardinality(recipients),0) between 2 and 100 and unresolved=0 and m.status in ('minutes_pending','completed'),
   'rosterMatches',unresolved=0 and recipients is not distinct from prior_recipients,
   'review',case when response_list is not null then jsonb_build_object('id',v.id,'version',v.version,'status',v.status,'draft',v.draft,'votes',response_list,'total',total_count,'approved',approved_count) end);
 end if;
 if m.status='cancelled' or n.status='approved' then raise exception 'Bu tutanak değiştirilemez.'; end if;
 if p_action='vote' then
  choice_:=p_data->>'choice'; note_:=trim(coalesce(p_data->>'note',''));
  if v.id is null or v.status<>'open' or p_data->>'reviewId' is distinct from v.id::text then raise exception 'Bu sürüm artık oylamaya açık değil.'; end if;
  if choice_ is null or choice_ not in ('approve','change','oppose') or length(note_)>4000 or (choice_<>'approve' and length(note_)<3) then raise exception 'Düzenleme veya itiraz gerekçesini yazın.';end if;
  update private.meeting_minutes_votes z set choice=choice_,note=note_,responded_at=now() where z.review_id=v.id and z.user_id=u;
  if not found then raise exception 'Bu tutanak oylamasının katılımcısı değilsiniz.' using errcode='42501'; end if;
  return jsonb_build_object('ok',true);
 end if;
 if not manage then raise exception 'Bu işlem toplantı yöneticisine aittir.' using errcode='42501'; end if;
 if p_data->>'reviewId' is distinct from v.id::text then raise exception 'Tutanak sürümü değişti. Ekranı yeniden açın.'; end if;
 if p_action='save' then
  if (p_data->>'savedAt')::timestamptz is distinct from n.updated_at then raise exception 'Taslak başka bir oturumda değişti. Ekranı yeniden açın.'; end if;
  draft:=trim(coalesce(p_data->>'draft',''));
  if length(draft) not between 10 and 30000 then raise exception 'Tutanak 10–30.000 karakter olmalı.'; end if;
  if n.draft_text is distinct from draft then
   update private.meeting_minutes_versions set status='superseded' where id=v.id and status='open';
   insert into public.meeting_minutes(meeting_id,draft_text,status,updated_at) values(m.id,draft,'draft',clock_timestamp())
   on conflict(meeting_id) do update set draft_text=excluded.draft_text,updated_at=excluded.updated_at;
  end if;
  return jsonb_build_object('ok',true);
 end if;
 if m.status not in ('minutes_pending','completed') or coalesce(cardinality(recipients),0) not between 2 and 100 or unresolved<>0 then
  raise exception 'Önce toplantıyı bitirin ve tüm yoklamayı tamamlayın. En az iki katılımcı gerekli.';
 end if;
 if p_action='publish' then
  if (p_data->>'savedAt')::timestamptz is distinct from n.updated_at then raise exception 'Taslak değişti. Ekranı yeniden açın.'; end if;
  if n.meeting_id is null or length(n.draft_text) not between 10 and 30000 then raise exception 'Önce tutanak taslağını kaydedin.'; end if;
  if v.id is not null and v.draft=n.draft_text and recipients is not distinct from prior_recipients then
    return jsonb_build_object('ok',true,'duplicate',true);
  end if;
  update private.meeting_minutes_versions set status='superseded' where id=v.id and status='open';
  insert into private.meeting_minutes_versions(meeting_id,version,draft,created_by)
   select m.id,coalesce(max(q.version),0)+1,n.draft_text,u from private.meeting_minutes_versions q where q.meeting_id=m.id
   returning * into v;
  insert into private.meeting_minutes_votes(review_id,user_id) select v.id,unnest(recipients);
  insert into public.user_notifications(workspace_id,recipient_id,kind,title,payload)
   select m.workspace_id,x,'meeting_minutes_review','Tutanak taslağı onaya açıldı',
   jsonb_build_object('meeting_id',m.id,'body','Toplantı tutanağını inceleyip yanıtınızı bildirin.') from unnest(recipients) x;
  return jsonb_build_object('ok',true);
 end if;
 if v.id is null or v.status<>'open' or n.draft_text is distinct from v.draft or
    recipients is distinct from prior_recipients or coalesce(total_count,0)<2 or approved_count<>total_count then
  raise exception 'Güncel sürümü tüm katılımcılar onaylamadan tutanak kesinleşmez. Yoklama değiştiyse yeniden sunun.';
 end if;
 update private.meeting_minutes_versions set status='final',finalized_by=u,finalized_at=now() where id=v.id;
 update public.meeting_minutes set status='approved',approved_text=v.draft,approved_by=u,approved_at=now(),updated_at=now()
 where meeting_id=m.id;
 return jsonb_build_object('ok',true);
end;
$$;
revoke all on function public.meeting_minutes_review_v1(uuid,text,jsonb) from public,anon;
grant execute on function public.meeting_minutes_review_v1(uuid,text,jsonb) to authenticated;
alter policy meeting_minutes_select on public.meeting_minutes using (public.can_view_meeting(meeting_id) and (status='approved' or public.can_manage_meeting(meeting_id)));