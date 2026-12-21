create function private.meeting_standard_task_source_v1(p_meeting uuid,p_kind text,p_source uuid,p_item integer,p_task uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); m public.meetings%rowtype; actor text; existing_task uuid; cert jsonb;
begin
 if u is null or p_kind is null or p_kind not in ('decision','minutes') or p_source is null then
  raise exception 'Geçersiz toplantı görevi.' using errcode='42501';
 end if;
 select * into m from public.meetings where id=p_meeting and archived_at is null and status<>'cancelled' for update;
 if not found then raise exception 'Toplantı bulunamadı.' using errcode='42501';end if;
 select w.role into actor from public.workspace_members w where w.workspace_id=m.workspace_id and w.user_id=u
  and w.is_active and w.archived_at is null and w.deactivated_at is null;
 if not coalesce(actor='owner' or (p_kind='decision' and actor='manager' and (m.created_by=u or m.chair_user_id=u)),false)
  or not private.has_module_permission(m.workspace_id,'tasks','create')
  or not private.has_module_permission(m.workspace_id,'tasks','view') then
  raise exception 'Bu toplantıdan görev oluşturma yetkiniz yok.' using errcode='42501';
 end if;
 if p_kind='minutes' then
  cert:=public.meeting_minutes_certificate_v1(m.id,p_source);
  if cert->>'kind' is distinct from 'in_app_approval' then
   raise exception 'Geçerli onay belgesi bulunamadı.' using errcode='42501';end if;
  select s.task_id into existing_task from private.meeting_minutes_task_sources s
   where s.certificate_id=p_source and s.item_no=p_item for update;
  if not found then raise exception 'Bu tutanak maddesi göreve hazır değil.' using errcode='42501';end if;
 else
  perform 1 from public.meeting_decisions d where d.id=p_source and d.meeting_id=m.id
   and d.status in ('approved','in_progress','awaiting_review','completed') and d.approved_at is not null
   and exists(select 1 from private.meeting_review_versions v where v.decision_id=d.id and v.status='final' and v.draft=d.decision_text)
   for update;
  if not found then raise exception 'Önce kararın nihai onayını tamamlayın.' using errcode='42501';end if;
  select t.task_id into existing_task from public.meeting_decision_tasks t where t.decision_id=p_source;
 end if;
 if existing_task is not null then
  return jsonb_build_object('workspace',m.workspace_id,'task',existing_task,'existing',true,'removed',exists
   (select 1 from public.tasks t where t.id=existing_task and t.workspace_id=m.workspace_id and t.deleted_at is not null));
 end if;
 if p_task is not null then
  if not exists(select 1 from public.tasks t where t.id=p_task and t.workspace_id=m.workspace_id and t.created_by=u and t.deleted_at is null) then
   raise exception 'Görev bu toplantıya bağlanamadı.' using errcode='42501';end if;
  if p_kind='minutes' then
   update private.meeting_minutes_task_sources set task_id=p_task where certificate_id=p_source and item_no=p_item;
  else
   insert into public.meeting_decision_tasks(decision_id,task_id) values(p_source,p_task);
  end if;
 end if;
 return jsonb_build_object('workspace',m.workspace_id,'task',p_task,'existing',false,'removed',false);
end $$;

create function public.meeting_standard_task_v1(p_meeting uuid,p_kind text,p_source uuid,p_item integer,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare src jsonb; t public.tasks%rowtype; ws uuid; new_task uuid; linked jsonb; actor uuid:=auth.uid();
begin
 if actor is null or jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text)>120000 then
  raise exception 'Geçersiz görev bilgileri.' using errcode='42501';end if;
 src:=private.meeting_standard_task_source_v1(p_meeting,p_kind,p_source,p_item);
 if src->>'task' is not null then return src-'workspace'; end if;
 ws:=(src->>'workspace')::uuid;
 t:=jsonb_populate_record(null::public.tasks,p_data);
 if coalesce(length(trim(t.title)),0) not between 3 and 240 or coalesce(length(t.description),0)>30000
  or t.status is null or t.status not in ('taslak','beklemede','devam_ediyor','iptal')
  or t.priority is null or t.priority not in ('dusuk','normal','yuksek','kritik')
  or t.assigned_to is null or t.executor_id is null or t.reviewer_id is null or t.executor_id=t.reviewer_id
  or not exists(select 1 from public.workspace_members w where w.workspace_id=ws and w.user_id=t.assigned_to and w.role in ('owner','manager') and w.is_active and w.archived_at is null and w.deactivated_at is null)
  or not exists(select 1 from public.workspace_members w where w.workspace_id=ws and w.user_id=t.reviewer_id and w.role in ('owner','manager') and w.is_active and w.archived_at is null and w.deactivated_at is null)
  or not exists(select 1 from public.workspace_members w where w.workspace_id=ws and w.user_id=t.executor_id and w.is_active and w.archived_at is null and w.deactivated_at is null)
  or (t.workstream_id is not null and not exists(select 1 from public.workstreams w where w.id=t.workstream_id and w.workspace_id=ws))
  or exists(select 1 from unnest(t.helper_user_ids) h where h is null or h=t.executor_id or not exists(select 1 from public.workspace_members w where w.workspace_id=ws and w.user_id=h and w.is_active and w.archived_at is null and w.deactivated_at is null))
  or jsonb_typeof(t.progress_steps) is distinct from 'array' or t.progress is null or t.progress not between 0 and 95 then
  raise exception 'Standart görev alanlarını kontrol edin. Üst sorumlu, uygulayıcı ve farklı bir kontrol eden yönetici seçin.';
 end if;
 if jsonb_array_length(t.progress_steps)>30 then raise exception 'En fazla 30 alt aşama eklenebilir.';end if;
 new_task:=gen_random_uuid();
 insert into public.tasks(id,workspace_id,title,description,status,priority,workstream_id,school_unit,assigned_to,
  executor_id,reviewer_id,start_date,due_date,helper_user_ids,collaborator_user_ids,progress_steps,progress,created_by)
 values(new_task,ws,trim(t.title),coalesce(t.description,''),t.status,t.priority,t.workstream_id,t.school_unit,t.assigned_to,
  t.executor_id,t.reviewer_id,t.start_date,t.due_date,coalesce(t.helper_user_ids,'{}'), '{}',t.progress_steps,t.progress,actor);
 linked:=private.meeting_standard_task_source_v1(p_meeting,p_kind,p_source,p_item,new_task);
 if linked->>'task' is distinct from new_task::text then raise exception 'Görev bağlantısı kaydedilmedi.';end if;
 return linked-'workspace';
end $$;
revoke all on function private.meeting_standard_task_source_v1(uuid,text,uuid,integer,uuid) from public, anon, authenticated;
revoke all on function public.meeting_standard_task_v1(uuid,text,uuid,integer,jsonb) from public, anon, authenticated;
grant execute on function private.meeting_standard_task_source_v1(uuid,text,uuid,integer,uuid) to authenticated;
grant execute on function public.meeting_standard_task_v1(uuid,text,uuid,integer,jsonb) to authenticated;
