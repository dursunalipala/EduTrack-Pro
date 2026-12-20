-- One linked task per approved meeting decision; creation and link insertion are atomic.
create unique index meeting_decision_task_one_per_decision_v1 on public.meeting_decision_tasks(decision_id);
revoke insert,update,delete on public.meeting_decision_tasks from public,anon,authenticated;

create function public.meeting_decision_task_v1(p_meeting uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 m public.meetings%rowtype; d public.meeting_decisions%rowtype; u uuid:=auth.uid(); actor text;
 assignees jsonb; assignee uuid; task uuid; due date; title_ text; description_ text;
begin
 if u is null or p_action is null or p_action not in ('read','create') or jsonb_typeof(p_data) is distinct from 'object'
  or char_length(p_data::text)>75000 then raise exception 'Geçersiz görev isteği.' using errcode='42501';end if;
 if p_action='create' then select * into m from public.meetings where id=p_meeting and archived_at is null for update;
 else select * into m from public.meetings where id=p_meeting and archived_at is null;end if;
 if not found then raise exception 'Toplantı bulunamadı.' using errcode='42501';end if;
 select w.role into actor from public.workspace_members w where w.workspace_id=m.workspace_id and w.user_id=u and w.is_active and w.archived_at is null;
 if not coalesce(actor='owner' or (actor='manager' and (m.created_by=u or m.chair_user_id=u)),false)
    or not private.has_module_permission(m.workspace_id,'tasks','create') or not private.has_module_permission(m.workspace_id,'tasks','view') then
  if p_action='read' then return jsonb_build_object('canCreate',false);end if;
  raise exception 'Bu toplantıda görev oluşturma yetkiniz yok.' using errcode='42501';
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',w.user_id,'name',pr.full_name) order by pr.full_name),'[]'::jsonb)
 into assignees
 from public.workspace_members w join auth.users a on a.id=w.user_id
 join public.profiles pr on pr.id=w.user_id and nullif(trim(pr.full_name),'') is not null
 left join public.team_access_settings t on t.workspace_id=w.workspace_id and t.user_id=w.user_id
 where w.workspace_id=m.workspace_id and w.is_active and w.archived_at is null and w.role in ('owner','manager','member')
 and not coalesce((a.raw_app_meta_data->>'must_change_password')::boolean,false)
 and (w.role='owner' or (not coalesce((a.raw_app_meta_data->>'team_managed')::boolean,false) and (t.user_id is null or t.permissions='{}'::jsonb))
  or coalesce((t.permissions->'tasks'->>'view')::boolean,false));
 if p_action='read' then
  return jsonb_build_object('canCreate',m.status<>'cancelled','assignees',assignees,'items',coalesce((
   select jsonb_agg(jsonb_build_object('id',q.id,'task',lt.task_id,'removed',tk.deleted_at is not null,'suggested',q.accountable_user_id))
   from public.meeting_decisions q join private.meeting_review_versions r on r.decision_id=q.id and r.status='final' and r.draft=q.decision_text
   left join public.meeting_decision_tasks lt on lt.decision_id=q.id left join public.tasks tk on tk.id=lt.task_id and tk.workspace_id=m.workspace_id
   where q.meeting_id=m.id and q.status in ('approved','in_progress','awaiting_review','completed') and q.approved_at is not null
  ),'[]'::jsonb));
 end if;
 if m.status='cancelled' then raise exception 'İptal edilen toplantıdan görev oluşturulamaz.';end if;
 select * into d from public.meeting_decisions where meeting_id=m.id and id=(p_data->>'decision')::uuid for update;
 if not found or d.status not in ('approved','in_progress','awaiting_review','completed') or d.approved_at is null
  or not exists(select 1 from private.meeting_review_versions r where r.decision_id=d.id and r.status='final' and r.draft=d.decision_text) then
  raise exception 'Önce kararın nihai onayını tamamlayın.';
 end if;
 select lt.task_id into task from public.meeting_decision_tasks lt where lt.decision_id=d.id;
 if found then return jsonb_build_object('task',task,'existing',true);end if;
 assignee:=(p_data->>'assignee')::uuid;due:=(p_data->>'due')::date;
 title_:=trim(coalesce(p_data->>'title',''));description_:=trim(coalesce(p_data->>'description',''));
 if assignee is null or due is null or not exists(select 1 from jsonb_array_elements(assignees) x where x->>'id'=assignee::text) then
  raise exception 'Aktif ve görev erişimi olan bir sorumlu ile son tarih seçin.';
 end if;
 if length(title_) not between 3 and 240 or length(description_)>12000 then raise exception 'Görev başlığını ve açıklamasını kontrol edin.';end if;
 insert into public.tasks(workspace_id,title,description,status,due_date,assigned_to,executor_id,reviewer_id,created_by)
 values(m.workspace_id,title_,description_,'beklemede',due,u,assignee,case when u<>assignee then u else null end,u) returning id into task;
 insert into public.meeting_decision_tasks(decision_id,task_id) values(d.id,task);
 return jsonb_build_object('task',task,'existing',false);
end $$;
revoke all on function public.meeting_decision_task_v1(uuid,text,jsonb) from public,anon;
grant execute on function public.meeting_decision_task_v1(uuid,text,jsonb) to authenticated;