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
  select e.id,e.detail_cipher,q.phone_key,q.addr from query_keys q
  join private.relationship_list_entries e on e.workspace_id=q.workspace_id
  where q.family_enabled and q.ah is not null and e.detail_cipher is not null
   and e.address_keys @> q.ah and (e.list_code<>'rehber' or q.directory_enabled)
  order by (e.source_school_year=q.active_year) desc nulls last,e.has_named_family desc,e.full_name,e.id
  limit 180
 ), address_matches as materialized (
  select e.id from address_pool e where private.relationship_has_saved_address(e.detail_cipher,e.phone_key,e.addr)
  limit 61
 )
 select 'external_list'::text,e.id,e.full_name,
  case e.list_code when 'icmal' then 'Genel İcmal' when 'maltepe' then 'Maltepe Akşam Lisesi' when 'rehber' then 'Telefon Rehberi' else 'Sertifika İcmali' end,
  (case when am.id is not null then 'address:' else '' end)||coalesce(e.link_role,case when e.list_code='rehber' then 'directory' when e.source_school_year=q.active_year and e.has_named_family then 'listed_current_family' when e.source_school_year=q.active_year then 'listed_current' when e.has_named_family then 'listed_family' else 'listed' end),
  null::date,right(q.ph,4),coalesce('verified_external:'||e.strong_group_key,'external_list:'||e.id::text)
 from query_keys q join private.relationship_list_entries e on e.workspace_id=q.workspace_id
 left join address_matches am on am.id=e.id
 where e.detail_cipher is not null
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
