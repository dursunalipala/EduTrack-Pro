create or replace function public.edu_sheet_list_import_v3(p_workspace uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c private.edu_sheet_credentials%rowtype; p jsonb;
begin
 if auth.uid() is distinct from 'b947b258-c535-4cb1-94ea-7e8d73fade9d'::uuid then raise exception 'Yetkisiz' using errcode='42501'; end if;
 select * into c from private.edu_sheet_credentials where active and id='72a9c5cb-4cab-4ac9-81b9-647e9bb4714c' and workspace_id=p_workspace;
 if not found then return '[]'::jsonb; end if;
 p:=public.edu_registrar_v1(p_workspace,'setup',null,null,'{}');
 if not exists(select 1 from jsonb_array_elements(coalesce(p->'organizations','[]'::jsonb)) j where j->>'id'=c.organization_id::text) then return '[]'::jsonb; end if;
 return coalesce((select jsonb_agg(q.item order by q.created_at desc) from (
  select d.created_at,jsonb_build_object('id',d.id,'student_number',n.student_number,'fields',(select count(*) from jsonb_object_keys(d.patch)),'expires_at',d.expires_at) item
  from private.edu_sheet_import_drafts_v3 d join public.edu_enrollments n on n.id=d.enrollment_id and n.workspace_id=c.workspace_id and n.organization_id=c.organization_id and n.year_id=c.year_id and n.status='active'
  where d.workspace_id=c.workspace_id and d.organization_id=c.organization_id and d.year_id=c.year_id and d.expires_at>now() and d.consumed_at is null and d.patch<>'{}'::jsonb
  order by d.created_at desc limit 60
 ) q),'[]'::jsonb);
end $$;

create or replace function public.edu_sheet_stage_scheduled_v3(p_hash text,p_items jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c private.edu_sheet_credentials%rowtype; item jsonb; r jsonb; counts jsonb:='{}'; s text; token uuid;
begin
 select * into c from private.edu_sheet_credentials where active and id='72a9c5cb-4cab-4ac9-81b9-647e9bb4714c' and token_sha256=p_hash;
 if not found then return null; end if;
 if jsonb_typeof(p_items) is distinct from 'array' or octet_length(p_items::text)>160000 then return jsonb_build_object('invalid',1);end if;
 if jsonb_array_length(p_items)>15 or exists(select 1 from jsonb_array_elements(p_items) j where coalesce(j->>'id','') !~ '^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$')
 or exists(select 1 from jsonb_array_elements(p_items) j group by j->>'id' having count(*)>1) then return jsonb_build_object('invalid',1);end if;
 for item in select value from jsonb_array_elements(p_items) order by value->>'id' loop
  r:=public.edu_sheet_stage_import_v3(p_hash,(item->>'id')::uuid,item->'expected',item->'patch');
  s:=coalesce(r->>'status','invalid');counts:=counts||jsonb_build_object(s,coalesce((counts->>s)::int,0)+1);
  if s='ready' then
   token:=(r->>'draft')::uuid;
   update private.edu_sheet_import_drafts_v3 d set expires_at=greatest(d.expires_at,least(d.created_at+interval '2 hours',now()+interval '75 minutes'))
    where d.id=token and d.workspace_id=c.workspace_id and d.organization_id=c.organization_id and d.year_id=c.year_id and d.consumed_at is null;
  end if;
 end loop;
 return counts;
end $$;
revoke all on function public.edu_sheet_list_import_v3(uuid) from public,anon;
grant execute on function public.edu_sheet_list_import_v3(uuid) to authenticated;
revoke all on function public.edu_sheet_stage_scheduled_v3(text,jsonb) from public,anon,authenticated;
grant execute on function public.edu_sheet_stage_scheduled_v3(text,jsonb) to service_role;
