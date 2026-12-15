
create table private.relationship_list_source_files(
 workspace_id uuid not null references private.relationship_list_access(workspace_id) on delete cascade,
 list_code text not null check (list_code in ('icmal','maltepe','sertifika')),
 file_id text not null check (file_id ~ '^[A-Za-z0-9_-]{20,100}$'),
 primary key(workspace_id,list_code)
);
alter table private.relationship_list_source_files enable row level security;
revoke all on private.relationship_list_source_files from public,anon,authenticated,service_role;
create or replace function private.relationship_list_card(p_workspace uuid,p_record uuid)
returns jsonb language sql stable security definer set search_path=''
as $fn$
 select jsonb_strip_nulls(jsonb_build_object('list_code',e.list_code,'file_id',s.file_id,'details',
   case when e.detail_cipher is not null then extensions.pgp_sym_decrypt(
     e.detail_cipher,encode(extensions.hmac(convert_to('relationship-card:v1','UTF8'),a.phone_key,'sha256'),'hex'))::jsonb end))
 from private.relationship_list_entries e join private.relationship_list_access a using (workspace_id) left join private.relationship_list_source_files s on s.workspace_id=e.workspace_id and s.list_code=e.list_code
 where e.workspace_id=p_workspace and e.id=p_record and a.approved_user_id=(select auth.uid())
   and exists(select 1 from public.workspace_members m where m.workspace_id=a.workspace_id and m.user_id=a.approved_user_id
       and m.role::text='owner' and m.is_active and m.archived_at is null)
   and private.has_module_permission(p_workspace,'appointments','view')
$fn$;
