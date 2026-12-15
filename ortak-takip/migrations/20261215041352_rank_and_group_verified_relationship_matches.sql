
alter table private.relationship_list_entries add column source_school_year integer;
alter table private.relationship_list_entries add column strong_group_key text;

-- Whole words and full names outrank incidental substrings such as a longer surname.
create function private.relationship_word_rank(p_name text,p_q text) returns integer
language sql immutable parallel safe set search_path=''
as $fn$
 select case when nullif(p_q,'') is null then 2
  when p_name=p_q then 0
  when strpos(' '||trim(regexp_replace(p_name,'[^a-z0-9]+',' ','g'))||' ',
              ' '||trim(regexp_replace(p_q,'[^a-z0-9]+',' ','g'))||' ')>0 then 1
  else 2 end
$fn$;
revoke all on function private.relationship_word_rank(text,text) from public,anon,authenticated,service_role;
grant execute on function private.relationship_word_rank(text,text) to authenticated;

-- Private materialized badges/keys: recompute explicitly after importing a snapshot.
-- A guardian/payer, directory name, unlabeled/extra-only phone, or shared number cannot group records.
create function private.relationship_rebuild_ranking_metadata(p_workspace uuid) returns bigint
language sql volatile set search_path=''
as $fn$
 with key_config as materialized (
  select a.workspace_id,a.phone_key,encode(extensions.hmac(convert_to('relationship-card:v1','UTF8'),a.phone_key,'sha256'),'hex') as detail_key
  from private.relationship_list_access a where a.workspace_id=p_workspace
 ), phone_owners as materialized (
  select ph,count(distinct private.relationship_distinct_name(e.full_name)) as names
  from private.relationship_list_entries e cross join lateral unnest(e.phone_keys) ph
  where e.workspace_id=p_workspace group by ph
 ), file_rows as materialized (
  select e.id,e.full_name,e.phone_keys,e.link_role,k.phone_key,
         extensions.pgp_sym_decrypt(e.detail_cipher,k.detail_key)::jsonb as d
  from private.relationship_list_entries e join key_config k using(workspace_id)
  where e.list_code in ('icmal','maltepe') and e.detail_cipher is not null
 ), badges as materialized (
  select e.id,
   case when e.link_role is null then (
    select max((substring(x->>'tab' from '^(20[0-9]{2})[[:space:]/-]+(20)?[0-9]{2}'))::int)
    from jsonb_array_elements(e.d->'observations') x
   ) end as school_year,
   case when e.link_role is null and cardinality(e.phone_keys)=1 and o.names=1
       and array_length(regexp_split_to_array(private.relationship_distinct_name(e.full_name),'[[:space:]]+'),1)>=2
       and jsonb_array_length(coalesce(e.d#>'{phones,phone}','[]'::jsonb))=1
       and jsonb_array_length(coalesce(e.d#>'{phones,guardian}','[]'::jsonb))=0
       and extensions.hmac(convert_to(private.relationship_phone(e.d#>>'{phones,phone,0}'),'UTF8'),e.phone_key,'sha256')=e.phone_keys[1]
    then encode(extensions.hmac(convert_to(private.relationship_distinct_name(e.full_name),'UTF8'),e.phone_keys[1],'sha256'),'hex') end as group_key
  from file_rows e left join phone_owners o on o.ph=e.phone_keys[1]
 ), changed as (
  update private.relationship_list_entries e set source_school_year=b.school_year,strong_group_key=b.group_key
  from badges b where e.workspace_id=p_workspace and e.id=b.id
   and (e.source_school_year is distinct from b.school_year or e.strong_group_key is distinct from b.group_key)
  returning 1
 ) select count(*) from changed
$fn$;
revoke all on function private.relationship_rebuild_ranking_metadata(uuid) from public,anon,authenticated,service_role;
select private.relationship_rebuild_ranking_metadata(a.workspace_id) from private.relationship_list_access a;
CREATE OR REPLACE FUNCTION private.relationship_list_search(p_workspace uuid, p_ph text, p_nm text, p_raw text)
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
     case when p_raw ~* '^adres[[:space:]]*:' or private.relationship_name(p_raw) ~ '(^| )(mahallesi|mah|mahalle|sokak|sokagi|sk|cadde|caddesi|cd|bulvari)( |[.,:]|$)'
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
 )
 select 'external_list'::text,e.id,e.full_name,
  case e.list_code when 'icmal' then 'Genel İcmal' when 'maltepe' then 'Maltepe Akşam Lisesi' when 'rehber' then 'Telefon Rehberi' else 'Sertifika İcmali' end,
  coalesce(e.link_role,case when e.list_code='rehber' then 'directory' when e.source_school_year=q.active_year and e.has_named_family then 'listed_current_family' when e.source_school_year=q.active_year then 'listed_current' when e.has_named_family then 'listed_family' else 'listed' end),
  null::date,right(q.ph,4),coalesce('verified_external:'||e.strong_group_key,'external_list:'||e.id::text)
 from query_keys q join private.relationship_list_entries e on e.workspace_id=q.workspace_id
 where e.detail_cipher is not null
   and (e.list_code<>'rehber' or q.directory_enabled)
   and (e.link_role is null or q.family_enabled)
   and case
     when q.mail is not null then q.family_enabled and e.email_keys @> q.eh
     when q.addr is not null then case when q.family_enabled and q.ah is not null and e.address_keys @> q.ah
       then private.relationship_has_saved_address(e.detail_cipher,q.phone_key,q.addr) else false end
     when q.ph is not null then e.phone_keys @> q.phh or (q.family_enabled and e.extra_phone_keys @> q.phh)
     when e.list_code='rehber' and e.full_name='İsimsiz rehber kaydı' then false
     when q.short is not null then q.short=any(regexp_split_to_array(e.name_key,'[^a-z0-9]+'))
     when char_length(p_nm) between 3 and 100 then strpos(e.name_key,p_nm)>0
     else false
   end
 order by private.relationship_word_rank(e.name_key,coalesce(p_nm,q.short)),(e.list_code='rehber'),(e.source_school_year=q.active_year) desc nulls last,e.has_named_family desc,e.full_name,e.list_code,e.id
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
 where p_workspace is not null and auth.uid() is not null and char_length(btrim(p_query)) between 2 and 100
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
   then '+'||regexp_replace(regexp_replace(p_query,'[^0-9]','','g'),'^00','') else q.ph end,q.nm,btrim(p_query)) e
 )
 select * from all_visible
 order by private.relationship_word_rank(private.relationship_name(nm),private.relationship_name(p_query)),
 case
 when src in ('student','guardian') and stat='active' then 0
 when src='external_list' and stat='listed_current_family' then 1
 when src='external_list' and stat='listed_current' then 2
 when src='external_list' and stat='listed_family' then 3
 when src='external_list' and stat='directory' then 9
 when src='external_list' then 6
 else 4 end,
 dt desc nulls last,nm,src,id
 limit 61
$function$
;
