alter table private.relationship_list_entries drop constraint relationship_list_entries_list_code_check;
alter table private.relationship_list_entries add constraint relationship_list_entries_list_code_check check (list_code in ('icmal','maltepe','sertifika'));
create or replace function private.relationship_list_search(p_workspace uuid,p_ph text,p_nm text)
returns table(source text,record_id uuid,full_name text,school text,record_status text,record_date date,phone_hint text,match_key text)
language sql stable security definer set search_path=''
as $fn$
  select 'external_list'::text, e.id, e.full_name,
    case when e.list_code='icmal' then 'Genel İcmal · 2026–27' when e.list_code='maltepe' then 'Maltepe Akşam Lisesi · 2025–26' else 'Sertifika İcmali' end,
    case when e.list_code='icmal' then 'listed' else 'historical' end,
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
