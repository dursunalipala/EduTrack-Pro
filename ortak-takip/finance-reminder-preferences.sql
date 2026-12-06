create table public.fin_reminder_preferences (
organization_id uuid primary key references public.hr_organizations(id),
before_due boolean not null default true,
after_due boolean not null default true,
send_at time not null default '10:00',
channels text[] not null default '{}',
requested_enabled boolean not null default false,
check(channels <@ array['email','sms','whatsapp']::text[])
);
alter table public.fin_reminder_preferences enable row level security;
revoke all on public.fin_reminder_preferences from public,anon,authenticated;
grant select,insert,update on public.fin_reminder_preferences to authenticated;
create policy reminder_owner_select on public.fin_reminder_preferences for select to authenticated using (exists(select 1 from public.hr_organizations o where o.id=organization_id and private.has_workspace_role(o.workspace_id,array['owner'::text])));
create policy reminder_owner_insert on public.fin_reminder_preferences for insert to authenticated with check (exists(select 1 from public.hr_organizations o where o.id=organization_id and private.has_workspace_role(o.workspace_id,array['owner'::text])));
create policy reminder_owner_update on public.fin_reminder_preferences for update to authenticated using (exists(select 1 from public.hr_organizations o where o.id=organization_id and private.has_workspace_role(o.workspace_id,array['owner'::text]))) with check (exists(select 1 from public.hr_organizations o where o.id=organization_id and private.has_workspace_role(o.workspace_id,array['owner'::text])));