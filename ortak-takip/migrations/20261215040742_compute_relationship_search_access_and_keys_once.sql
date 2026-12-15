
create or replace function private.relationship_list_search(p_workspace uuid,p_ph text,p_nm text,p_raw text)
returns table(source text,record_id uuid,full_name text,school text,record_status text,record_date date,phone_hint text,match_key text)
language sql stable security definer set search_path=''
as $fn$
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
  coalesce(e.link_role,case when e.list_code='rehber' then 'directory' when e.has_named_family then 'listed_family' else 'listed' end),
  null::date,right(q.ph,4),'external_list:'||e.id::text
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
 order by case when e.name_key=coalesce(p_nm,q.short) then 0 else 1 end,(e.list_code='rehber'),e.full_name,e.list_code,e.id
 limit 31
$fn$;
