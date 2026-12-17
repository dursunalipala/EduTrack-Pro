create table if not exists private.edu_sheet_import_drafts_v3 (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null, organization_id uuid not null, year_id uuid not null,
 enrollment_id uuid not null, expected jsonb not null, patch jsonb not null,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default (now()+interval '20 minutes'),
 consumed_at timestamptz
);
alter table private.edu_sheet_import_drafts_v3 enable row level security;
revoke all on private.edu_sheet_import_drafts_v3 from public,anon,authenticated;
create index if not exists edu_sheet_import_drafts_v3_window on private.edu_sheet_import_drafts_v3 (workspace_id,created_at desc);

create or replace function public.edu_sheet_stage_import_v3(p_hash text,p_id uuid,p_expected jsonb,p_patch jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c private.edu_sheet_credentials%rowtype; nowvals jsonb; expect jsonb; proposed jsonb; draft uuid; keyname text;
begin
 select * into c from private.edu_sheet_credentials where active and id='72a9c5cb-4cab-4ac9-81b9-647e9bb4714c' and token_sha256=p_hash;
 if not found then return null; end if;
 if p_id is null or jsonb_typeof(p_expected) is distinct from 'object' or jsonb_typeof(p_patch) is distinct from 'object'
 or octet_length(p_expected::text)>50000 or octet_length(p_patch::text)>20000 or p_patch='{}'::jsonb then
 return jsonb_build_object('status','invalid'); end if;
 if not exists(select 1 from public.edu_enrollments n where n.workspace_id=c.workspace_id and n.organization_id=c.organization_id and n.year_id=c.year_id and n.id=p_id and n.status='active') then
 return jsonb_build_object('status','not_available'); end if;
 nowvals:=private.edu_sheet_values_v2(c.workspace_id,p_id);
 if nowvals is null then return jsonb_build_object('status','not_available'); end if;
 expect:='{}'::jsonb; proposed:='{}'::jsonb;
 for keyname in select jsonb_object_keys(p_patch) loop
  if not (nowvals ? keyname) or jsonb_typeof(p_expected->keyname) is distinct from 'string' or jsonb_typeof(p_patch->keyname) is distinct from 'string'
    or char_length(p_patch->>keyname)>(case when keyname='notes' then 4000 else 1000 end) then
   return jsonb_build_object('status','invalid'); end if;
  if (nowvals->keyname) is distinct from (p_expected->keyname) then return jsonb_build_object('status','stale'); end if;
  if (nowvals->keyname) is distinct from (p_patch->keyname) then
    expect:=expect||jsonb_build_object(keyname,nowvals->keyname);
    proposed:=proposed||jsonb_build_object(keyname,p_patch->keyname);
  end if;
 end loop;
 if proposed='{}'::jsonb then return jsonb_build_object('status','unchanged'); end if;
 if proposed ?| array['grade','section'] then
  if (nowvals->'grade') is distinct from (p_expected->'grade') or (nowvals->'section') is distinct from (p_expected->'section') then return jsonb_build_object('status','stale'); end if;
  expect:=expect||jsonb_build_object('grade',nowvals->'grade','section',nowvals->'section');
 end if;
 perform pg_advisory_xact_lock(hashtextextended(c.workspace_id::text||'edu-sheet-reviewed-import-v3',0));
 update private.edu_sheet_import_drafts_v3 set expected='{}',patch='{}',consumed_at=now()
 where workspace_id=c.workspace_id and expires_at<=now() and consumed_at is null;
 select id into draft from private.edu_sheet_import_drafts_v3 where workspace_id=c.workspace_id and organization_id=c.organization_id and year_id=c.year_id
 and enrollment_id=p_id and expected=expect and patch=proposed and expires_at>now() and consumed_at is null order by created_at desc limit 1;
 if found then return jsonb_build_object('status','ready','draft',draft); end if;
 if (select count(*) from private.edu_sheet_import_drafts_v3 where workspace_id=c.workspace_id and created_at>now()-interval '20 minutes')>=40 then
  return jsonb_build_object('status','busy'); end if;
 insert into private.edu_sheet_import_drafts_v3(workspace_id,organization_id,year_id,enrollment_id,expected,patch)
 values(c.workspace_id,c.organization_id,c.year_id,p_id,expect,proposed) returning id into draft;
 return jsonb_build_object('status','ready','draft',draft);
end $$;

create or replace function public.edu_sheet_resolve_import_v3(p_workspace uuid,p_draft uuid,p_action text default 'peek')
returns jsonb language plpgsql security definer set search_path='' as $$
declare d private.edu_sheet_import_drafts_v3%rowtype; auth_rec jsonb; result jsonb; nowvals jsonb; allowlist_ok boolean;
begin
 if auth.uid() is distinct from 'b947b258-c535-4cb1-94ea-7e8d73fade9d'::uuid then raise exception 'Yetkisiz' using errcode='42501'; end if;
 if p_action is null or p_action not in ('peek','apply') then return jsonb_build_object('status','invalid'); end if;
 select * into d from private.edu_sheet_import_drafts_v3 where id=p_draft and workspace_id=p_workspace for update;
 if not found or d.consumed_at is not null or d.expires_at<=now() then return jsonb_build_object('status','not_available'); end if;
 select exists(select 1 from private.edu_sheet_credentials c where c.active and c.id='72a9c5cb-4cab-4ac9-81b9-647e9bb4714c'
 and c.workspace_id=d.workspace_id and c.organization_id=d.organization_id and c.year_id=d.year_id) into allowlist_ok;
 if not allowlist_ok then return jsonb_build_object('status','not_available'); end if;
 auth_rec:=public.edu_registrar_v1(d.workspace_id,'get',d.organization_id,d.enrollment_id,'{}');
 if (auth_rec#>>'{enrollment,year_id}') is distinct from d.year_id::text or (auth_rec#>>'{enrollment,status}') is distinct from 'active' then
  return jsonb_build_object('status','not_available'); end if;
 nowvals:=private.edu_sheet_values_v2(d.workspace_id,d.enrollment_id);
 if exists(select 1 from jsonb_each(d.expected) f where (nowvals->f.key) is distinct from f.value) then return jsonb_build_object('status','stale'); end if;
 if p_action='peek' then
  return jsonb_build_object('status','ready','expected',d.expected,'patch',d.patch,'student',nowvals->>'full_name','student_number',nowvals->>'student_number');
 end if;
 result:=private.edu_sheet_update_v2(d.workspace_id,d.organization_id,d.year_id,d.enrollment_id,d.expected,d.patch);
 if result->>'status'='updated' then
   update private.edu_sheet_import_drafts_v3 set expected='{}',patch='{}',consumed_at=now() where id=d.id;
 end if;
 return jsonb_build_object('status',coalesce(result->>'status','invalid'));
end $$;
revoke all on function public.edu_sheet_stage_import_v3(text,uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.edu_sheet_stage_import_v3(text,uuid,jsonb,jsonb) to service_role;
revoke all on function public.edu_sheet_resolve_import_v3(uuid,uuid,text) from public,anon;
grant execute on function public.edu_sheet_resolve_import_v3(uuid,uuid,text) to authenticated;
