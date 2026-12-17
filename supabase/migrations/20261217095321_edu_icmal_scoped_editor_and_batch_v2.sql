-- Sheet synchronization V2. V1 note flow remains untouched.
create or replace function private.edu_sheet_values_v2(p_ws uuid,p_id uuid)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object(
    'grade',coalesce(coalesce(k.grade,n.registry_details->>'source_grade'),''),
    'section',coalesce(coalesce(k.section,n.registry_details->>'source_section'),''),
    'identity_no',coalesce(s.identity_no::text,''),
    'student_number',coalesce(n.student_number::text,''),
    'full_name',coalesce(concat_ws(' ',s.first_name,s.last_name),''),
    'father_name',coalesce(n.registry_details->>'father_name',''),
    'mother_name',coalesce(n.registry_details->>'mother_name',''),
    'birth_date',coalesce(s.birth_date::text,''),
    'phone',coalesce(s.phone::text,''),
    'guardian_phone',coalesce(n.registry_details->>'guardian_phone',''),
    'email',coalesce(s.email::text,''),
    'occupation',coalesce(n.registry_details->>'occupation',''),
    'hometown',coalesce(s.hometown::text,''),
    'reference1',coalesce(n.registry_details->>'reference1',''),
    'reference2',coalesce(n.registry_details->>'reference2',''),
    'gender',coalesce(s.gender::text,''),
    'registration_date',coalesce(n.registration_date::text,''),
    'source_contract_amount',coalesce(n.registry_details->>'source_contract_amount',''),
    'registration_type',coalesce(n.registration_type::text,''),
    'credit',coalesce(n.credit::text,''),
    'transcript_status',coalesce(n.registry_details->>'transcript_status',''),
    'transcript_file',coalesce(n.registry_details->>'transcript_file',''),
    'diploma_status',coalesce(n.registry_details->>'diploma_status',''),
    'diploma_file',coalesce(n.registry_details->>'diploma_file',''),
    'transfer_status',coalesce(n.registry_details->>'transfer_status',''),
    'photo_status',coalesce(n.registry_details->>'photo_status',''),
    'photo_file',coalesce(n.registry_details->>'photo_file',''),
    'identity_status',coalesce(n.registry_details->>'identity_status',''),
    'identity_file',coalesce(n.registry_details->>'identity_file',''),
    'contract_status',coalesce(n.registry_details->>'contract_status',''),
    'contract_file',coalesce(n.registry_details->>'contract_file',''),
    'archive_location',coalesce(n.registry_details->>'archive_location',''),
    'e_okul',coalesce(n.registry_details->>'e_okul',''),
    'home_address',coalesce(s.home_address::text,''),
    'notes',coalesce(n.registry_details->>'notes',''),
    'mother_phone',coalesce(n.registry_details->>'mother_phone',''),
    'father_phone',coalesce(n.registry_details->>'father_phone',''),
    'mother_occupation',coalesce(n.registry_details->>'mother_occupation',''),
    'father_occupation',coalesce(n.registry_details->>'father_occupation',''),
    'source_stationery_amount',coalesce(n.registry_details->>'source_stationery_amount','')
  )
  from public.edu_enrollments n
  join public.edu_students s on s.id=n.student_id and s.workspace_id=n.workspace_id
  left join public.edu_classes k on k.id=n.class_id and k.workspace_id=n.workspace_id
    and k.organization_id=n.organization_id and k.year_id=n.year_id
  where n.workspace_id=p_ws and n.id=p_id
$$;

create or replace function private.edu_sheet_update_v2(p_ws uuid,p_org uuid,p_year uuid,p_id uuid,p_expected jsonb,p_patch jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare
 enrollment_row public.edu_enrollments%rowtype; student_row public.edu_students%rowtype;
 current_values jsonb; details jsonb; class_key uuid;
 field_name text; val text; first_part text; last_part text;
 grade_text text; section_text text;
begin
 if jsonb_typeof(p_expected) is distinct from 'object' or jsonb_typeof(p_patch) is distinct from 'object'
    or p_patch='{}'::jsonb or octet_length(p_patch::text)>50000 or octet_length(p_expected::text)>50000 then
   return jsonb_build_object('status','invalid');
 end if;
 for field_name,val in select key,value from jsonb_each_text(p_patch) loop
  if field_name not in ('grade','section','identity_no','student_number','full_name','father_name','mother_name','birth_date','phone','guardian_phone','email','occupation','hometown','reference1','reference2','gender','registration_date','source_contract_amount','registration_type','credit','transcript_status','transcript_file','diploma_status','diploma_file','transfer_status','photo_status','photo_file','identity_status','identity_file','contract_status','contract_file','archive_location','e_okul','home_address','notes','mother_phone','father_phone','mother_occupation','father_occupation','source_stationery_amount')
     or jsonb_typeof(p_patch->field_name) is distinct from 'string'
     or jsonb_typeof(p_expected->field_name) is distinct from 'string'
     or char_length(val)>(case when field_name='notes' then 4000 else 1000 end) then
   return jsonb_build_object('status','invalid');
  end if;
 end loop;
 select * into enrollment_row from public.edu_enrollments where id=p_id and workspace_id=p_ws
   and organization_id=p_org and year_id=p_year and status='active' for update;
 if not found then return jsonb_build_object('status','missing'); end if;
 select * into strict student_row from public.edu_students where id=enrollment_row.student_id and workspace_id=p_ws for update;
 current_values:=private.edu_sheet_values_v2(p_ws,p_id);
 if exists(select 1 from jsonb_object_keys(p_patch) f(key) where (current_values->f.key) is distinct from (p_expected->f.key))
   or ((p_patch ?| array['grade','section']) and
       ((p_expected->'grade') is distinct from (current_values->'grade') or
        (p_expected->'section') is distinct from (current_values->'section'))) then
   return jsonb_build_object('status','stale');
 end if;
 if p_patch ?| array['identity_no','birth_date','phone','email','hometown','gender','home_address','full_name'] and exists (
    select 1 from public.edu_enrollments other where other.workspace_id=p_ws and other.student_id=student_row.id
     and other.organization_id<>p_org and other.status in ('active','draft')
 ) then return jsonb_build_object('status','shared_profile'); end if;
 if (p_patch ? 'identity_no' and p_patch->>'identity_no' !~ '^(|[0-9]{11})$')
   or (p_patch ? 'email' and p_patch->>'email' !~ '^(|[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+)$')
   or (p_patch ? 'email' and length(p_patch->>'email')>254)
   or (p_patch ? 'student_number' and length(p_patch->>'student_number')>50)
   or (p_patch ? 'home_address' and length(p_patch->>'home_address')>500)
   or (p_patch ? 'phone' and length(p_patch->>'phone')>40)
   or (p_patch ? 'birth_date' and p_patch->>'birth_date' !~ '^(|[0-9]{4}-[0-9]{2}-[0-9]{2})$')
   or (p_patch ? 'registration_date' and p_patch->>'registration_date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
   then return jsonb_build_object('status','invalid'); end if;
 if p_patch ? 'full_name' then
   val:=regexp_replace(btrim(p_patch->>'full_name'),'[[:space:]]+',' ','g');
   first_part:=regexp_replace(val,' [^ ]+$','');
   last_part:=substring(val from ' ([^ ]+)$');
   if last_part is null or length(first_part)>100 or length(last_part)>100 then
     return jsonb_build_object('status','invalid_name');
   end if;
 end if;
 details:=coalesce(enrollment_row.registry_details,'{}'::jsonb);
 class_key:=enrollment_row.class_id;
 if p_patch ?| array['grade','section'] then
   grade_text:=btrim(coalesce(p_patch->>'grade',current_values->>'grade'));
   section_text:=btrim(coalesce(p_patch->>'section',current_values->>'section'));
   if grade_text='' and section_text='' then class_key:=null;
   else
     select id into class_key from public.edu_classes where workspace_id=p_ws and organization_id=p_org
       and year_id=p_year and grade=grade_text and section=section_text;
     if not found then return jsonb_build_object('status','unknown_class'); end if;
   end if;
   details:=(details-'source_grade'-'source_section');
 end if;
 select details||coalesce(jsonb_object_agg(key,value),'{}'::jsonb) into details
 from jsonb_each(p_patch) where key in ('father_name','mother_name','guardian_phone','occupation','reference1','reference2','source_contract_amount','transcript_status','transcript_file','diploma_status','diploma_file','transfer_status','photo_status','photo_file','identity_status','identity_file','contract_status','contract_file','archive_location','e_okul','notes','mother_phone','father_phone','mother_occupation','father_occupation','source_stationery_amount');
 if p_patch ?| array['identity_no','birth_date','phone','email','hometown','gender','home_address','full_name'] then
   update public.edu_students s set
    first_name=coalesce(first_part,s.first_name),last_name=coalesce(last_part,s.last_name),
    identity_no=case when p_patch ? 'identity_no' then nullif(btrim(p_patch->>'identity_no'),'') else s.identity_no end,
    birth_date=case when p_patch ? 'birth_date' then nullif(btrim(p_patch->>'birth_date'),'')::date else s.birth_date end,
    phone=case when p_patch ? 'phone' then nullif(btrim(p_patch->>'phone'),'') else s.phone end,
    email=case when p_patch ? 'email' then nullif(btrim(p_patch->>'email'),'') else s.email end,
    hometown=case when p_patch ? 'hometown' then nullif(btrim(p_patch->>'hometown'),'') else s.hometown end,
    gender=case when p_patch ? 'gender' then nullif(btrim(p_patch->>'gender'),'') else s.gender end,
    home_address=case when p_patch ? 'home_address' then nullif(btrim(p_patch->>'home_address'),'') else s.home_address end
   where s.id=enrollment_row.student_id and s.workspace_id=p_ws;
 end if;
 if p_patch ?| array['student_number','registration_date','registration_type','credit','father_name','mother_name','guardian_phone','occupation','reference1','reference2','source_contract_amount','transcript_status','transcript_file','diploma_status','diploma_file','transfer_status','photo_status','photo_file','identity_status','identity_file','contract_status','contract_file','archive_location','e_okul','notes','mother_phone','father_phone','mother_occupation','father_occupation','source_stationery_amount','grade','section'] then
   update public.edu_enrollments n set class_id=class_key,registry_details=details,
    student_number=case when p_patch ? 'student_number' then nullif(btrim(p_patch->>'student_number'),'') else n.student_number end,
    registration_date=case when p_patch ? 'registration_date' then nullif(btrim(p_patch->>'registration_date'),'')::date else n.registration_date end,
    registration_type=case when p_patch ? 'registration_type' then nullif(btrim(p_patch->>'registration_type'),'') else n.registration_type end,
    credit=case when p_patch ? 'credit' then nullif(btrim(p_patch->>'credit'),'') else n.credit end
   where n.id=p_id and n.workspace_id=p_ws;
 end if;
 return jsonb_build_object('status','updated','values',private.edu_sheet_values_v2(p_ws,p_id));
 exception
 when unique_violation then return jsonb_build_object('status','duplicate');
 when check_violation or not_null_violation or invalid_datetime_format or datetime_field_overflow or invalid_text_representation
 then return jsonb_build_object('status','invalid');
end $$;

create or replace function public.edu_sheet_snapshot_v2(p_hash text)
returns jsonb language sql stable set search_path='' as $$
 select coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'values',private.edu_sheet_values_v2(c.workspace_id,n.id)) order by n.id)
   from public.edu_enrollments n where n.workspace_id=c.workspace_id and n.organization_id=c.organization_id and n.year_id=c.year_id and n.status='active'),'[]'::jsonb)
 from private.edu_sheet_credentials c where c.active and c.id='72a9c5cb-4cab-4ac9-81b9-647e9bb4714c' and c.token_sha256=p_hash
$$;
create or replace function public.edu_sheet_write_v2(p_hash text,p_items jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare c private.edu_sheet_credentials%rowtype; entry jsonb; result jsonb:='[]';
begin
 select * into c from private.edu_sheet_credentials where active and id='72a9c5cb-4cab-4ac9-81b9-647e9bb4714c' and token_sha256=p_hash;
 if not found then return null; end if;
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)>30 or octet_length(p_items::text)>180000
    or exists(select 1 from jsonb_array_elements(p_items) j where coalesce(j->>'id','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
    or exists(select 1 from jsonb_array_elements(p_items) j group by j->>'id' having count(*)>1)
 then return jsonb_build_object('error','invalid'); end if;
 for entry in select value from jsonb_array_elements(p_items) order by value->>'id' loop
   result:=result||jsonb_build_array(jsonb_build_object('id',entry->>'id')||
     private.edu_sheet_update_v2(c.workspace_id,c.organization_id,c.year_id,(entry->>'id')::uuid,entry->'expected',entry->'patch'));
 end loop;
 return result;
end $$;

-- Deliberate auth boundary: the existing registrar RPC enforces assigned institution, role and account status.
create or replace function public.edu_sheet_editor_v2(p_workspace uuid,p_org uuid,p_enrollment uuid,p_expected jsonb default null,p_patch jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c private.edu_sheet_credentials%rowtype; rec jsonb;
begin
 if auth.uid() is null then raise exception 'Yetkisiz' using errcode='42501'; end if;
 select * into c from private.edu_sheet_credentials where active and id='72a9c5cb-4cab-4ac9-81b9-647e9bb4714c' and workspace_id=p_workspace and organization_id=p_org;
 if not found then return jsonb_build_object('status','not_available'); end if;
 rec:=public.edu_registrar_v1(p_workspace,'get',p_org,p_enrollment,'{}');
 if (rec#>>'{enrollment,year_id}') is distinct from c.year_id::text or (rec#>>'{enrollment,status}') is distinct from 'active' then
   return jsonb_build_object('status','not_available');
 end if;
 if p_patch is null then return jsonb_build_object('status','ready','values',private.edu_sheet_values_v2(p_workspace,p_enrollment)); end if;
 return private.edu_sheet_update_v2(c.workspace_id,c.organization_id,c.year_id,p_enrollment,p_expected,p_patch);
end $$;

revoke all on function private.edu_sheet_values_v2(uuid,uuid),private.edu_sheet_update_v2(uuid,uuid,uuid,uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function private.edu_sheet_values_v2(uuid,uuid),private.edu_sheet_update_v2(uuid,uuid,uuid,uuid,jsonb,jsonb) to service_role;
revoke all on function public.edu_sheet_snapshot_v2(text),public.edu_sheet_write_v2(text,jsonb) from public,anon,authenticated;
grant execute on function public.edu_sheet_snapshot_v2(text),public.edu_sheet_write_v2(text,jsonb) to service_role;
revoke all on function public.edu_sheet_editor_v2(uuid,uuid,uuid,jsonb,jsonb) from public,anon;
grant execute on function public.edu_sheet_editor_v2(uuid,uuid,uuid,jsonb,jsonb) to authenticated;
