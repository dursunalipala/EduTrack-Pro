alter table public.guardian_calendar_publications add column if not exists approval_invalidated_at timestamptz;
create or replace function private.preschool_invalidate_calendar_publication() returns trigger language plpgsql security definer set search_path to '' as $$
begin
 if (new.title,new.details,new.starts_at,new.ends_at,new.workspace_id) is distinct from (old.title,old.details,old.starts_at,old.ends_at,old.workspace_id) then
 update public.guardian_calendar_publications set approval_invalidated_at=clock_timestamp() where event_id=old.id and approval_invalidated_at is null;
 end if;
 return new;
end $$;
create trigger preschool_invalidate_calendar_publication after update on public.calendar_events for each row execute function private.preschool_invalidate_calendar_publication();
create policy guardian_calendar_scope_required on public.guardian_calendar_publications as restrictive for insert to authenticated with check (
 exists(select 1 from public.calendar_events c join public.hr_organizations o on o.workspace_id=c.workspace_id where c.id=event_id and o.id=organization_id and o.is_active and o.code in ('elit-anaokulu','elit-ilkokulu') and (class_id is null or exists(select 1 from public.edu_classes cl join public.edu_year_settings ys on ys.workspace_id=cl.workspace_id and ys.active_year_id=cl.year_id where cl.id=class_id and cl.organization_id=o.id and cl.workspace_id=c.workspace_id)))
);
create or replace function private.guardian_calendar_events() returns table(event_id uuid,enrollment_id uuid,title text,summary text,starts_at timestamptz,ends_at timestamptz) language sql stable security definer set search_path to '' as $$
 select distinct on(c.id,s.enrollment_id) c.id,s.enrollment_id,p.parent_title,p.parent_summary,p.approved_starts_at,p.approved_ends_at
 from private.guardian_portal_students() s join public.edu_enrollments e on e.id=s.enrollment_id
 join public.edu_year_settings ys on ys.workspace_id=e.workspace_id and ys.active_year_id=e.year_id
 join public.guardian_calendar_publications p on p.organization_id=e.organization_id and (p.class_id is null or p.class_id=e.class_id)
 join public.calendar_events c on c.id=p.event_id and c.workspace_id=e.workspace_id
 where auth.uid() is not null and p.approval_invalidated_at is null and p.approved_starts_at is not null and c.starts_at is not distinct from p.approved_starts_at and c.ends_at is not distinct from p.approved_ends_at
 order by c.id,s.enrollment_id,(p.class_id is not null) desc,p.published_at desc
$$;
