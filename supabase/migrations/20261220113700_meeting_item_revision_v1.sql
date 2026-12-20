create table private.meeting_item_revision_log (
 id uuid primary key default gen_random_uuid(),
 meeting_id uuid not null references public.meetings(id) on delete cascade,
 item_kind text not null check(item_kind in ('agenda','decision')),
 item_id uuid not null, changed_by uuid not null, changed_at timestamptz not null default clock_timestamp(),
 before_text text not null, after_text text not null, before_due date, after_due date
);
alter table private.meeting_item_revision_log enable row level security;
revoke all on private.meeting_item_revision_log from public,anon,authenticated;

create function public.meeting_revise_item_v1(p_meeting uuid,p_kind text,p_id uuid,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); m public.meetings%rowtype; n public.meeting_minutes%rowtype;
 role_ text; old_text text; new_text text; old_due date; new_due date; item_status text;
 minutes_reset boolean:=false; decision_reset boolean:=false; last_change integer;
begin
 if u is null or p_kind is null or p_kind not in ('agenda','decision') or jsonb_typeof(p_data) is distinct from 'object'
    or length(p_data::text)>65000 then raise exception 'Geçersiz düzenleme isteği.';end if;
 select * into m from public.meetings where id=p_meeting and archived_at is null for update;
 if not found then raise exception 'Toplantı bulunamadı.' using errcode='42501';end if;
 select w.role into role_ from public.workspace_members w where w.workspace_id=m.workspace_id and w.user_id=u and w.is_active and w.archived_at is null;
 if role_ is null or not (role_='owner' or (role_='manager' and (m.created_by is not distinct from u or m.chair_user_id is not distinct from u))) then
  raise exception 'Bu toplantıyı düzenleme yetkiniz yok.' using errcode='42501';
 end if;
 select * into n from public.meeting_minutes where meeting_id=m.id;
 if m.status='cancelled' or n.status='approved' then raise exception 'Kesinleşmiş veya iptal edilmiş toplantı değiştirilemez.';end if;
 new_text:=trim(coalesce(p_data->>'text',''));
 if length(new_text) not between 3 and (case when p_kind='agenda' then 240 else 12000 end) then
  raise exception 'Metin uzunluğu geçersiz.';end if;
 if p_kind='agenda' then
  select title,status into old_text,item_status from public.meeting_agenda where id=p_id and meeting_id=m.id for update;
  if not found then raise exception 'Gündem maddesi bulunamadı.';end if;
 else
  select decision_text,due_date,status into old_text,old_due,item_status from public.meeting_decisions where id=p_id and meeting_id=m.id for update;
  if not found or item_status<>'draft' then raise exception 'Yalnızca karar taslakları düzenlenebilir.';end if;
  new_due:=(nullif(p_data->>'due',''))::date;
  if old_due is distinct from (nullif(p_data->>'expectedDue',''))::date then raise exception 'Karar tarihi değişmiş. Ekranı yeniden açın.';end if;
 end if;
 if old_text is distinct from p_data->>'expectedText' then raise exception 'Madde başka bir oturumda değişmiş. Ekranı yeniden açın.';end if;
 if old_text=new_text and old_due is not distinct from new_due then return jsonb_build_object('unchanged',true);end if;
 if p_kind='agenda' then
  update public.meeting_agenda set title=new_text where id=p_id;
 else
  update private.meeting_review_versions set status='superseded' where decision_id=p_id and status='open';
  get diagnostics last_change=row_count;decision_reset:=last_change>0;
  update public.meeting_decisions set decision_text=new_text,due_date=new_due where id=p_id;
 end if;
 update private.meeting_minutes_versions set status='superseded' where meeting_id=m.id and status='open';
 get diagnostics last_change=row_count;minutes_reset:=last_change>0;
 -- Invalidate stale editor sessions without changing or auto-rewriting the minutes.
 update public.meeting_minutes set updated_at=clock_timestamp() where meeting_id=m.id and status<>'approved';
 insert into private.meeting_item_revision_log(meeting_id,item_kind,item_id,changed_by,before_text,after_text,before_due,after_due)
 values(m.id,p_kind,p_id,u,old_text,new_text,old_due,new_due);
 return jsonb_build_object('unchanged',false,'decisionReset',decision_reset,'minutesReset',minutes_reset);
end $$;
revoke all on function public.meeting_revise_item_v1(uuid,text,uuid,jsonb) from public,anon;
grant execute on function public.meeting_revise_item_v1(uuid,text,uuid,jsonb) to authenticated;
-- A decision review publishes the saved draft. Changes are made via the revision RPC.
alter function public.meeting_collaboration_v1(uuid,text,jsonb) rename to meeting_collaboration_archive_impl_v1;
revoke all on function public.meeting_collaboration_archive_impl_v1(uuid,text,jsonb) from public,anon,authenticated;
create function public.meeting_collaboration_v1(p_meeting uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare existing text;
begin
 if p_action='publish' and p_data->>'draft' is not null then
  perform 1 from public.meetings where id=p_meeting and archived_at is null
   and exists(select 1 from public.workspace_members w where w.workspace_id=meetings.workspace_id and w.user_id=auth.uid()
      and w.is_active and w.archived_at is null and (w.role='owner' or (w.role='manager' and auth.uid() in (meetings.created_by,meetings.chair_user_id)))) for update;
  if not found then raise exception 'Toplantı erişimi yok.' using errcode='42501';end if;
  select decision_text into existing from public.meeting_decisions where id=(p_data->>'decisionId')::uuid and meeting_id=p_meeting;
  if trim(p_data->>'draft') is distinct from trim(existing) then raise exception 'Karar metnini önce Kararlar bölümünde düzenleyip kaydedin.';end if;
 end if;
 return public.meeting_collaboration_archive_impl_v1(p_meeting,p_action,p_data);
end $$;
revoke all on function public.meeting_collaboration_v1(uuid,text,jsonb) from public,anon;
grant execute on function public.meeting_collaboration_v1(uuid,text,jsonb) to authenticated;