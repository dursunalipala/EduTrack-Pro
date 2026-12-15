
alter table private.relationship_list_entries drop constraint relationship_list_entries_list_code_check;
alter table private.relationship_list_entries add constraint relationship_list_entries_list_code_check check (list_code in ('icmal','maltepe','sertifika','rehber'));
alter table private.relationship_list_source_files drop constraint relationship_list_source_files_list_code_check;
alter table private.relationship_list_source_files add constraint relationship_list_source_files_list_code_check check (list_code in ('icmal','maltepe','sertifika','rehber'));
CREATE OR REPLACE FUNCTION private.relationship_list_search(p_workspace uuid, p_ph text, p_nm text)
 RETURNS TABLE(source text, record_id uuid, full_name text, school text, record_status text, record_date date, phone_hint text, match_key text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select 'external_list'::text, e.id, e.full_name,
    case when e.list_code='icmal' then 'Genel İcmal' when e.list_code='maltepe' then 'Maltepe Akşam Lisesi' when e.list_code='rehber' then 'Telefon Rehberi' else 'Sertifika İcmali' end,
    case when e.list_code='rehber' then 'directory' else 'listed' end,
    null::date,
    case when p_ph ~ '^([2-58][0-9]{9}|[+][1-9][0-9]{7,14})$' then right(p_ph,4) end,
    'external_list:'||e.id::text
  from private.relationship_list_access a join private.relationship_list_entries e on e.workspace_id=a.workspace_id
  where e.detail_cipher is not null and a.workspace_id=p_workspace and a.approved_user_id=(select auth.uid())
    and exists(select 1 from public.workspace_members m where m.workspace_id=a.workspace_id
        and m.user_id=a.approved_user_id and m.role::text='owner' and m.is_active and m.archived_at is null)
    and (e.list_code<>'rehber' or exists(select 1 from private.relationship_list_source_files sf where sf.workspace_id=e.workspace_id and sf.list_code=e.list_code))
    and private.has_module_permission(p_workspace,'appointments','view')
    and ((p_ph ~ '^([2-58][0-9]{9}|[+][1-9][0-9]{7,14})$' and e.phone_keys @> array[extensions.hmac(convert_to(p_ph,'UTF8'),a.phone_key,'sha256')])
      or (char_length(p_nm) between 3 and 100 and (e.list_code<>'rehber' or e.full_name<>'İsimsiz rehber kaydı') and strpos(e.name_key,p_nm)>0))
  order by (e.list_code='rehber'),e.full_name,e.list_code,e.id
  limit 31
$function$
;
CREATE OR REPLACE FUNCTION public.ortak_person_relationship_lookup(p_workspace uuid, p_query text)
 RETURNS TABLE(source text, record_id uuid, full_name text, school text, record_status text, record_date date, phone_hint text, match_key text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 with q as (
 select case when btrim(p_query) ~ '^[+()0-9 .-]+$' then private.relationship_phone(p_query) end ph,
 case when btrim(p_query) !~ '^[+()0-9 .-]+$' and char_length(private.relationship_name(p_query))>=3 then private.relationship_name(p_query) end nm
 where p_workspace is not null and auth.uid() is not null and char_length(btrim(p_query)) between 3 and 100
 and exists(select 1 from public.workspace_members m where m.workspace_id=p_workspace and m.user_id=auth.uid() and m.is_active and m.archived_at is null)
 and private.has_module_permission(p_workspace,'appointments','view')
 ), matches as (
 select 'appointment'::text src,a.id, a.full_name nm,case a.school_unit when 'aksam' then 'Elit Akşam Lisesi' when 'ilkokul' then 'Elit İlkokul' when 'anasinifi' then 'Elit Anaokulu' else 'Ortak / belirtilmemiş' end sch,
 a.outcome stat,coalesce(a.contact_date,a.appointment_date,(a.created_at at time zone 'Europe/Istanbul')::date) dt,private.relationship_phone(a.phone) ph
 from q join public.appointments a on a.workspace_id=p_workspace and a.deleted_at is null
 where (q.ph is not null and private.relationship_phone(a.phone)=q.ph) or (q.nm is not null and strpos(private.relationship_name(a.full_name),q.nm)>0)

 union all
 select 'student',s.id,concat_ws(' ',s.first_name,s.last_name),o.name,e.status,e.registration_date,private.relationship_phone(s.phone)
 from q join public.edu_students s on s.workspace_id=p_workspace and s.profile_status='active'
 join public.edu_enrollments e on e.student_id=s.id and e.workspace_id=s.workspace_id
 join public.hr_organizations o on o.id=e.organization_id and o.workspace_id=e.workspace_id
 where (q.ph is not null and private.relationship_phone(s.phone)=q.ph)
 or (q.nm is not null and strpos(private.relationship_name(concat_ws(' ',s.first_name,s.last_name)),q.nm)>0)

 union all
 select 'guardian',g.id,concat_ws(' ',g.first_name,g.last_name),o.name,e.status,e.registration_date,private.relationship_phone(g.phone)
 from q join public.edu_guardians g on g.workspace_id=p_workspace
 join public.edu_student_guardians l on l.guardian_id=g.id and l.workspace_id=g.workspace_id
 join public.edu_students s on s.id=l.student_id and s.workspace_id=l.workspace_id and s.profile_status='active'
 join public.edu_enrollments e on e.student_id=s.id and e.workspace_id=s.workspace_id
 join public.hr_organizations o on o.id=e.organization_id and o.workspace_id=e.workspace_id
 where (q.ph is not null and private.relationship_phone(g.phone)=q.ph)
 or (q.nm is not null and strpos(private.relationship_name(concat_ws(' ',g.first_name,g.last_name)),q.nm)>0)

 union all
 select 'candidate',c.id,c.full_name,o.name,c.stage,(c.created_at at time zone 'Europe/Istanbul')::date,private.relationship_phone(c.phone)
 from q join public.hr_candidates c on c.workspace_id=p_workspace
 join public.hr_job_openings j on j.id=c.opening_id and j.workspace_id=c.workspace_id
 join public.hr_organizations o on o.id=j.organization_id and o.workspace_id=j.workspace_id
 where (c.retain_until is null or c.retain_until>=(now() at time zone 'Europe/Istanbul')::date)
 and ((q.ph is not null and private.relationship_phone(c.phone)=q.ph)
 or (q.nm is not null and strpos(private.relationship_name(c.full_name),q.nm)>0))

 union all
 select 'staff',h.id,concat_ws(' ',h.first_name,h.last_name),o.name,
 case when h.status='active' and j.start_date<=(now() at time zone 'Europe/Istanbul')::date and (j.end_date is null or j.end_date>=(now() at time zone 'Europe/Istanbul')::date) then 'active' else 'historical' end,
 j.start_date,null::text
 from q join public.hr_employees h on h.workspace_id=p_workspace
 join public.hr_employments j on j.employee_id=h.id and j.workspace_id=h.workspace_id
 join public.hr_organizations o on o.id=j.organization_id and o.workspace_id=j.workspace_id
 where q.nm is not null and strpos(private.relationship_name(concat_ws(' ',h.first_name,h.last_name)),q.nm)>0
 ), dedup as (
 select distinct on (src,id,sch,stat) src,id,nm,sch,stat,dt,ph
 from matches where nullif(btrim(nm),'') is not null order by src,id,sch,stat,dt desc nulls last
 )
 , all_visible as (
 select src,id,nm,sch,stat,dt,case when ph is not null then right(ph,4) end as hint,
 case when ph is not null then md5(p_workspace::text||'|'||private.relationship_distinct_name(nm)||'|'||ph) else src||':'||id::text end as bucket
 from dedup
 union all
 select e.* from q cross join lateral private.relationship_list_search(p_workspace,case when btrim(p_query) ~ '^[+()0-9 .-]+$' and (btrim(p_query) like '+%' or regexp_replace(p_query,'[^0-9]','','g') like '00%')
     and regexp_replace(p_query,'[^0-9]','','g') !~ '^(00)?90[2-58][0-9]{9}$'
   then '+'||regexp_replace(regexp_replace(p_query,'[^0-9]','','g'),'^00','') else q.ph end,q.nm) e
 )
 select * from all_visible
 order by dt desc nulls last,nm,src,id
 limit 61
$function$
;
