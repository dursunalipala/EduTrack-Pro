
alter table private.relationship_list_entries add column study_scope integer[] not null default array[]::integer[];

create function private.relationship_grade_number(p_grade text) returns integer
language sql immutable parallel safe set search_path=''
as $fn$
 select substring(private.relationship_name(p_grade) from '^(1[0-2]|[1-9])([[:space:][:punct:]]*(sinif(i)?|[a-z]))?[[:space:].]*$')::integer
$fn$;
revoke all on function private.relationship_grade_number(text) from public,anon,authenticated,service_role;
grant execute on function private.relationship_grade_number(text) to authenticated;

create function private.relationship_observation_study_code(o jsonb) returns integer
language sql immutable parallel safe set search_path=''
as $fn$
 select coalesce(substring(o->>'tab' from '^(20[0-9]{2})[[:space:]/-]+(20)?[0-9]{2}')::integer,0)*100
    +coalesce(private.relationship_grade_number(o->>'grade'),0)
$fn$;
revoke all on function private.relationship_observation_study_code(jsonb) from public,anon,authenticated,service_role;

create function private.relationship_matches_study_scope(p_scopes integer[],p_grade integer,p_year integer)
returns boolean language sql immutable parallel safe set search_path=''
as $fn$
 select exists(select 1 from unnest(p_scopes) s where s>0
  and (p_grade is null or s%100=p_grade) and (p_year is null or s/100=p_year))
$fn$;
revoke all on function private.relationship_matches_study_scope(integer[],integer,integer) from public,anon,authenticated,service_role;

create function private.relationship_address_in_study_scope(p_cipher bytea,p_key bytea,p_tokens text[],p_grade integer,p_year integer)
returns boolean language sql stable set search_path=''
as $fn$
 select exists (
  select 1 from jsonb_array_elements((extensions.pgp_sym_decrypt(p_cipher,encode(extensions.hmac(convert_to('relationship-card:v1','UTF8'),p_key,'sha256'),'hex'))::jsonb)->'observations') x
  cross join lateral (
    select x->>'address' as v union all select x->>'guardian_address'
    union all select v from jsonb_array_elements_text(coalesce(x->'addresses','[]'::jsonb)) v
  ) addr
  where nullif(addr.v,'') is not null
    and private.relationship_matches_study_scope(array[private.relationship_observation_study_code(x)],p_grade,p_year)
    and private.relationship_address_tokens(addr.v) @> p_tokens
 )
$fn$;
revoke all on function private.relationship_address_in_study_scope(bytea,bytea,text[],integer,integer) from public,anon,authenticated,service_role;

create function private.relationship_rebuild_study_scopes(p_workspace uuid) returns bigint
language sql volatile set search_path=''
as $fn$
 with source_rows as materialized (
  select e.id,extensions.pgp_sym_decrypt(e.detail_cipher,encode(extensions.hmac(convert_to('relationship-card:v1','UTF8'),a.phone_key,'sha256'),'hex'))::jsonb as d
  from private.relationship_list_entries e join private.relationship_list_access a using(workspace_id)
  where e.workspace_id=p_workspace and e.list_code in ('icmal','maltepe') and e.detail_cipher is not null
 ), scopes as materialized (
   select x.id,array(select distinct private.relationship_observation_study_code(o) from jsonb_array_elements(x.d->'observations') o where private.relationship_observation_study_code(o)>0) codes
   from source_rows x
 ), affected as (
   update private.relationship_list_entries e set study_scope=s.codes from scopes s
   where e.workspace_id=p_workspace and e.id=s.id and e.study_scope is distinct from s.codes returning 1
 ) select count(*) from affected
$fn$;
revoke all on function private.relationship_rebuild_study_scopes(uuid) from public,anon,authenticated,service_role;
select private.relationship_rebuild_study_scopes(a.workspace_id) from private.relationship_list_access a;
CREATE OR REPLACE FUNCTION private.relationship_list_search_narrowed(p_workspace uuid, p_ph text, p_nm text, p_raw text,p_grade integer,p_current boolean)
 RETURNS TABLE(source text, record_id uuid, full_name text, school text, record_status text, record_date date, phone_hint text, match_key text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 with permitted as materialized (
   select a.workspace_id,a.phone_key,a.family_enabled
   from private.relationship_list_access a
   where a.workspace_id=p_workspace and a.approved_user_id=(select auth.uid())
     and exists(select 1 from public.workspace_members m where m.workspace_id=a.workspace_id and m.user_id=a.approved_user_id and m.role::text='owner' and m.is_active and m.archived_at is null)
     and private.has_module_permission(p_workspace,'appointments','view')
 ), terms as materialized (
   select p.*,
     case when btrim(p_raw) ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then lower(btrim(p_raw)) end as mail,
     (p_raw ~* '^adres[[:space:]]*:') as address_only,
     case when p_raw ~* '^adres[[:space:]]*:' or (position('@' in p_raw)=0 and private.relationship_name(p_raw) ~ '[a-z]{3,}')
          then private.relationship_address_tokens(regexp_replace(p_raw,'^adres[[:space:]]*:[[:space:]]*','','i')) end as addr,
     case when private.relationship_name(p_raw) ~ '^[a-z]{2}$' then private.relationship_name(p_raw) end as short,
     case when p_ph ~ '^([2-58][0-9]{9}|[+][1-9][0-9]{7,14})$' then p_ph end as ph,
     coalesce((select extract(year from y.start_date)::int from public.edu_year_settings z join public.edu_years y on y.id=z.active_year_id and y.workspace_id=z.workspace_id where z.workspace_id=p.workspace_id limit 1),
       extract(year from now() at time zone 'Europe/Istanbul')::int - case when extract(month from now() at time zone 'Europe/Istanbul')<9 then 1 else 0 end) as active_year,
     exists(select 1 from private.relationship_list_source_files s where s.workspace_id=p.workspace_id and s.list_code='rehber') as directory_enabled
   from permitted p
 ), query_keys as materialized (
   select t.*,
     case when t.mail is not null then array[extensions.hmac(convert_to(t.mail,'UTF8'),t.phone_key,'sha256')] end as eh,
     case when t.ph is not null then array[extensions.hmac(convert_to(t.ph,'UTF8'),t.phone_key,'sha256')] end as phh,
     case when cardinality(t.addr) between 1 and 14 then array(select extensions.hmac(convert_to(v,'UTF8'),t.phone_key,'sha256') from unnest(t.addr) v) end as ah
   from terms t
 ), address_pool as materialized (
  select e.id,e.detail_cipher,q.phone_key,q.addr,q.active_year from query_keys q
  join private.relationship_list_entries e on e.workspace_id=q.workspace_id
  where q.family_enabled and q.ah is not null and e.detail_cipher is not null
   and private.relationship_matches_study_scope(e.study_scope,p_grade,case when p_current then q.active_year end)
   and e.address_keys @> q.ah and (e.list_code<>'rehber' or q.directory_enabled)
  order by (e.source_school_year=q.active_year) desc nulls last,e.has_named_family desc,e.full_name,e.id
  limit 180
 ), address_matches as materialized (
  select e.id from address_pool e where private.relationship_address_in_study_scope(e.detail_cipher,e.phone_key,e.addr,p_grade,case when p_current then e.active_year end)
  limit 61
 )
 select 'external_list'::text,e.id,e.full_name,
  case e.list_code when 'icmal' then 'Genel İcmal' when 'maltepe' then 'Maltepe Akşam Lisesi' when 'rehber' then 'Telefon Rehberi' else 'Sertifika İcmali' end,
  (case when am.id is not null then 'address:' else '' end)||coalesce(e.link_role,case when e.list_code='rehber' then 'directory' when e.source_school_year=q.active_year and e.has_named_family then 'listed_current_family' when e.source_school_year=q.active_year then 'listed_current' when e.has_named_family then 'listed_family' else 'listed' end),
  null::date,right(q.ph,4),coalesce('verified_external:'||e.strong_group_key,'external_list:'||e.id::text)
 from query_keys q join private.relationship_list_entries e on e.workspace_id=q.workspace_id
 left join address_matches am on am.id=e.id
 where e.detail_cipher is not null
   and private.relationship_matches_study_scope(e.study_scope,p_grade,case when p_current then q.active_year end)
   and (e.list_code<>'rehber' or q.directory_enabled)
   and (e.link_role is null or q.family_enabled)
   and case
     when q.mail is not null then q.family_enabled and e.email_keys @> q.eh
     when q.address_only then am.id is not null
     when am.id is not null then true
     when q.ph is not null then e.phone_keys @> q.phh or (q.family_enabled and e.extra_phone_keys @> q.phh)
     when e.list_code='rehber' and e.full_name='İsimsiz rehber kaydı' then false
     when q.short is not null then q.short=any(regexp_split_to_array(e.name_key,'[^a-z0-9]+'))
     when char_length(p_nm) between 3 and 100 then strpos(e.name_key,p_nm)>0
     else false
   end
 order by (am.id is not null) desc,private.relationship_word_rank(e.name_key,coalesce(p_nm,q.short)),(e.list_code='rehber'),(e.source_school_year=q.active_year) desc nulls last,e.has_named_family desc,e.full_name,e.list_code,e.id
 limit (case when exists(select 1 from address_matches) then 61 else 31 end)
$function$
;
revoke all on function private.relationship_list_search_narrowed(uuid,text,text,text,integer,boolean) from public,anon,authenticated,service_role;
grant execute on function private.relationship_list_search_narrowed(uuid,text,text,text,integer,boolean) to authenticated;
CREATE OR REPLACE FUNCTION public.ortak_person_relationship_lookup_narrowed(p_workspace uuid,p_query text,p_grade integer,p_current boolean)
 RETURNS TABLE(source text, record_id uuid, full_name text, school text, record_status text, record_date date, phone_hint text, match_key text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 with active_year as materialized (
   select coalesce((select extract(year from y.start_date)::int from public.edu_year_settings z join public.edu_years y on y.id=z.active_year_id and y.workspace_id=z.workspace_id where z.workspace_id=p_workspace limit 1),
       extract(year from now() at time zone 'Europe/Istanbul')::int - case when extract(month from now() at time zone 'Europe/Istanbul')<9 then 1 else 0 end) as y
 ), q as (
 select case when btrim(p_query) ~ '^[+()0-9 .-]+$' then private.relationship_phone(p_query) end ph,
 case when btrim(p_query) !~ '^[+()0-9 .-]+$' and char_length(private.relationship_name(p_query))>=3 then private.relationship_name(p_query) end nm
 where (p_grade is null or p_grade between 1 and 12) and (p_grade is not null or p_current is true) and p_workspace is not null and auth.uid() is not null and char_length(btrim(p_query)) between 2 and 100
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
 select e.* from q cross join lateral private.relationship_list_search_narrowed(p_workspace,case when btrim(p_query) ~ '^[+()0-9 .-]+$' and (btrim(p_query) like '+%' or regexp_replace(p_query,'[^0-9]','','g') like '00%')
     and regexp_replace(p_query,'[^0-9]','','g') !~ '^(00)?90[2-58][0-9]{9}$'
   then '+'||regexp_replace(regexp_replace(p_query,'[^0-9]','','g'),'^00','') else q.ph end,q.nm,btrim(p_query),p_grade,coalesce(p_current,false)) e
 )
 select a.* from all_visible a
 where a.src='external_list' or (a.src in ('student','guardian') and exists(
   select 1 from public.edu_enrollments en
   join public.edu_years y on y.id=en.year_id and y.workspace_id=en.workspace_id
   left join public.edu_classes c on c.id=en.class_id and c.workspace_id=en.workspace_id
   cross join active_year k
   where en.workspace_id=p_workspace
    and ((a.src='student' and en.student_id=a.id) or (a.src='guardian' and exists(
      select 1 from public.edu_student_guardians g where g.workspace_id=en.workspace_id and g.student_id=en.student_id and g.guardian_id=a.id)))
    and (p_grade is null or private.relationship_grade_number(c.grade::text)=p_grade)
    and (not coalesce(p_current,false) or extract(year from y.start_date)::int=k.y)
 ))
 order by case when left(stat,8)='address:' then 0 else 1 end,private.relationship_word_rank(private.relationship_name(nm),private.relationship_name(p_query)),
 case
 when src in ('student','guardian') and stat='active' then 0
 when src='external_list' and regexp_replace(stat,'^address:','')='listed_current_family' then 1
 when src='external_list' and stat='listed_current' then 2
 when src='external_list' and stat='listed_family' then 3
 when src='external_list' and stat='directory' then 9
 when src='external_list' then 6
 else 4 end,
 dt desc nulls last,nm,src,id
 limit 61
$function$
;
revoke all on function public.ortak_person_relationship_lookup_narrowed(uuid,text,integer,boolean) from public,anon,authenticated,service_role;
grant execute on function public.ortak_person_relationship_lookup_narrowed(uuid,text,integer,boolean) to authenticated;
