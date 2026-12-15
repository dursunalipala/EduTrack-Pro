
alter table private.relationship_list_entries add column detail_cipher bytea;

create function private.relationship_list_card(p_workspace uuid,p_record uuid)
returns jsonb language sql stable security definer set search_path=''
as $fn$
 select jsonb_strip_nulls(jsonb_build_object('list_code',e.list_code,'details',
   case when e.detail_cipher is not null then extensions.pgp_sym_decrypt(
     e.detail_cipher,encode(extensions.hmac(convert_to('relationship-card:v1','UTF8'),a.phone_key,'sha256'),'hex'))::jsonb end))
 from private.relationship_list_entries e join private.relationship_list_access a using (workspace_id)
 where e.workspace_id=p_workspace and e.id=p_record and a.approved_user_id=(select auth.uid())
   and exists(select 1 from public.workspace_members m where m.workspace_id=a.workspace_id and m.user_id=a.approved_user_id
       and m.role::text='owner' and m.is_active and m.archived_at is null)
   and private.has_module_permission(p_workspace,'appointments','view')
$fn$;
revoke all on function private.relationship_list_card(uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function private.relationship_list_card(uuid,uuid) to authenticated;

create function public.ortak_person_relationship_card(p_workspace uuid,p_source text,p_record uuid)
returns jsonb language plpgsql stable security invoker set search_path=''
as $fn$
declare out_value jsonb;
begin
 if not exists(select 1 from public.workspace_members m where m.workspace_id=p_workspace and m.user_id=(select auth.uid())
      and m.role::text='owner' and m.is_active and m.archived_at is null)
   or not coalesce(private.has_module_permission(p_workspace,'appointments','view'),false) then return null; end if;
 case p_source
 when 'external_list' then return private.relationship_list_card(p_workspace,p_record);
 when 'student' then
  select jsonb_build_object('phone',s.phone,'registrations',(
     select jsonb_agg(to_jsonb(r)) from (
       select o.name as school,y.name as school_year,c.grade,c.section,en.group_name,en.student_number,en.status,en.registration_date
       from public.edu_enrollments en
       join public.hr_organizations o on o.id=en.organization_id and o.workspace_id=en.workspace_id
       left join public.edu_years y on y.id=en.year_id and y.workspace_id=en.workspace_id
       left join public.edu_classes c on c.id=en.class_id and c.workspace_id=en.workspace_id
       where en.student_id=s.id and en.workspace_id=s.workspace_id
       order by en.registration_date desc nulls last,en.id limit 25
     ) r))
   into out_value from public.edu_students s where s.id=p_record and s.workspace_id=p_workspace and s.profile_status='active'
    and exists(select 1 from public.edu_enrollments en where en.student_id=s.id and en.workspace_id=s.workspace_id);
 when 'guardian' then
  select jsonb_build_object('phone',g.phone,'links',(
    select jsonb_agg(to_jsonb(r)) from (
      select concat_ws(' ',s.first_name,s.last_name) as student,l.relationship
      from public.edu_student_guardians l join public.edu_students s on s.id=l.student_id and s.workspace_id=l.workspace_id
      where l.guardian_id=g.id and l.workspace_id=g.workspace_id and s.profile_status='active'
      order by s.first_name,s.last_name,s.id limit 20
    ) r))
   into out_value from public.edu_guardians g where g.id=p_record and g.workspace_id=p_workspace
   and exists(select 1 from public.edu_student_guardians l join public.edu_students s on s.id=l.student_id and s.workspace_id=l.workspace_id
     join public.edu_enrollments en on en.student_id=s.id and en.workspace_id=s.workspace_id
     where l.guardian_id=g.id and l.workspace_id=g.workspace_id and s.profile_status='active');
 when 'appointment' then
  select jsonb_build_object('phone',a.phone,'grade',a.grade,'branch',a.branch,'appointment_date',a.appointment_date,'appointment_time',a.appointment_time)
   into out_value from public.appointments a where a.id=p_record and a.workspace_id=p_workspace and a.deleted_at is null;
 when 'candidate' then
  select jsonb_build_object('phone',c.phone,'position',o.title,'opening_id',o.id)
   into out_value from public.hr_candidates c join public.hr_job_openings o on o.id=c.opening_id and o.workspace_id=c.workspace_id
   where c.id=p_record and c.workspace_id=p_workspace
    and (c.retain_until is null or c.retain_until>=(now() at time zone 'Europe/Istanbul')::date);
 when 'staff' then
  select jsonb_build_object('positions',(
    select jsonb_agg(to_jsonb(r)) from (
      select o.name as school,x.position_title,x.start_date,x.end_date from public.hr_employments x
      join public.hr_organizations o on o.id=x.organization_id and o.workspace_id=x.workspace_id
      where x.employee_id=h.id and x.workspace_id=h.workspace_id order by x.start_date desc limit 20
    ) r)) into out_value from public.hr_employees h where h.id=p_record and h.workspace_id=p_workspace
   and exists(select 1 from public.hr_employments x where x.employee_id=h.id and x.workspace_id=h.workspace_id);
 else return null;
 end case;
 return out_value;
end;
$fn$;
revoke all on function public.ortak_person_relationship_card(uuid,text,uuid) from public, anon, authenticated, service_role;
grant execute on function public.ortak_person_relationship_card(uuid,text,uuid) to authenticated;
create or replace function private.relationship_list_search(p_workspace uuid,p_ph text,p_nm text)
returns table(source text,record_id uuid,full_name text,school text,record_status text,record_date date,phone_hint text,match_key text)
language sql stable security definer set search_path=''
as $fn$
  select 'external_list'::text, e.id, e.full_name,
    case when e.list_code='icmal' then 'Genel İcmal' when e.list_code='maltepe' then 'Maltepe Akşam Lisesi' else 'Sertifika İcmali' end,
    'listed'::text,
    null::date,
    case when p_ph ~ '^[2-58][0-9]{9}$' then right(p_ph,4) end,
    'external_list:'||e.id::text
  from private.relationship_list_access a join private.relationship_list_entries e on e.workspace_id=a.workspace_id
  where a.workspace_id=p_workspace and a.approved_user_id=(select auth.uid())
    and exists(select 1 from public.workspace_members m where m.workspace_id=a.workspace_id
        and m.user_id=a.approved_user_id and m.role::text='owner' and m.is_active and m.archived_at is null)
    and private.has_module_permission(p_workspace,'appointments','view')
    and ((p_ph ~ '^[2-58][0-9]{9}$' and e.phone_keys @> array[extensions.hmac(convert_to(p_ph,'UTF8'),a.phone_key,'sha256')])
      or (char_length(p_nm) between 3 and 100 and strpos(e.name_key,p_nm)>0))
  order by e.full_name,e.list_code,e.id
  limit 31
$fn$;
