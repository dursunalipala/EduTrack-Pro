begin;
create table if not exists public.elit_door_command_audit (
 request_id uuid primary key, actor uuid not null,
 action text not null check (action in ('open','close')),
 created_at timestamptz not null default clock_timestamp(),
 outcome text check (outcome in ('not_sent','unknown','accepted','rejected')),
 finished_at timestamptz
);
alter table public.elit_door_command_audit enable row level security;
revoke all on table public.elit_door_command_audit from public, anon, authenticated;
grant select, insert, update on table public.elit_door_command_audit to service_role;
create index if not exists elit_door_command_audit_recent on public.elit_door_command_audit(created_at desc);
create or replace function public.elit_door_reserve_v1(p_actor uuid,p_request uuid,p_action text)
 returns boolean language plpgsql security invoker set search_path = '' as $$
begin
 if p_actor is null or p_request is null or p_action not in ('open','close') then return false; end if;
 perform pg_catalog.pg_advisory_xact_lock(172849522, 1);
 if exists(select 1 from public.elit_door_command_audit where created_at>pg_catalog.clock_timestamp()-interval '12 seconds') then return false; end if;
 insert into public.elit_door_command_audit(request_id,actor,action) values(p_request,p_actor,p_action) on conflict do nothing;
 return found;
end; $$;
create or replace function public.elit_door_finish_v1(p_actor uuid,p_request uuid,p_outcome text)
 returns boolean language plpgsql security invoker set search_path = '' as $$
begin
 update public.elit_door_command_audit set outcome=p_outcome, finished_at=pg_catalog.clock_timestamp()
 where request_id=p_request and actor=p_actor and finished_at is null;
 return found;
end; $$;
revoke all on function public.elit_door_reserve_v1(uuid,uuid,text),public.elit_door_finish_v1(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.elit_door_reserve_v1(uuid,uuid,text),public.elit_door_finish_v1(uuid,uuid,text) to service_role;
commit;
