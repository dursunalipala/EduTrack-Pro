alter table public.meetings add column archived_at timestamptz, add column archived_by uuid;
create policy meetings_hide_archived_v1 on public.meetings as restrictive for all to authenticated using (archived_at is null) with check (archived_at is null);
revoke delete on public.meetings from public,anon,authenticated;
create function private.meeting_archive_guard_v1() returns trigger language plpgsql set search_path='' as $$
begin
 if current_user in ('anon','authenticated') then
  if tg_op='INSERT' then
   if new.archived_at is not null or new.archived_by is not null then raise exception 'Toplantı arşivi yetkisi yok.' using errcode='42501';end if;
  elsif new.archived_at is distinct from old.archived_at or new.archived_by is distinct from old.archived_by then
   raise exception 'Toplantı arşivi yetkisi yok.' using errcode='42501';
  end if;
 end if;
 return new;
end $$;
create trigger meeting_archive_guard_v1 before insert or update on public.meetings for each row execute function private.meeting_archive_guard_v1();

create function public.meeting_archive_v1(p_action text,p_meeting uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 w constant uuid:='bd7ea9a8-f1b7-4c32-9c8c-44725374ac6b';
 u uuid:=auth.uid();
 enabled boolean;
begin
 enabled:=coalesce(u='b947b258-c535-4cb1-94ea-7e8d73fade9d'::uuid and exists(
  select 1 from public.workspace_members wm where wm.workspace_id=w and wm.user_id=u and wm.role='owner' and wm.is_active and wm.archived_at is null
 ),false);
 if p_action='capability' then return jsonb_build_object('enabled',enabled);end if;
 if not enabled then raise exception 'Toplantı silme yetkiniz yok.' using errcode='42501';end if;
 if p_action='list' then
  return jsonb_build_object('rows',coalesce((
   select jsonb_agg(to_jsonb(a) order by a.archived_at desc) from (
    select id,title,starts_at,archived_at from public.meetings where workspace_id=w and archived_at is not null order by archived_at desc limit 100
   ) a
  ),'[]'::jsonb));
 end if;
 if p_action='archive' then
  update public.meetings set archived_at=now(),archived_by=u where workspace_id=w and id=p_meeting and archived_at is null;
 elsif p_action='restore' then
  update public.meetings set archived_at=null,archived_by=null where workspace_id=w and id=p_meeting and archived_at is not null;
 else raise exception 'Geçersiz toplantı işlemi.';end if;
 if not found then raise exception 'Toplantı bulunamadı veya durum değişti.';end if;
 return jsonb_build_object('ok',true);
end $$;
revoke all on function public.meeting_archive_v1(text,uuid) from public,anon;
grant execute on function public.meeting_archive_v1(text,uuid) to authenticated;

alter function public.meeting_minutes_review_v1(uuid,text,jsonb) rename to meeting_minutes_review_v1_active_impl;
revoke all on function public.meeting_minutes_review_v1_active_impl(uuid,text,jsonb) from public,anon,authenticated;
create function public.meeting_minutes_review_v1(p_meeting uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if p_action='read' then
  perform 1 from public.meetings where id=p_meeting and archived_at is null;
 else
  perform 1 from public.meetings where id=p_meeting and archived_at is null for update;
 end if;
 if not found then raise exception 'Toplantı artık aktif değil.' using errcode='42501';end if;
 return public.meeting_minutes_review_v1_active_impl(p_meeting,p_action,p_data);
end $$;
revoke all on function public.meeting_minutes_review_v1(uuid,text,jsonb) from public,anon;
grant execute on function public.meeting_minutes_review_v1(uuid,text,jsonb) to authenticated;

alter function public.meeting_collaboration_v1(uuid,text,jsonb) rename to meeting_collaboration_v1_active_impl;
revoke all on function public.meeting_collaboration_v1_active_impl(uuid,text,jsonb) from public,anon,authenticated;
create function public.meeting_collaboration_v1(p_meeting uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if p_action='read' then
  perform 1 from public.meetings where id=p_meeting and archived_at is null;
 else
  perform 1 from public.meetings where id=p_meeting and archived_at is null for update;
 end if;
 if not found then raise exception 'Toplantı artık aktif değil.' using errcode='42501';end if;
 return public.meeting_collaboration_v1_active_impl(p_meeting,p_action,p_data);
end $$;
revoke all on function public.meeting_collaboration_v1(uuid,text,jsonb) from public,anon;
grant execute on function public.meeting_collaboration_v1(uuid,text,jsonb) to authenticated;
