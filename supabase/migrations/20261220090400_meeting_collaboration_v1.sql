
create table private.meeting_review_versions (
 id uuid primary key default gen_random_uuid(),
 decision_id uuid not null references public.meeting_decisions(id) on delete cascade,
 version integer not null check(version>0),
 draft text not null check(char_length(draft) between 3 and 12000),
 due_date date,
 status text not null default 'open' check(status in ('open','superseded','final')),
 created_by uuid not null,
 created_at timestamptz not null default now(),
 finalized_at timestamptz,
 unique(decision_id,version)
);
create unique index meeting_review_single_open on private.meeting_review_versions(decision_id) where status='open';
create table private.meeting_review_responses (
 review_id uuid not null references private.meeting_review_versions(id) on delete cascade,
 user_id uuid not null,
 choice text not null default 'pending' check(choice in ('pending','approve','change','oppose')),
 note text not null default '' check(char_length(note)<=4000),
 responded_at timestamptz,
 primary key(review_id,user_id)
);
alter table private.meeting_review_versions enable row level security;
alter table private.meeting_review_responses enable row level security;
revoke all on private.meeting_review_versions,private.meeting_review_responses from public,anon,authenticated;

create function public.meeting_collaboration_v1(p_meeting uuid, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
 u uuid:=auth.uid(); m public.meetings%rowtype; d public.meeting_decisions%rowtype; rv private.meeting_review_versions%rowtype;
 actor text; manage boolean; target uuid; recipients uuid[]; response text; response_note text; draft text; next_version integer; result jsonb;
begin
 if u is null or jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text)>16000
  or p_action not in ('read','invite','rsvp','attendance','publish','vote','finalize') then
  raise exception 'Geçersiz toplantı işlemi.';
 end if;
 if p_action='read' then select * into m from public.meetings where id=p_meeting;
 else select * into m from public.meetings where id=p_meeting for update; end if;
 if not found then raise exception 'Toplantı erişimi yok.' using errcode='42501'; end if;
 select w.role into actor from public.workspace_members w
 where w.workspace_id=m.workspace_id and w.user_id=u and w.is_active and w.archived_at is null;
 if actor is null or (actor<>'owner' and m.created_by is distinct from u and m.chair_user_id is distinct from u and
  not exists(select 1 from public.meeting_participants p where p.meeting_id=m.id and p.user_id=u)) then
  raise exception 'Toplantı erişimi yok.' using errcode='42501';
 end if;
 manage:=actor='owner' or (actor='manager' and (m.created_by=u or m.chair_user_id=u));
 manage:=coalesce(manage,false);
 if p_action='read' then
  return jsonb_build_object('manage',manage,
   'participants',coalesce((select jsonb_agg(jsonb_build_object('id',p.user_id,'name',coalesce(pr.full_name,'Katılımcı'),'invitation',p.invitation_status,'attendance',p.attendance) order by pr.full_name) from public.meeting_participants p left join public.profiles pr on pr.id=p.user_id where p.meeting_id=m.id and (manage or p.user_id=u)), '[]'::jsonb),
   'reviews',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'decision',r.decision_id,'version',r.version,'draft',r.draft,'status',r.status,'due',r.due_date,
    'responses',coalesce((select jsonb_agg(jsonb_build_object('id',z.user_id,'name',coalesce(pr.full_name,'Katılımcı'),'choice',z.choice,'note',z.note) order by pr.full_name) from private.meeting_review_responses z left join public.profiles pr on pr.id=z.user_id where z.review_id=r.id and (manage or z.user_id=u)),'[]'::jsonb)))
    from private.meeting_review_versions r join public.meeting_decisions q on q.id=r.decision_id
    where q.meeting_id=m.id and r.status<>'superseded' and (manage or exists(select 1 from private.meeting_review_responses z where z.review_id=r.id and z.user_id=u))), '[]'::jsonb));
 end if;
 if m.status='cancelled' then raise exception 'İptal edilen toplantı değiştirilemez.'; end if;
 if p_action='rsvp' then
  response:=p_data->>'choice';
  if response is null or response not in ('accepted','declined') then raise exception 'Davet yanıtı geçersiz.'; end if;
  if m.status not in ('requested','scheduled') then raise exception 'Davet yanıtı kapandı.'; end if;
  update public.meeting_participants set invitation_status=response where meeting_id=m.id and user_id=u;
  if not found then raise exception 'Bu davetin alıcısı değilsiniz.' using errcode='42501'; end if;
  return jsonb_build_object('ok',true);
 end if;
 if p_action='vote' then
  response:=p_data->>'choice';response_note:=trim(coalesce(p_data->>'note',''));
  if response is null or response not in ('approve','change','oppose') or length(response_note)>4000 or
     (response<>'approve' and length(response_note)<3) then raise exception 'Düzenleme veya itiraz gerekçesini yazın.'; end if;
  select r.* into rv from private.meeting_review_versions r join public.meeting_decisions q on q.id=r.decision_id
   where r.id=(p_data->>'reviewId')::uuid and q.meeting_id=m.id and r.status='open' and q.status='draft';
  if not found then raise exception 'Bu karar sürümü artık oylamaya açık değil.'; end if;
  update private.meeting_review_responses z set choice=response,note=response_note,responded_at=now()
   where z.review_id=rv.id and z.user_id=u;
  if not found then raise exception 'Bu taslağın alıcısı değilsiniz.' using errcode='42501'; end if;
  return jsonb_build_object('ok',true);
 end if;
 if not manage then raise exception 'Bu işlem toplantı yöneticisine aittir.' using errcode='42501'; end if;
 if p_action='invite' then
  target:=(p_data->>'userId')::uuid;
  if target is null or target=u or m.status not in ('requested','scheduled') or not exists(select 1 from public.workspace_members w where w.workspace_id=m.workspace_id and w.user_id=target and w.is_active and w.archived_at is null) then
   raise exception 'Davet alıcısı veya toplantı durumu geçersiz.';
  end if;
  insert into public.meeting_participants(meeting_id,user_id,invitation_status,attendance)
   values(m.id,target,'invited','unknown') on conflict do nothing;
  if not found then return jsonb_build_object('ok',true,'duplicate',true); end if;
  insert into public.user_notifications(workspace_id,recipient_id,kind,title,payload)
   values(m.workspace_id,target,'meeting_invite','Toplantı daveti',jsonb_build_object('meeting_id',m.id,'body','Katılım durumunuzu toplantı ekranında bildirebilirsiniz.'));
  return jsonb_build_object('ok',true);
 elsif p_action='attendance' then
  response:=p_data->>'choice';target:=(p_data->>'userId')::uuid;
  if response is null or response not in ('unknown','present','absent','excused') or m.status not in ('in_progress','minutes_pending','completed') then raise exception 'Yoklama işlemi bu durumda yapılamaz.'; end if;
  update public.meeting_participants set attendance=response where meeting_id=m.id and user_id=target;
  if not found then
   if target=u and response='present' then
    insert into public.meeting_participants(meeting_id,user_id,invitation_status,attendance) values(m.id,u,'accepted','present');
   else raise exception 'Katılımcı bulunamadı.'; end if;
  end if;
  return jsonb_build_object('ok',true);
 elsif p_action='publish' then
  if m.status not in ('in_progress','minutes_pending','completed') then raise exception 'Taslak ancak toplantı başladıktan sonra sunulur.'; end if;
  select * into d from public.meeting_decisions where meeting_id=m.id and id=(p_data->>'decisionId')::uuid for update;
  if not found or d.status<>'draft' then raise exception 'Yalnızca kayıtlı karar taslakları sunulur.'; end if;
  if p_data->>'previousReviewId' is distinct from (
    select id::text from private.meeting_review_versions where decision_id=d.id and status='open'
  ) then raise exception 'Karar sürümü değişmiş; ekranı yeniden açın.'; end if;
  draft:=trim(coalesce(p_data->>'draft',d.decision_text));
  if length(draft)<3 or length(draft)>12000 then raise exception 'Karar metni 3–12.000 karakter olmalı.'; end if;
  select array_agg(p.user_id) into recipients from public.meeting_participants p
   join public.workspace_members w on w.user_id=p.user_id and w.workspace_id=m.workspace_id and w.is_active and w.archived_at is null
   where p.meeting_id=m.id and p.attendance='present';
  if coalesce(cardinality(recipients),0) not between 1 and 100 then raise exception 'Önce yoklamada katılan kişileri işaretleyin (1–100).'; end if;
  select coalesce(max(version),0)+1 into next_version from private.meeting_review_versions where decision_id=d.id;
  update private.meeting_review_versions set status='superseded' where decision_id=d.id and status='open';
  update public.meeting_decisions set decision_text=draft where id=d.id;
  insert into private.meeting_review_versions(decision_id,version,draft,due_date,created_by) values(d.id,next_version,draft,d.due_date,u) returning * into rv;
  insert into private.meeting_review_responses(review_id,user_id) select rv.id, unnest(recipients);
  insert into public.user_notifications(workspace_id,recipient_id,kind,title,payload)
   select m.workspace_id,x,'meeting_decision_review','Karar taslağı görüşe açıldı',jsonb_build_object('meeting_id',m.id,'body','Taslağı inceleyip onay, düzenleme önerisi veya itiraz ile yanıtlayabilirsiniz.') from unnest(recipients) x;
  return jsonb_build_object('ok',true,'version',rv.version,'count',cardinality(recipients));
 elsif p_action='finalize' then
  select r.* into rv from private.meeting_review_versions r join public.meeting_decisions q on q.id=r.decision_id
   where q.meeting_id=m.id and r.id=(p_data->>'reviewId')::uuid and r.status='open';
  if not found then raise exception 'Bu karar sürümü açık değil.'; end if;
  if not exists(select 1 from private.meeting_review_responses where review_id=rv.id) or
     exists(select 1 from private.meeting_review_responses where review_id=rv.id and choice<>'approve')
  then raise exception 'Bu sürümü tüm alıcılar onaylamadan karar kesinleşmez.'; end if;
  select * into d from public.meeting_decisions where id=rv.decision_id and meeting_id=m.id for update;
  if not found or d.status<>'draft' or d.decision_text is distinct from rv.draft or d.due_date is distinct from rv.due_date then
   raise exception 'Karar değişmiş; güncel sürümü yeniden sunun.';
  end if;
  update private.meeting_review_versions set status='final',finalized_at=now() where id=rv.id;
  update public.meeting_decisions set status='approved',approved_by=u,approved_at=now() where id=d.id;
  return jsonb_build_object('ok',true);
 end if;
 raise exception 'Bilinmeyen işlem.';
end;
$$;
revoke all on function public.meeting_collaboration_v1(uuid,text,jsonb) from public,anon;
grant execute on function public.meeting_collaboration_v1(uuid,text,jsonb) to authenticated;

create function private.guard_meeting_review_final_v1() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from private.meeting_review_versions r where r.decision_id=old.id and r.status='final')
    and (new.decision_text is distinct from old.decision_text or new.due_date is distinct from old.due_date or new.status='draft')
 then raise exception 'Nihai karar metni ve tarihi bu sürümde değiştirilemez.'; end if;
 if old.status='draft' and new.status not in ('draft','cancelled')
    and exists(select 1 from private.meeting_review_versions r where r.decision_id=old.id)
    and not exists(select 1 from private.meeting_review_versions r where r.decision_id=old.id and r.status='final' and r.draft=new.decision_text and r.due_date is not distinct from new.due_date)
 then raise exception 'Önce katılımcı onaylarını tamamlayın.'; end if;
 return new;
end;
$$;
revoke all on function private.guard_meeting_review_final_v1() from public,anon,authenticated;
create trigger guard_meeting_review_final_v1 before update on public.meeting_decisions for each row execute function private.guard_meeting_review_final_v1();
