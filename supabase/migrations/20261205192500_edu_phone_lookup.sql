begin;
create function public.edu_phone_lookup_v1(p_workspace uuid,p_type text,p_national text)
returns table(profile_id uuid)
language sql stable security invoker set search_path = '' as $$
 select t.id
 from (
  select s.id,s.phone from public.edu_students s where p_type='students' and s.workspace_id=p_workspace
  union all
  select g.id,g.phone from public.edu_guardians g where p_type='guardians' and g.workspace_id=p_workspace
 ) t
 cross join lateral (select regexp_replace(coalesce(t.phone,''),'[^0-9]','','g') as digits) n
 where p_national ~ '^[1-9][0-9]{9}$'
  and n.digits ~ '^(?:(?:0090|90)0?|0)?[1-9][0-9]{9}$'
  and right(n.digits,10)=p_national
 order by t.id limit 100
$$;
revoke all on function public.edu_phone_lookup_v1(uuid,text,text) from public,anon,authenticated;
grant execute on function public.edu_phone_lookup_v1(uuid,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
