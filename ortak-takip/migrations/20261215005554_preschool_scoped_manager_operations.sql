-- Applied to the linked Ortak Takip Supabase project as migration 20261215005554.
-- Requires the previously deployed preschool, parent portal and media schemas.
create function private.preschool_manager_enrollment(p_enrollment uuid,p_action text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.edu_enrollments e
 join public.hr_organizations o on o.id=e.organization_id and o.workspace_id=e.workspace_id
 join public.edu_students s on s.id=e.student_id and s.workspace_id=e.workspace_id
 join public.edu_years y on y.id=e.year_id and y.workspace_id=e.workspace_id
 where e.id=p_enrollment and e.status='active' and s.profile_status='active'
 and (now() at time zone 'Europe/Istanbul')::date between y.start_date and y.end_date
 and private.preschool_manager_access(o.id,p_action))
$$;
create function private.preschool_manager_workspace(p_workspace uuid,p_action text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.hr_organizations o where o.workspace_id=p_workspace
 and private.preschool_manager_access(o.id,p_action))
$$;
revoke all on function private.preschool_manager_enrollment(uuid,text), private.preschool_manager_workspace(uuid,text) from public,anon;
grant execute on function private.preschool_manager_enrollment(uuid,text), private.preschool_manager_workspace(uuid,text) to authenticated;

create or replace function public.preschool_my_manager_capabilities(p_workspace uuid)
returns jsonb language sql stable set search_path='' as $$
select jsonb_build_object('view',private.preschool_manager_workspace(p_workspace,'view'),
 'approve',private.preschool_manager_workspace(p_workspace,'approve'),
 'manage',private.preschool_manager_workspace(p_workspace,'manage'),
 'create',private.preschool_manager_workspace(p_workspace,'create'),
 'edit',private.preschool_manager_workspace(p_workspace,'edit'))
$$;
revoke all on function public.preschool_my_manager_capabilities(uuid) from public,anon;
grant execute on function public.preschool_my_manager_capabilities(uuid) to authenticated;

create function private.preschool_manager_ai_scope(p_class uuid,p_enrollment uuid,p_kind text)
returns boolean language sql stable security definer set search_path='' as $$
 select p_kind in ('daily','weekly','monthly','development') and ((p_kind='development')=(p_enrollment is not null)) and exists(
 select 1 from public.edu_classes c
 join public.hr_organizations o on o.id=c.organization_id and o.workspace_id=c.workspace_id
 join public.edu_years y on y.id=c.year_id and y.workspace_id=c.workspace_id
 where c.id=p_class and (now() at time zone 'Europe/Istanbul')::date between y.start_date and y.end_date
 and private.preschool_manager_access(o.id,'create')
 and (p_enrollment is null or exists(select 1 from public.edu_enrollments e
 where e.id=p_enrollment and e.class_id=c.id and e.organization_id=c.organization_id and e.workspace_id=c.workspace_id and e.year_id=c.year_id
 and private.preschool_manager_enrollment(e.id,'create'))))
$$;
revoke all on function private.preschool_manager_ai_scope(uuid,uuid,text) from public,anon;
grant execute on function private.preschool_manager_ai_scope(uuid,uuid,text) to authenticated;
create or replace function public.preschool_my_plan_permission(p_class uuid,p_enrollment uuid,p_kind text)
returns boolean language sql stable set search_path='' as $$
select private.preschool_teacher_can_draft(p_class,p_enrollment,p_kind) or private.preschool_manager_ai_scope(p_class,p_enrollment,p_kind)
$$;

create policy preschool_manager_inbox_read on public.guardian_communication_threads for select to authenticated
using(private.preschool_manager_enrollment(enrollment_id,'manage'));
create policy preschool_manager_inbox_update on public.guardian_communication_threads for update to authenticated
using(private.preschool_manager_enrollment(enrollment_id,'manage'))
with check(private.preschool_manager_enrollment(enrollment_id,'manage'));

create function private.preschool_manager_inbox(p_workspace uuid)
returns table(id uuid,enrollment_id uuid,subject text,body text,kind text,status text,created_at timestamptz)
language sql stable security definer set search_path='' as $$
select t.id,t.enrollment_id,t.subject,t.body,t.kind,t.status,t.created_at from public.guardian_communication_threads t
join public.edu_enrollments e on e.id=t.enrollment_id
where e.workspace_id=p_workspace and private.preschool_manager_enrollment(e.id,'manage')
$$;
create function public.preschool_manager_inbox(p_workspace uuid)
returns table(id uuid,enrollment_id uuid,subject text,body text,kind text,status text,created_at timestamptz)
language sql stable set search_path='' as $$select * from private.preschool_manager_inbox(p_workspace)$$;
revoke all on function private.preschool_manager_inbox(uuid), public.preschool_manager_inbox(uuid) from public,anon;
grant execute on function private.preschool_manager_inbox(uuid), public.preschool_manager_inbox(uuid) to authenticated;

create policy preschool_scoped_meal_drafts_read on public.preschool_meal_menus for select to authenticated
using(scope='preschool' and private.preschool_manager_workspace(workspace_id,'view'));
create policy preschool_scoped_meal_drafts_insert on public.preschool_meal_menus for insert to authenticated
with check(scope='preschool' and created_by=auth.uid() and private.preschool_manager_workspace(workspace_id,'create'));
create policy preschool_scoped_meal_publication_read on public.preschool_meal_publications for select to authenticated
using(scope='preschool' and private.preschool_manager_workspace(workspace_id,'view'));
create policy preschool_scoped_meal_publication_insert on public.preschool_meal_publications for insert to authenticated
with check(scope='preschool' and private.preschool_manager_workspace(workspace_id,'approve'));
create policy preschool_scoped_meal_publication_update on public.preschool_meal_publications for update to authenticated
using(scope='preschool' and private.preschool_manager_workspace(workspace_id,'approve'))
with check(scope='preschool' and private.preschool_manager_workspace(workspace_id,'approve'));
create policy preschool_scoped_meal_publication_delete on public.preschool_meal_publications for delete to authenticated
using(scope='preschool' and private.preschool_manager_workspace(workspace_id,'approve'));

create policy preschool_manager_daily_revoke on public.preschool_daily_publications for update to authenticated
using(revoked_at is null and private.preschool_manager_enrollment(enrollment_id,'approve'))
with check(revoked_at is not null and private.preschool_manager_enrollment(enrollment_id,'approve'));

CREATE OR REPLACE FUNCTION private.guardian_communication_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ declare t public.guardian_communication_threads%rowtype; w uuid; actor uuid:=auth.uid(); msg text; to_guardian boolean; begin if actor is null then return new; end if; if tg_table_name='guardian_communication_replies' then select * into t from public.guardian_communication_threads where id=new.thread_id; to_guardian:=actor<>t.guardian_user_id; msg:=case when to_guardian then 'Okuldan yeni yanıt' else 'Veliden yeni yanıt' end; else t:=new; if tg_op='UPDATE' then if old.status=new.status then return new; end if; to_guardian:=true; msg:='Veli talebi durumu güncellendi'; else to_guardian:=false; msg:=case when t.kind='request' then 'Yeni veli talebi' else 'Yeni veli mesajı' end; end if; end if; select workspace_id into w from public.edu_enrollments where id=t.enrollment_id; if w is null then return new; end if; if to_guardian then if (private.guardian_communication_owner(t.enrollment_id) or private.preschool_manager_enrollment(t.enrollment_id,'manage')) and t.guardian_user_id<>actor then insert into public.user_notifications(workspace_id,recipient_id,kind,title,payload) values(w,t.guardian_user_id,'guardian_communication',msg,jsonb_build_object('thread_id',t.id)); end if; elsif actor=t.guardian_user_id then insert into public.user_notifications(workspace_id,recipient_id,kind,title,payload) select distinct w,m.user_id,'guardian_communication',msg,jsonb_build_object('thread_id',t.id) from public.workspace_members m where m.workspace_id=w and m.role='owner' and m.is_active and m.archived_at is null and m.user_id<>actor; end if; return new; end $function$;
CREATE OR REPLACE FUNCTION private.guardian_plan_publish(p_plan uuid, p_summary text, p_publish boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ begin if auth.uid() is null or not exists(select 1 from public.preschool_education_plans p join public.edu_classes c on c.id=p.class_id join public.hr_organizations o on o.id=c.organization_id where p.id=p_plan and o.code='elit-anaokulu' and (private.has_workspace_role(c.workspace_id,array['owner']) or private.preschool_manager_access(o.id,'approve'))) then return false; end if; if not p_publish then update public.guardian_plan_publications set revoked_at=now() where plan_id=p_plan; return found; end if; if p_summary is null or length(btrim(p_summary)) not between 1 and 4000 then return false; end if; insert into public.guardian_plan_publications(plan_id,parent_summary) values(p_plan,btrim(p_summary)) on conflict(plan_id) do update set parent_summary=excluded.parent_summary,published_at=now(),published_by=auth.uid(),revoked_at=null; return true; end $function$;
CREATE OR REPLACE FUNCTION private.guardian_portfolio_publish(p_observation uuid, p_publish boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ begin if auth.uid() is null or not exists(select 1 from public.preschool_portfolio p join public.edu_enrollments e on e.id=p.enrollment_id join public.hr_organizations o on o.id=e.organization_id where p.id=p_observation and o.code='elit-anaokulu' and (private.has_workspace_role(e.workspace_id,array['owner']) or private.preschool_manager_access(o.id,'approve'))) then return false; end if; if p_publish then insert into public.guardian_portfolio_publications(observation_id) values(p_observation) on conflict(observation_id) do update set published_at=now(),published_by=auth.uid(),revoked_at=null; return true; else update public.guardian_portfolio_publications set revoked_at=now() where observation_id=p_observation; return found; end if; end $function$;
CREATE OR REPLACE FUNCTION private.guardian_daily_read_list(p_report uuid)
 RETURNS TABLE(guardian_name text, read_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ with eligible as (select g.user_id, min(concat_ws(' ',v.first_name,v.last_name)) as guardian_name from public.preschool_daily_publications p join public.edu_enrollments e on e.id=p.enrollment_id join public.hr_organizations o on o.id=e.organization_id and o.workspace_id=e.workspace_id join public.edu_students s on s.id=e.student_id and s.workspace_id=e.workspace_id join public.edu_years y on y.id=e.year_id and y.workspace_id=e.workspace_id join public.edu_student_guardians l on l.student_id=s.id and l.workspace_id=s.workspace_id join public.edu_guardians v on v.id=l.guardian_id and v.workspace_id=l.workspace_id join public.preschool_guardian_access g on g.student_id=l.student_id and g.guardian_id=l.guardian_id and g.workspace_id=l.workspace_id where p.id=p_report and p.revoked_at is null and auth.uid() is not null and (private.has_workspace_role(o.workspace_id,array['owner']) or private.preschool_manager_access(o.id,'approve')) and g.active and l.legal_guardian and l.portal_requested and private.preschool_guardian_link_valid(l.workspace_id,l.guardian_id,g.user_id) and s.profile_status='active' and e.status='active' and o.is_active and o.code='elit-anaokulu' and (now() at time zone 'Europe/Istanbul')::date between y.start_date and y.end_date group by g.user_id)  select g.guardian_name,r.read_at from eligible g left join public.guardian_daily_report_reads r on r.user_id=g.user_id and r.report_id=p_report order by r.read_at nulls first,g.guardian_name $function$;
create function private.preschool_manager_pickup_people(p_enrollment uuid)
returns table(guardian_id uuid,first_name text,last_name text,relationship text)
language sql stable security definer set search_path='' as $$
select g.id,g.first_name,g.last_name,l.relationship from public.edu_enrollments e
join public.edu_student_guardians l on l.workspace_id=e.workspace_id and l.student_id=e.student_id
join public.edu_guardians g on g.workspace_id=l.workspace_id and g.id=l.guardian_id
where e.id=p_enrollment and private.preschool_manager_enrollment(e.id,'view')
$$;
create function public.preschool_manager_pickup_people(p_enrollment uuid)
returns table(guardian_id uuid,first_name text,last_name text,relationship text)
language sql stable set search_path='' as $$select * from private.preschool_manager_pickup_people(p_enrollment)$$;
create function private.preschool_manager_pickup_guardian(p_enrollment uuid,p_guardian uuid,p_action text)
returns boolean language sql stable security definer set search_path='' as $$
 select private.preschool_manager_enrollment(p_enrollment,p_action)
 and exists(select 1 from public.edu_enrollments e join public.edu_student_guardians l
 on l.workspace_id=e.workspace_id and l.student_id=e.student_id
 where e.id=p_enrollment and l.guardian_id=p_guardian)
$$;
revoke all on function private.preschool_manager_pickup_people(uuid),public.preschool_manager_pickup_people(uuid),private.preschool_manager_pickup_guardian(uuid,uuid,text) from public,anon;
grant execute on function private.preschool_manager_pickup_people(uuid),public.preschool_manager_pickup_people(uuid),private.preschool_manager_pickup_guardian(uuid,uuid,text) to authenticated;
create policy pickup_manager_notice_read on public.preschool_pickup_notices for select to authenticated
using(private.preschool_manager_enrollment(enrollment_id,'view'));
create policy pickup_manager_notice_insert on public.preschool_pickup_notices for insert to authenticated
with check(created_by=auth.uid() and status='pending' and pickup_at>now()
 and private.preschool_manager_enrollment(enrollment_id,'create')
 and (pickup_guardian_id is null or private.preschool_manager_pickup_guardian(enrollment_id,pickup_guardian_id,'create')));
create policy pickup_manager_notice_update on public.preschool_pickup_notices for update to authenticated
using(status in ('pending','acknowledged') and private.preschool_manager_enrollment(enrollment_id,'edit'))
with check(status in ('acknowledged','cancelled') and private.preschool_manager_enrollment(enrollment_id,'edit'));
create policy pickup_manager_auth_read on public.preschool_pickup_authorizations for select to authenticated
using(private.preschool_manager_enrollment(enrollment_id,'view'));
create policy pickup_manager_auth_insert on public.preschool_pickup_authorizations for insert to authenticated
with check(created_by=auth.uid() and private.preschool_manager_pickup_guardian(enrollment_id,guardian_id,'manage'));
create policy pickup_manager_auth_update on public.preschool_pickup_authorizations for update to authenticated
using(private.preschool_manager_enrollment(enrollment_id,'manage'))
with check(private.preschool_manager_pickup_guardian(enrollment_id,guardian_id,'manage'));
create policy pickup_manager_handover_read on public.preschool_handover_events for select to authenticated
using(private.preschool_manager_enrollment(enrollment_id,'view'));
create policy pickup_manager_handover_insert on public.preschool_handover_events for insert to authenticated
with check(actor_id=auth.uid() and private.preschool_manager_enrollment(enrollment_id,'create')
 and abs(extract(epoch from (event_at-now()))) <60
 and direction in ('in','out')
 and private.preschool_manager_pickup_guardian(enrollment_id,guardian_id,'create')
 and exists(select 1 from public.preschool_pickup_authorizations a
 where a.enrollment_id=preschool_handover_events.enrollment_id and a.guardian_id=preschool_handover_events.guardian_id and a.active));
alter table public.guardian_calendar_publications add column approved_starts_at timestamptz, add column approved_ends_at timestamptz;
update public.guardian_calendar_publications p set approved_starts_at=c.starts_at,approved_ends_at=c.ends_at
 from public.calendar_events c where c.id=p.event_id;
alter table public.guardian_calendar_publications alter column approved_starts_at set not null;
create function private.preschool_snapshot_calendar_publication()
returns trigger language plpgsql set search_path='' as $$
begin
 select c.starts_at,c.ends_at into new.approved_starts_at,new.approved_ends_at
 from public.calendar_events c where c.id=new.event_id;
 if not found then raise exception 'Calendar event unavailable'; end if;
 return new;
end $$;
create trigger guardian_calendar_capture_approved_dates before insert on public.guardian_calendar_publications
for each row execute function private.preschool_snapshot_calendar_publication();

create policy preschool_scoped_calendar_read on public.guardian_calendar_publications for select to authenticated
using(private.preschool_manager_access(organization_id,'view'));
create policy preschool_scoped_calendar_insert on public.guardian_calendar_publications for insert to authenticated
with check(published_by=auth.uid() and private.preschool_manager_access(organization_id,'approve')
 and exists(select 1 from public.calendar_events c join public.hr_organizations o on o.workspace_id=c.workspace_id
 where c.id=guardian_calendar_publications.event_id and o.id=guardian_calendar_publications.organization_id));
create policy preschool_scoped_calendar_delete on public.guardian_calendar_publications for delete to authenticated
using(private.preschool_manager_access(organization_id,'approve'));

CREATE OR REPLACE FUNCTION private.guardian_calendar_events()
 RETURNS TABLE(event_id uuid, enrollment_id uuid, title text, summary text, starts_at timestamp with time zone, ends_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select distinct on(c.id,s.enrollment_id) c.id,s.enrollment_id,p.parent_title,p.parent_summary,p.approved_starts_at,p.approved_ends_at from private.guardian_portal_students() s join public.edu_enrollments e on e.id=s.enrollment_id join public.guardian_calendar_publications p on p.organization_id=e.organization_id and (p.class_id is null or p.class_id=e.class_id) join public.calendar_events c on c.id=p.event_id and c.workspace_id=e.workspace_id where auth.uid() is not null order by c.id,s.enrollment_id,(p.class_id is not null) desc,p.published_at desc $function$;
create function private.preschool_manager_school_year(p_workspace uuid,p_organization uuid,p_year uuid,p_action text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.hr_organizations o join public.edu_years y on y.workspace_id=o.workspace_id
 where o.id=p_organization and o.workspace_id=p_workspace and y.id=p_year and private.preschool_manager_access(o.id,p_action))
$$;
create function private.preschool_manager_media_path(p_path text,p_action text)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare p text[];
begin
 p:=string_to_array(p_path,'/');
 if coalesce(array_length(p,1),0)<>5 or p[4]<>'preschool'
 or p[5] !~ '^[a-f0-9]{64}[.]webp$'
 or p[1] !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
 or p[2] !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
 or p[3] !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then return false; end if;
 return private.preschool_manager_school_year(p[1]::uuid,p[2]::uuid,p[3]::uuid,p_action);
end $$;
revoke all on function private.preschool_manager_school_year(uuid,uuid,uuid,text),private.preschool_manager_media_path(text,text) from public,anon;
grant execute on function private.preschool_manager_school_year(uuid,uuid,uuid,text),private.preschool_manager_media_path(text,text) to authenticated;
create policy preschool_media_manager_asset_read on public.media_assets for select to authenticated
using(module='preschool' and private.preschool_manager_school_year(workspace_id,organization_id,year_id,'view'));
create policy preschool_media_manager_asset_insert on public.media_assets for insert to authenticated
with check(module='preschool' and provider='supabase' and created_by=auth.uid() and trashed_at is null
 and mime_type='image/webp' and sha256~'^[a-f0-9]{64}$' and object_path=workspace_id::text||'/'||organization_id::text||'/'||year_id::text||'/preschool/'||sha256||'.webp'
 and private.preschool_manager_school_year(workspace_id,organization_id,year_id,'create'));
create policy preschool_media_manager_asset_edit on public.media_assets for update to authenticated
using(module='preschool' and private.preschool_manager_school_year(workspace_id,organization_id,year_id,'edit'))
with check(module='preschool' and private.preschool_manager_school_year(workspace_id,organization_id,year_id,'edit'));
create policy preschool_media_manager_storage_read on storage.objects for select to authenticated
using(bucket_id='ortak-media-private' and private.preschool_manager_media_path(name,'view')
 and exists(select 1 from public.media_assets a where a.object_path=objects.name and a.module='preschool'));
create policy preschool_media_manager_storage_insert on storage.objects for insert to authenticated
with check(bucket_id='ortak-media-private' and private.preschool_manager_media_path(name,'create'));
create policy preschool_media_manager_albums_read on public.media_albums for select to authenticated
using(private.preschool_manager_school_year(workspace_id,organization_id,year_id,'view'));
create policy preschool_media_manager_albums_insert on public.media_albums for insert to authenticated
with check(private.preschool_manager_school_year(workspace_id,organization_id,year_id,'create'));
create policy preschool_media_manager_albums_edit on public.media_albums for update to authenticated
using(private.preschool_manager_school_year(workspace_id,organization_id,year_id,'edit'))
with check(private.preschool_manager_school_year(workspace_id,organization_id,year_id,'edit'));
create policy preschool_media_manager_items_read on public.media_album_items for select to authenticated
using(exists(select 1 from public.media_albums a join public.media_assets m
 on m.workspace_id=a.workspace_id and m.organization_id=a.organization_id and m.year_id=a.year_id
 where a.id=album_id and m.id=asset_id and m.module='preschool' and private.preschool_manager_school_year(a.workspace_id,a.organization_id,a.year_id,'view')));
create policy preschool_media_manager_items_link on public.media_album_items for insert to authenticated
with check(exists(select 1 from public.media_albums a join public.media_assets m
 on m.workspace_id=a.workspace_id and m.organization_id=a.organization_id and m.year_id=a.year_id
 where a.id=album_id and m.id=asset_id and m.module='preschool' and m.trashed_at is null and private.preschool_manager_school_year(a.workspace_id,a.organization_id,a.year_id,'edit')));
create policy preschool_media_manager_items_unlink on public.media_album_items for delete to authenticated
using(exists(select 1 from public.media_albums a join public.media_assets m
 on m.workspace_id=a.workspace_id and m.organization_id=a.organization_id and m.year_id=a.year_id
 where a.id=album_id and m.id=asset_id and m.module='preschool' and private.preschool_manager_school_year(a.workspace_id,a.organization_id,a.year_id,'edit')));
create policy preschool_media_manager_students_read on public.media_student_links for select to authenticated
using(exists(select 1 from public.media_assets m join public.edu_enrollments e
 on e.workspace_id=m.workspace_id and e.organization_id=m.organization_id and e.year_id=m.year_id
 where m.id=asset_id and e.id=enrollment_id and m.module='preschool' and private.preschool_manager_school_year(m.workspace_id,m.organization_id,m.year_id,'view')));
create policy preschool_media_manager_students_link on public.media_student_links for insert to authenticated
with check(exists(select 1 from public.media_assets m join public.edu_enrollments e
 on e.workspace_id=m.workspace_id and e.organization_id=m.organization_id and e.year_id=m.year_id
 where m.id=asset_id and e.id=enrollment_id and m.module='preschool' and m.trashed_at is null and private.preschool_manager_enrollment(e.id,'edit')));
create policy preschool_media_manager_year_read on public.media_year_archives for select to authenticated
using(private.preschool_manager_school_year(workspace_id,organization_id,year_id,'view'));

create policy preschool_manager_profile_photo_read on storage.objects for select to authenticated
using(bucket_id='edu-student-photos' and exists(select 1 from public.edu_enrollments e
 where objects.name=e.workspace_id::text||'/'||e.student_id::text||'/profile.webp'
 and private.preschool_manager_enrollment(e.id,'view')));
