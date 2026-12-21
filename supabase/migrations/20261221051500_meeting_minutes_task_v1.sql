create table private.meeting_minutes_task_sources (
 certificate_id uuid not null references private.meeting_minutes_certificates(id) on delete cascade,
 item_no integer not null check (item_no between 1 and 500),
 title text not null check (length(title) between 3 and 240),
 excerpt text not null check (length(excerpt) between 3 and 12000),
 task_id uuid references public.tasks(id) on delete set null,
 primary key (certificate_id,item_no),
 unique (task_id)
);
alter table private.meeting_minutes_task_sources enable row level security;
revoke all on table private.meeting_minutes_task_sources from public, anon, authenticated;

create function private.meeting_minutes_task_impl_v1(p_meeting uuid,p_certificate uuid,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); m public.meetings%rowtype; item private.meeting_minutes_task_sources%rowtype;
 cert jsonb; assignees jsonb; assignee uuid; task uuid; due date; title_ text; description_ text;
begin
 if u is null or p_certificate is null or p_action is null or p_action not in ('read','create')
    or jsonb_typeof(p_data) is distinct from 'object' or char_length(p_data::text)>20000 then
   raise exception 'Geçersiz görev isteği.' using errcode='42501';
 end if;
 select * into m from public.meetings where id=p_meeting and archived_at is null and status<>'cancelled';
 if not found or not exists(select 1 from public.workspace_members w
    where w.workspace_id=m.workspace_id and w.user_id=u and w.role='owner' and w.is_active
      and w.archived_at is null and w.deactivated_at is null)
    or not private.has_module_permission(m.workspace_id,'tasks','create')
    or not private.has_module_permission(m.workspace_id,'tasks','view') then
   raise exception 'Bu tutanaktan görev oluşturma yetkiniz yok.' using errcode='42501';
 end if;
 cert:=public.meeting_minutes_certificate_v1(p_meeting,p_certificate);
 if cert->>'kind' is distinct from 'in_app_approval' or cert->>'id' is distinct from p_certificate::text then
   raise exception 'Geçerli onay belgesi bulunamadı.' using errcode='42501';
 end if;
 if p_action='create' then
   select * into item from private.meeting_minutes_task_sources
    where certificate_id=p_certificate and item_no=(p_data->>'item')::integer for update;
   if not found then raise exception 'Bu tutanak maddesi görev hazırlamaya açık değil.' using errcode='42501'; end if;
   if item.task_id is not null then
     return jsonb_build_object('task',item.task_id,'existing',true,'removed',exists
       (select 1 from public.tasks t where t.id=item.task_id and t.workspace_id=m.workspace_id and t.deleted_at is not null));
   end if;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',w.user_id,'name',pr.full_name) order by pr.full_name),'[]'::jsonb)
 into assignees
 from public.workspace_members w join auth.users a on a.id=w.user_id
 join public.profiles pr on pr.id=w.user_id and nullif(trim(pr.full_name),'') is not null
 left join public.team_access_settings t on t.workspace_id=w.workspace_id and t.user_id=w.user_id
 where w.workspace_id=m.workspace_id and w.is_active and w.archived_at is null and w.deactivated_at is null
 and w.role in ('owner','manager','member')
 and not coalesce((a.raw_app_meta_data->>'must_change_password')::boolean,false)
 and (w.role='owner' or (not coalesce((a.raw_app_meta_data->>'team_managed')::boolean,false)
      and (t.user_id is null or t.permissions='{}'::jsonb))
      or coalesce((t.permissions->'tasks'->>'view')::boolean,false));
 if p_action='read' then
   return jsonb_build_object('assignees',assignees,'items',coalesce((
     select jsonb_agg(jsonb_build_object('number',s.item_no,'title',s.title,'excerpt',s.excerpt,
              'task',s.task_id,'removed',t.deleted_at is not null) order by s.item_no)
     from private.meeting_minutes_task_sources s left join public.tasks t on t.id=s.task_id and t.workspace_id=m.workspace_id
     where s.certificate_id=p_certificate),'[]'::jsonb));
 end if;
 assignee:=(p_data->>'assignee')::uuid; due:=(p_data->>'due')::date;
 title_:=trim(coalesce(p_data->>'title','')); description_:=trim(coalesce(p_data->>'description',''));
 if assignee is null or due is null or not exists(select 1 from jsonb_array_elements(assignees) x where x->>'id'=assignee::text) then
   raise exception 'Görev erişimi olan aktif bir sorumlu ve son tarih seçin.';
 end if;
 if length(title_) not between 3 and 240 or length(description_)>12000 then
   raise exception 'Görev başlığını ve açıklamasını kontrol edin.';
 end if;
 insert into public.tasks(workspace_id,title,description,status,due_date,assigned_to,executor_id,reviewer_id,created_by)
 values(m.workspace_id,title_,description_,'beklemede',due,u,assignee,case when u<>assignee then u else null end,u) returning id into task;
 update private.meeting_minutes_task_sources set task_id=task where certificate_id=p_certificate and item_no=item.item_no;
 return jsonb_build_object('task',task,'existing',false,'removed',false);
end $$;

create function public.meeting_minutes_task_v1(p_meeting uuid,p_certificate uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select private.meeting_minutes_task_impl_v1(p_meeting,p_certificate,p_action,p_data);
$$;
revoke all on function private.meeting_minutes_task_impl_v1(uuid,uuid,text,jsonb) from public, anon, authenticated;
revoke all on function public.meeting_minutes_task_v1(uuid,uuid,text,jsonb) from public, anon, authenticated;
grant execute on function private.meeting_minutes_task_impl_v1(uuid,uuid,text,jsonb) to authenticated;
grant execute on function public.meeting_minutes_task_v1(uuid,uuid,text,jsonb) to authenticated;
