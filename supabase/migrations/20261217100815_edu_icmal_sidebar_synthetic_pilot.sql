-- Synthetic-only integration target. Never joins or writes real student records.
create table if not exists private.edu_icmal_panel_pilot (
 id text primary key check (id in ('panel-demo','panel-test')),
 fields jsonb not null default '{}' check (jsonb_typeof(fields)='object'),
 version bigint not null default 0
);
alter table private.edu_icmal_panel_pilot enable row level security;
revoke all on private.edu_icmal_panel_pilot from public,anon,authenticated,service_role;
grant select,update on private.edu_icmal_panel_pilot to service_role;
insert into private.edu_icmal_panel_pilot(id,fields) values
  ('panel-demo','{"full_name":"DEMO ÖĞRENCİ","notes":"Yalnızca deneme verisi"}'),
  ('panel-test','{"full_name":"OTOMATİK TEST","notes":""}') on conflict do nothing;
create or replace function public.edu_icmal_panel_pilot_v1(p_hash text,p_id text,p_version bigint default null,p_patch jsonb default null)
returns jsonb language plpgsql set search_path='' as $$
declare rec private.edu_icmal_panel_pilot%rowtype;
 allowed text[]:=array['grade','section','identity_no','student_number','full_name','father_name','mother_name','birth_date','phone','guardian_phone','email','occupation','hometown','reference1','reference2','gender','registration_date','source_contract_amount','registration_type','credit','transcript_status','transcript_file','diploma_status','diploma_file','transfer_status','photo_status','photo_file','identity_status','identity_file','contract_status','contract_file','archive_location','e_okul','home_address','notes','mother_phone','father_phone','mother_occupation','father_occupation','source_stationery_amount'];
begin
 if not exists(select 1 from private.edu_sheet_credentials c where c.active and c.id='72a9c5cb-4cab-4ac9-81b9-647e9bb4714c' and c.token_sha256=p_hash)
 then return null; end if;
 if p_id is null or p_id not in ('panel-demo','panel-test') then return jsonb_build_object('status','missing'); end if;
 if p_patch is null then
  select * into strict rec from private.edu_icmal_panel_pilot where id=p_id;
 else
  if p_version is null or jsonb_typeof(p_patch)<>'object' or p_patch='{}' or octet_length(p_patch::text)>24000 then return jsonb_build_object('status','invalid'); end if;
  if exists(select 1 from jsonb_each(p_patch) j where not j.key=any(allowed) or jsonb_typeof(j.value)<>'string' or char_length(j.value#>>'{}')>2000)
  then return jsonb_build_object('status','invalid'); end if;
  update private.edu_icmal_panel_pilot set fields=fields||p_patch,version=version+1 where id=p_id and version=p_version returning * into rec;
  if not found then return jsonb_build_object('status','stale'); end if;
 end if;
 return jsonb_build_object('status','ok','version',rec.version,'fields',rec.fields);
end $$;
revoke all on function public.edu_icmal_panel_pilot_v1(text,text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.edu_icmal_panel_pilot_v1(text,text,bigint,jsonb) to service_role;
