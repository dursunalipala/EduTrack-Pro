-- Applied on the linked Ortak Takip Supabase project as 20261215020023.
create function private.relationship_phone(p_value text)
returns text language sql immutable parallel safe set search_path='' as $$
 with p as (select regexp_replace(coalesce(p_value,''),'[^0-9]','','g') as v)
 select case when length(v)=14 and left(v,4)='0090' then right(v,10)
 when length(v)=12 and left(v,2)='90' then right(v,10)
 when length(v)=11 and left(v,1)='0' then right(v,10)
 when length(v) between 8 and 15 then v else null end from p
$$;
create function private.relationship_name(p_value text)
returns text language sql immutable parallel safe set search_path='' as $$
 select trim(regexp_replace(translate(lower(translate(coalesce(p_value,''),'İI','ii')),'ıçğöşüâîû','icgosuaiu'),'[[:space:]]+',' ','g'))
$$;
create function private.relationship_distinct_name(p_value text)
returns text language sql immutable parallel safe set search_path='' as $$
 select trim(regexp_replace(lower(translate(coalesce(p_value,''),'İI','iı')),'[[:space:]]+',' ','g'))
$$;
revoke all on function private.relationship_phone(text),private.relationship_name(text),private.relationship_distinct_name(text) from public,anon;
grant execute on function private.relationship_phone(text),private.relationship_name(text),private.relationship_distinct_name(text) to authenticated;

-- SECURITY INVOKER: every source table's existing RLS remains in force.
create function public.ortak_person_relationship_lookup(p_workspace uuid,p_query text)
returns table(source text,record_id uuid,full_name text,school text,record_status text,record_date date,phone_hint text,match_key text)
language sql stable security invoker set search_path='' as $$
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
 select src,id,nm,sch,stat,dt,case when ph is not null then right(ph,4) end,
 case when ph is not null then md5(p_workspace::text||'|'||private.relationship_distinct_name(nm)||'|'||ph) else src||':'||id::text end
 from dedup
 order by dt desc nulls last,nm,src,id
 limit 61
$$;
revoke all on function public.ortak_person_relationship_lookup(uuid,text) from public,anon;
grant execute on function public.ortak_person_relationship_lookup(uuid,text) to authenticated;

create function public.ortak_person_relationship_ai_allowed(p_workspace uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from public.workspace_members m
 where m.workspace_id=p_workspace and m.user_id=auth.uid() and m.is_active and m.archived_at is null)
 and private.has_module_permission(p_workspace,'appointments','view')
$$;
revoke all on function public.ortak_person_relationship_ai_allowed(uuid) from public,anon;
grant execute on function public.ortak_person_relationship_ai_allowed(uuid) to authenticated;
