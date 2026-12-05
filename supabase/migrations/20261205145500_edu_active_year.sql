begin;
create table public.edu_year_settings (
 workspace_id uuid primary key references public.workspaces(id) on delete cascade,
 active_year_id uuid,
 foreign key (workspace_id,active_year_id) references public.edu_years(workspace_id,id)
);
alter table public.edu_year_settings enable row level security;
revoke all on public.edu_year_settings from public,anon,authenticated;
grant select,insert,update on public.edu_year_settings to authenticated;
create policy edu_year_setting_read on public.edu_year_settings for select to authenticated
 using ((select private.has_workspace_role(workspace_id,array['owner'])));
create policy edu_year_setting_insert on public.edu_year_settings for insert to authenticated
 with check ((select private.has_workspace_role(workspace_id,array['owner'])));
create policy edu_year_setting_update on public.edu_year_settings for update to authenticated
 using ((select private.has_workspace_role(workspace_id,array['owner'])))
 with check ((select private.has_workspace_role(workspace_id,array['owner'])));
notify pgrst,'reload schema';
commit;
