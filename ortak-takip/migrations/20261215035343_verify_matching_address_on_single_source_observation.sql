
create function private.relationship_has_saved_address(p_cipher bytea,p_key bytea,p_tokens text[]) returns boolean
language sql stable set search_path=''
as $fn$
 select exists (
 select 1 from jsonb_array_elements((extensions.pgp_sym_decrypt(p_cipher,encode(extensions.hmac(convert_to('relationship-card:v1','UTF8'),p_key,'sha256'),'hex'))::jsonb)->'observations') x
 cross join lateral (
   select x->>'address' as v union all select x->>'guardian_address'
   union all select v from jsonb_array_elements_text(coalesce(x->'addresses','[]'::jsonb)) v
 ) addr
 where nullif(addr.v,'') is not null
   and private.relationship_address_tokens(addr.v) @> p_tokens
 )
$fn$;
revoke all on function private.relationship_has_saved_address(bytea,bytea,text[]) from public,anon,authenticated,service_role;
create or replace function private.relationship_list_search(p_workspace uuid,p_ph text,p_nm text,p_raw text)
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
   or (a.family_enabled and cardinality(cq.addr) between 1 and 14 and e.address_keys @> array(select extensions.hmac(convert_to(t,'UTF8'),a.phone_key,'sha256') from unnest(cq.addr) t)
       and case when e.address_keys @> array(select extensions.hmac(convert_to(t,'UTF8'),a.phone_key,'sha256') from unnest(cq.addr) t)
          then private.relationship_has_saved_address(e.detail_cipher,a.phone_key,cq.addr) else false end)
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
