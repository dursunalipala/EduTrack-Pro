-- Applied as migration 20261215013313; requires the prior scoped preschool manager operations migration.
create or replace function private.preschool_manager_access(p_org uuid,p_action text)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and p_action in ('view','create','edit','delete','approve','manage') and exists(
 select 1 from public.hr_organizations o
 join public.workspace_members m on m.workspace_id=o.workspace_id and m.user_id=auth.uid()
   and m.is_active and m.archived_at is null and m.role='manager'
 join auth.users u on u.id=m.user_id and coalesce(u.raw_app_meta_data->>'must_change_password','false')<>'true'
 left join public.team_access_settings t on t.workspace_id=o.workspace_id and t.user_id=m.user_id
 join public.hr_employees h on h.workspace_id=o.workspace_id and h.user_id=m.user_id and h.status='active'
 join public.hr_employments j on j.workspace_id=o.workspace_id and j.employee_id=h.id and j.organization_id=o.id
 where o.id=p_org and o.code='elit-anaokulu' and o.is_active
 and (t.user_id is null or t.job_role in ('ust_yonetici','yonetici','mudur','mudur_yardimcisi','admin'))
 and j.start_date<=(now() at time zone 'Europe/Istanbul')::date and
 (j.end_date is null or j.end_date>=(now() at time zone 'Europe/Istanbul')::date)
 and (p_action<>'delete' or t.permissions->'preschool'->'delete'='true'::jsonb))
$$;

create function private.preschool_manager_legal_guardian(p_workspace uuid,p_student uuid,p_guardian uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.edu_student_guardians l
 join public.edu_enrollments e on e.workspace_id=l.workspace_id and e.student_id=l.student_id
 where l.workspace_id=p_workspace and l.student_id=p_student and l.guardian_id=p_guardian and l.legal_guardian and l.portal_requested
 and private.preschool_manager_enrollment(e.id,'manage')
 and not exists(select 1 from public.edu_enrollments other
 join public.edu_years y on y.id=other.year_id and y.workspace_id=other.workspace_id
 where other.workspace_id=l.workspace_id and other.student_id=l.student_id and other.organization_id<>e.organization_id and other.status='active'
 and (now() at time zone 'Europe/Istanbul')::date between y.start_date and y.end_date))
$$;
create function private.preschool_manager_guardian_candidates(p_workspace uuid,p_student uuid)
returns table(id uuid,first_name text,last_name text,email text,phone text)
language sql stable security definer set search_path='' as $$
 select g.id,g.first_name,g.last_name,g.email,g.phone from public.edu_guardians g
 where g.workspace_id=p_workspace and private.preschool_manager_legal_guardian(p_workspace,p_student,g.id)
 order by g.first_name,g.last_name
$$;
create function public.preschool_manager_guardian_candidates(p_workspace uuid,p_student uuid)
returns table(id uuid,first_name text,last_name text,email text,phone text)
language sql stable set search_path='' as $$select * from private.preschool_manager_guardian_candidates(p_workspace,p_student)$$;
create function private.preschool_manager_verified_guardian(p_workspace uuid,p_student uuid,p_guardian uuid)
returns uuid language sql stable security definer set search_path='' as $$
 select u.id from public.edu_guardians g join auth.users u on lower(btrim(u.email))=lower(btrim(g.email))
 where g.id=p_guardian and g.workspace_id=p_workspace and u.email_confirmed_at is not null
 and private.preschool_manager_legal_guardian(p_workspace,p_student,p_guardian)
 limit 1
$$;
create function public.preschool_manager_verified_guardian(p_workspace uuid,p_student uuid,p_guardian uuid)
returns uuid language sql stable set search_path='' as $$select private.preschool_manager_verified_guardian(p_workspace,p_student,p_guardian)$$;
create function private.preschool_manager_guardian_delivery(p_workspace uuid,p_student uuid,p_guardian uuid,p_mode text)
returns text language sql stable security definer set search_path='' as $$
 select nullif(btrim(g.email),'') from public.edu_guardians g
 where g.id=p_guardian and g.workspace_id=p_workspace and private.preschool_manager_legal_guardian(p_workspace,p_student,p_guardian)
 and (p_mode='invite' or (p_mode='reset' and exists(select 1 from public.preschool_guardian_access a
 where a.workspace_id=p_workspace and a.student_id=p_student and a.guardian_id=g.id and a.active
 and private.preschool_guardian_link_valid(p_workspace,g.id,a.user_id))))
$$;
create function public.preschool_manager_guardian_delivery(p_workspace uuid,p_student uuid,p_guardian uuid,p_mode text)
returns text language sql stable set search_path='' as $$select private.preschool_manager_guardian_delivery(p_workspace,p_student,p_guardian,p_mode)$$;
revoke all on function private.preschool_manager_legal_guardian(uuid,uuid,uuid),private.preschool_manager_guardian_candidates(uuid,uuid),public.preschool_manager_guardian_candidates(uuid,uuid),private.preschool_manager_verified_guardian(uuid,uuid,uuid),public.preschool_manager_verified_guardian(uuid,uuid,uuid),private.preschool_manager_guardian_delivery(uuid,uuid,uuid,text),public.preschool_manager_guardian_delivery(uuid,uuid,uuid,text) from public,anon;
grant execute on function private.preschool_manager_legal_guardian(uuid,uuid,uuid),private.preschool_manager_guardian_candidates(uuid,uuid),public.preschool_manager_guardian_candidates(uuid,uuid),private.preschool_manager_verified_guardian(uuid,uuid,uuid),public.preschool_manager_verified_guardian(uuid,uuid,uuid),private.preschool_manager_guardian_delivery(uuid,uuid,uuid,text),public.preschool_manager_guardian_delivery(uuid,uuid,uuid,text) to authenticated;

create policy preschool_manager_portal_link_read on public.preschool_guardian_access for select to authenticated
using(private.preschool_manager_legal_guardian(workspace_id,student_id,guardian_id));
create policy preschool_manager_portal_link_insert on public.preschool_guardian_access for insert to authenticated
with check(verified_by=auth.uid() and private.preschool_manager_legal_guardian(workspace_id,student_id,guardian_id));
create policy preschool_manager_portal_link_edit on public.preschool_guardian_access for update to authenticated
using(private.preschool_manager_legal_guardian(workspace_id,student_id,guardian_id))
with check(private.preschool_manager_legal_guardian(workspace_id,student_id,guardian_id));

create policy preschool_manager_media_consent_read on public.guardian_media_consents for select to authenticated
using(private.preschool_manager_enrollment(enrollment_id,'approve'));
create policy preschool_manager_media_consent_grant on public.guardian_media_consents for insert to authenticated
with check(recorded_by=auth.uid() and revoked_at is null and length(btrim(evidence_reference)) between 1 and 200
 and private.preschool_manager_enrollment(enrollment_id,'approve'));
create policy preschool_manager_media_consent_revoke on public.guardian_media_consents for update to authenticated
using(revoked_at is null and private.preschool_manager_enrollment(enrollment_id,'approve'))
with check(revoked_at is not null and private.preschool_manager_enrollment(enrollment_id,'approve'));
CREATE OR REPLACE FUNCTION private.guardian_media_renew(p_enrollment uuid, p_evidence text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ begin if auth.uid() is null or p_evidence is null or length(btrim(p_evidence)) not between 1 and 200 or not exists(select 1 from public.edu_enrollments e join public.hr_organizations o on o.id=e.organization_id where e.id=p_enrollment and e.status='active' and o.code in ('elit-anaokulu','elit-ilkokulu') and (private.has_workspace_role(e.workspace_id,array['owner']) or private.preschool_manager_enrollment(e.id,'approve'))) then return false; end if; update public.guardian_media_consents set granted_at=now(),recorded_by=auth.uid(),evidence_reference=btrim(p_evidence),revoked_at=null where enrollment_id=p_enrollment and revoked_at is not null; return found; end $function$;
CREATE OR REPLACE FUNCTION private.guardian_media_publish(p_asset uuid, p_publish boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ begin if auth.uid() is null or not exists(select 1 from public.media_assets a where a.id=p_asset and (private.has_workspace_role(a.workspace_id,array['owner']) or (a.module='preschool' and private.preschool_manager_school_year(a.workspace_id,a.organization_id,a.year_id,'approve')))) then return false; end if; if not p_publish then update public.guardian_media_publications set revoked_at=now() where asset_id=p_asset; return found; end if; if not exists(select 1 from public.media_assets a where a.id=p_asset and a.trashed_at is null and a.mime_type like 'image/%') or not exists(select 1 from public.media_student_links l where l.asset_id=p_asset) or exists(select 1 from public.media_student_links l join public.media_assets a on a.id=l.asset_id left join public.edu_enrollments e on e.id=l.enrollment_id left join public.guardian_media_consents c on c.enrollment_id=l.enrollment_id where l.asset_id=p_asset and (e.id is null or e.workspace_id<>a.workspace_id or e.organization_id<>a.organization_id or (not private.has_workspace_role(a.workspace_id,array['owner']) and (e.year_id<>a.year_id or not private.preschool_manager_enrollment(e.id,'approve') or nullif(btrim(c.evidence_reference),'') is null)) or c.enrollment_id is null or c.revoked_at is not null)) then return false; end if; insert into public.guardian_media_publications(asset_id,approved_by,all_subjects_verified) values(p_asset,auth.uid(),true) on conflict(asset_id) do update set approved_at=now(),approved_by=auth.uid(),revoked_at=null,all_subjects_verified=true; return true; end $function$;
create function private.preschool_manager_announcement_target(p_org uuid,p_audience text,p_class uuid,p_enrollment uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select private.preschool_manager_access(p_org,'manage') and (
  (p_audience='all' and p_class is null and p_enrollment is null)
  or (p_audience='class' and p_enrollment is null and exists(
   select 1 from public.edu_classes c join public.edu_years y on y.id=c.year_id and y.workspace_id=c.workspace_id
   where c.id=p_class and c.organization_id=p_org
   and (now() at time zone 'Europe/Istanbul')::date between y.start_date and y.end_date))
  or (p_audience='student' and p_class is null and exists(
   select 1 from public.edu_enrollments e where e.id=p_enrollment and e.organization_id=p_org
   and private.preschool_manager_enrollment(e.id,'manage'))))
$$;
revoke all on function private.preschool_manager_announcement_target(uuid,text,uuid,uuid) from public,anon;
grant execute on function private.preschool_manager_announcement_target(uuid,text,uuid,uuid) to authenticated;
create policy preschool_manager_announcement_read on public.preschool_announcements for select to authenticated
using(private.preschool_manager_access(organization_id,'view'));
create policy preschool_manager_announcement_draft on public.preschool_announcements for insert to authenticated
with check(created_by=auth.uid() and status='draft' and private.preschool_manager_announcement_target(organization_id,audience,class_id,enrollment_id));
create policy preschool_manager_announcement_approve on public.preschool_announcements for update to authenticated
using(status='draft' and private.preschool_manager_access(organization_id,'approve'))
with check(status='approved' and private.preschool_manager_announcement_target(organization_id,audience,class_id,enrollment_id));
create policy preschool_manager_announcement_publication_read on public.preschool_announcement_publications for select to authenticated
using(exists(select 1 from public.preschool_announcements a where a.id=announcement_id and private.preschool_manager_access(a.organization_id,'view')));
create policy preschool_manager_announcement_publication_create on public.preschool_announcement_publications for insert to authenticated
with check(exists(select 1 from public.preschool_announcements a where a.id=announcement_id and a.status='approved'
 and private.preschool_manager_announcement_target(a.organization_id,a.audience,a.class_id,a.enrollment_id)));
create policy preschool_manager_announcement_publication_revoke on public.preschool_announcement_publications for delete to authenticated
using(exists(select 1 from public.preschool_announcements a where a.id=announcement_id and private.preschool_manager_access(a.organization_id,'approve')));
create policy preschool_manager_delivery_plan_read on public.preschool_announcement_delivery_plans for select to authenticated
using(exists(select 1 from public.preschool_announcements a where a.id=announcement_id and private.preschool_manager_access(a.organization_id,'view')));
create policy preschool_manager_delivery_plan_create on public.preschool_announcement_delivery_plans for insert to authenticated
with check(created_by=auth.uid() and status='planned' and scheduled_at>now() and exists(
 select 1 from public.preschool_announcements a where a.id=announcement_id and a.status='approved'
 and private.preschool_manager_announcement_target(a.organization_id,a.audience,a.class_id,a.enrollment_id)));
create policy preschool_manager_delivery_plan_cancel on public.preschool_announcement_delivery_plans for update to authenticated
using(status='planned' and exists(select 1 from public.preschool_announcements a where a.id=announcement_id and private.preschool_manager_access(a.organization_id,'approve')))
with check(status='cancelled' and exists(select 1 from public.preschool_announcements a where a.id=announcement_id and private.preschool_manager_access(a.organization_id,'approve')));

create function private.preschool_manager_teacher_people(p_workspace uuid)
returns table(id uuid,first_name text,last_name text,user_id uuid)
language sql stable security definer set search_path='' as $$
 select distinct h.id,h.first_name,h.last_name,h.user_id from public.hr_employees h
 join public.hr_employments j on j.workspace_id=h.workspace_id and j.employee_id=h.id
 join public.workspace_members m on m.workspace_id=h.workspace_id and m.user_id=h.user_id and m.is_active and m.archived_at is null and m.role in ('member','manager')
 join public.team_access_settings t on t.workspace_id=m.workspace_id and t.user_id=m.user_id
 where h.workspace_id=p_workspace and h.status='active' and t.job_role='ogretmen' and private.preschool_manager_access(j.organization_id,'manage')
 and j.start_date<=(now() at time zone 'Europe/Istanbul')::date
 and (j.end_date is null or j.end_date>=(now() at time zone 'Europe/Istanbul')::date)
 order by h.first_name,h.last_name
$$;
create function public.preschool_manager_teacher_people(p_workspace uuid)
returns table(id uuid,first_name text,last_name text,user_id uuid)
language sql stable set search_path='' as $$select * from private.preschool_manager_teacher_people(p_workspace)$$;
create function private.preschool_manager_teacher_target(p_class uuid,p_employee uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.edu_classes c
 join public.edu_years y on y.id=c.year_id and y.workspace_id=c.workspace_id
 join public.hr_employments j on j.organization_id=c.organization_id and j.workspace_id=c.workspace_id and j.employee_id=p_employee
 join public.hr_employees h on h.workspace_id=j.workspace_id and h.id=j.employee_id and h.status='active'
 join public.workspace_members m on m.workspace_id=j.workspace_id and m.user_id=h.user_id and m.is_active and m.archived_at is null and m.role in ('member','manager')
 join public.team_access_settings t on t.workspace_id=m.workspace_id and t.user_id=m.user_id and t.job_role='ogretmen'
 where c.id=p_class and private.preschool_manager_access(c.organization_id,'manage')
 and (now() at time zone 'Europe/Istanbul')::date between y.start_date and y.end_date
 and j.start_date<=(now() at time zone 'Europe/Istanbul')::date and (j.end_date is null or j.end_date>=(now() at time zone 'Europe/Istanbul')::date))
$$;
revoke all on function private.preschool_manager_teacher_people(uuid),public.preschool_manager_teacher_people(uuid),private.preschool_manager_teacher_target(uuid,uuid) from public,anon;
grant execute on function private.preschool_manager_teacher_people(uuid),public.preschool_manager_teacher_people(uuid),private.preschool_manager_teacher_target(uuid,uuid) to authenticated;
create policy preschool_manager_teacher_scope_read on public.preschool_teacher_classes for select to authenticated
using(private.preschool_manager_teacher_target(class_id,employee_id));
create policy preschool_manager_teacher_scope_add on public.preschool_teacher_classes for insert to authenticated
with check(created_by=auth.uid() and private.preschool_manager_teacher_target(class_id,employee_id)
 and permissions<@array['attendance','nutrition','sleep','care','activity','summary','education','portfolio','media','communication','pickup']::text[]);
create policy preschool_manager_teacher_scope_edit on public.preschool_teacher_classes for update to authenticated
using(private.preschool_manager_teacher_target(class_id,employee_id))
with check(private.preschool_manager_teacher_target(class_id,employee_id)
 and permissions<@array['attendance','nutrition','sleep','care','activity','summary','education','portfolio','media','communication','pickup']::text[]);
grant update(permissions) on public.preschool_teacher_classes to authenticated;

create function private.preschool_manager_meal_storage(p_name text,p_action text)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare f text[];
begin
 f:=string_to_array(p_name,'/');
 if coalesce(array_length(f,1),0)<>4 or f[3]<>'preschool'
 or f[1]!~'^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
 or f[2]!~'^[0-9]{4}-(0[1-9]|1[0-2])$'
 or f[4]!~*'^[a-z0-9_.-]+[.](pdf|xlsx|xls|jpg|jpeg|png)$' then return false; end if;
 return private.preschool_manager_workspace(f[1]::uuid,p_action);
end $$;
revoke all on function private.preschool_manager_meal_storage(text,text) from public,anon;
grant execute on function private.preschool_manager_meal_storage(text,text) to authenticated;
create policy preschool_manager_meal_files_read on storage.objects for select to authenticated
using(bucket_id='preschool-meal-files' and private.preschool_manager_meal_storage(name,'view'));
create policy preschool_manager_meal_files_insert on storage.objects for insert to authenticated
with check(bucket_id='preschool-meal-files' and private.preschool_manager_meal_storage(name,'create'));
CREATE OR REPLACE FUNCTION private.guardian_announcement_read_list(p_announcement uuid)
 RETURNS TABLE(guardian_name text, read_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ with eligible as (select g.user_id, min(concat_ws(' ',v.first_name,v.last_name)) as guardian_name from public.preschool_announcements a join public.preschool_announcement_publications p on p.announcement_id=a.id join public.edu_enrollments e on e.organization_id=a.organization_id join public.hr_organizations o on o.id=e.organization_id and o.workspace_id=e.workspace_id join public.edu_students s on s.id=e.student_id and s.workspace_id=e.workspace_id join public.edu_years y on y.id=e.year_id and y.workspace_id=e.workspace_id join public.edu_student_guardians l on l.student_id=s.id and l.workspace_id=s.workspace_id join public.edu_guardians v on v.id=l.guardian_id and v.workspace_id=l.workspace_id join public.preschool_guardian_access g on g.student_id=l.student_id and g.guardian_id=l.guardian_id and g.workspace_id=l.workspace_id where a.id=p_announcement and a.status='approved' and auth.uid() is not null and (private.has_workspace_role(o.workspace_id,array['owner']) or private.preschool_manager_access(a.organization_id,'approve')) and g.active and l.legal_guardian and l.portal_requested and private.preschool_guardian_link_valid(l.workspace_id,l.guardian_id,g.user_id) and s.profile_status='active' and e.status='active' and o.is_active and o.code in ('elit-anaokulu','elit-ilkokulu') and (now() at time zone 'Europe/Istanbul')::date between y.start_date and y.end_date and (a.audience='all' or (a.audience='class' and a.class_id=e.class_id) or (a.audience='student' and a.enrollment_id=e.id)) group by g.user_id)  select g.guardian_name,r.read_at from eligible g left join public.guardian_announcement_reads r on r.user_id=g.user_id and r.announcement_id=p_announcement order by r.read_at nulls first,g.guardian_name $function$;
CREATE OR REPLACE FUNCTION private.guardian_announcement_read_summary(p_announcement uuid)
 RETURNS TABLE(target_count bigint, read_count bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ with eligible as (select distinct g.user_id from public.preschool_announcements a join public.preschool_announcement_publications p on p.announcement_id=a.id join public.edu_enrollments e on e.organization_id=a.organization_id join public.hr_organizations o on o.id=e.organization_id and o.workspace_id=e.workspace_id join public.edu_students s on s.id=e.student_id and s.workspace_id=e.workspace_id join public.edu_years y on y.id=e.year_id and y.workspace_id=e.workspace_id join public.edu_student_guardians l on l.student_id=s.id and l.workspace_id=s.workspace_id join public.preschool_guardian_access g on g.student_id=l.student_id and g.guardian_id=l.guardian_id and g.workspace_id=l.workspace_id where a.id=p_announcement and a.status='approved' and auth.uid() is not null and (private.has_workspace_role(o.workspace_id,array['owner']) or private.preschool_manager_access(a.organization_id,'approve')) and g.active and l.legal_guardian and l.portal_requested and private.preschool_guardian_link_valid(l.workspace_id,l.guardian_id,g.user_id) and s.profile_status='active' and e.status='active' and o.is_active and o.code in ('elit-anaokulu','elit-ilkokulu') and (now() at time zone 'Europe/Istanbul')::date between y.start_date and y.end_date and (a.audience='all' or (a.audience='class' and a.class_id=e.class_id) or (a.audience='student' and a.enrollment_id=e.id))) select count(*),count(r.user_id) from eligible g left join public.guardian_announcement_reads r on r.user_id=g.user_id and r.announcement_id=p_announcement $function$;
CREATE OR REPLACE FUNCTION private.guardian_reminder_history(p_announcement uuid)
 RETURNS TABLE(channel text, planned_count bigint, last_planned_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select r.channel,count(*),max(r.created_at) from public.guardian_announcement_reminders r join public.preschool_announcements a on a.id=r.announcement_id join public.hr_organizations o on o.id=a.organization_id where r.announcement_id=p_announcement and auth.uid() is not null and (private.has_workspace_role(o.workspace_id,array['owner']) or private.preschool_manager_access(a.organization_id,'approve')) group by r.channel $function$;
CREATE OR REPLACE FUNCTION private.queue_guardian_announcement_reminders(p_announcement uuid, p_channel text)
 RETURNS bigint
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ with eligible as (select g.user_id, min(concat_ws(' ',v.first_name,v.last_name)) as guardian_name from public.preschool_announcements a join public.preschool_announcement_publications p on p.announcement_id=a.id join public.edu_enrollments e on e.organization_id=a.organization_id join public.hr_organizations o on o.id=e.organization_id and o.workspace_id=e.workspace_id join public.edu_students s on s.id=e.student_id and s.workspace_id=e.workspace_id join public.edu_years y on y.id=e.year_id and y.workspace_id=e.workspace_id join public.edu_student_guardians l on l.student_id=s.id and l.workspace_id=s.workspace_id join public.edu_guardians v on v.id=l.guardian_id and v.workspace_id=l.workspace_id join public.preschool_guardian_access g on g.student_id=l.student_id and g.guardian_id=l.guardian_id and g.workspace_id=l.workspace_id where a.id=p_announcement and a.status='approved' and auth.uid() is not null and (private.has_workspace_role(o.workspace_id,array['owner']) or private.preschool_manager_access(a.organization_id,'approve')) and g.active and l.legal_guardian and l.portal_requested and private.preschool_guardian_link_valid(l.workspace_id,l.guardian_id,g.user_id) and s.profile_status='active' and e.status='active' and o.is_active and o.code in ('elit-anaokulu','elit-ilkokulu') and (now() at time zone 'Europe/Istanbul')::date between y.start_date and y.end_date and (a.audience='all' or (a.audience='class' and a.class_id=e.class_id) or (a.audience='student' and a.enrollment_id=e.id)) group by g.user_id)  , inserted as (insert into public.guardian_announcement_reminders(announcement_id,user_id,channel,created_by) select p_announcement,g.user_id,p_channel,auth.uid() from eligible g where not exists(select 1 from public.guardian_announcement_reads r where r.user_id=g.user_id and r.announcement_id=p_announcement) and p_channel in ('app','whatsapp','sms','email') on conflict do nothing returning 1) select count(*) from inserted $function$;
