
alter table private.relationship_list_access add column family_enabled boolean not null default false;
alter table private.relationship_list_entries add column link_role text check(link_role in ('father','mother','guardian','payer'));
alter table private.relationship_list_entries add column email_keys bytea[] not null default array[]::bytea[];
alter table private.relationship_list_entries add column address_keys bytea[] not null default array[]::bytea[];
alter table private.relationship_list_entries add column extra_phone_keys bytea[] not null default array[]::bytea[];
create index relationship_list_email_idx on private.relationship_list_entries using gin(email_keys);
create index relationship_list_address_idx on private.relationship_list_entries using gin(address_keys);
create index relationship_list_extra_phone_idx on private.relationship_list_entries using gin(extra_phone_keys);
create function private.relationship_address_tokens(p_text text) returns text[] language sql immutable parallel safe set search_path=''
as $fn$
 select coalesce(array_agg(t order by t),array[]::text[]) from (
 select distinct t from regexp_split_to_table(private.relationship_name(p_text),'[^a-z0-9]+') t
 where length(t) between 2 and 60 and t not in ('adres','mahallesi','mah','mh','mahalle','sokak','sokagi','sk','cadde','caddesi','cd','bulvari','no','kat','daire','blok','ve','turkiye')) z
$fn$;
revoke all on function private.relationship_address_tokens(text) from public,anon,authenticated,service_role;

create function private.relationship_list_search(p_workspace uuid,p_ph text,p_nm text,p_raw text)
returns table(source text,record_id uuid,full_name text,school text,record_status text,record_date date,phone_hint text,match_key text)
language sql stable security definer set search_path=''
as $fn$
 with contact_query as (
  select case when btrim(p_raw) ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then lower(btrim(p_raw)) end as mail,
   case when p_raw ~* '^adres[[:space:]]*:' or private.relationship_name(p_raw) ~ '(^| )(mahallesi|mah|mahalle|sokak|sokagi|sk|cadde|caddesi|cd|bulvari)( |[.,:]|$)'
    then private.relationship_address_tokens(regexp_replace(p_raw,'^adres[[:space:]]*:[[:space:]]*','','i')) end as addr,
   case when private.relationship_name(p_raw) ~ '^[a-z]{2}$' then private.relationship_name(p_raw) end as short
 )
 select 'external_list'::text,e.id,e.full_name,
  case e.list_code when 'icmal' then 'Genel İcmal' when 'maltepe' then 'Maltepe Akşam Lisesi' when 'rehber' then 'Telefon Rehberi' else 'Sertifika İcmali' end,
  coalesce(e.link_role,case when e.list_code='rehber' then 'directory' else 'listed' end),
  null::date,case when p_ph ~ '^([2-58][0-9]{9}|[+][1-9][0-9]{7,14})$' then right(p_ph,4) end,
  'external_list:'||e.id::text
 from private.relationship_list_access a join private.relationship_list_entries e on e.workspace_id=a.workspace_id
 cross join contact_query cq
 where e.detail_cipher is not null and a.workspace_id=p_workspace and a.approved_user_id=(select auth.uid())
  and exists(select 1 from public.workspace_members m where m.workspace_id=a.workspace_id and m.user_id=a.approved_user_id and m.role::text='owner' and m.is_active and m.archived_at is null)
  and (e.list_code<>'rehber' or exists(select 1 from private.relationship_list_source_files s where s.workspace_id=e.workspace_id and s.list_code=e.list_code))
  and (e.link_role is null or a.family_enabled)
  and private.has_module_permission(p_workspace,'appointments','view')
  and (
   (a.family_enabled and cq.mail is not null and e.email_keys @> array[extensions.hmac(convert_to(cq.mail,'UTF8'),a.phone_key,'sha256')])
   or (a.family_enabled and cardinality(cq.addr) between 1 and 14 and e.address_keys @> array(select extensions.hmac(convert_to(t,'UTF8'),a.phone_key,'sha256') from unnest(cq.addr) t))
   or (p_ph ~ '^([2-58][0-9]{9}|[+][1-9][0-9]{7,14})$' and
      (e.phone_keys @> array[extensions.hmac(convert_to(p_ph,'UTF8'),a.phone_key,'sha256')] or
       (a.family_enabled and e.extra_phone_keys @> array[extensions.hmac(convert_to(p_ph,'UTF8'),a.phone_key,'sha256')])))
   or ((e.list_code<>'rehber' or e.full_name<>'İsimsiz rehber kaydı') and
      ((char_length(p_nm) between 3 and 100 and strpos(e.name_key,p_nm)>0)
        or (cq.short is not null and cq.short=any(regexp_split_to_array(e.name_key,'[^a-z0-9]+')))))
  )
 order by case when e.name_key=coalesce(p_nm,cq.short) then 0 else 1 end,(e.list_code='rehber'),e.full_name,e.list_code,e.id
 limit 31
$fn$;
revoke all on function private.relationship_list_search(uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function private.relationship_list_search(uuid,text,text,text) to authenticated;
revoke execute on function private.relationship_list_search(uuid,text,text) from authenticated;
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
 order by dt desc nulls last,nm,src,id
 limit 61
$function$
;
