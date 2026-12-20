create table private.meeting_minutes_certificates (
 id uuid primary key default gen_random_uuid(),
 version_id uuid not null unique references private.meeting_minutes_versions(id) on delete cascade,
 workspace_id uuid not null,
 issuer text not null,
 title text not null,
 meeting_starts_at timestamptz,
 finalized_by_label text not null,
 attestations jsonb not null check(jsonb_typeof(attestations)='array' and jsonb_array_length(attestations)>=2),
 created_at timestamptz not null default clock_timestamp()
);
alter table private.meeting_minutes_certificates enable row level security;
revoke all on private.meeting_minutes_certificates from public,anon,authenticated;

create function private.capture_meeting_minutes_certificate(p_version uuid)
returns void language plpgsql security definer set search_path='' as $$
declare r private.meeting_minutes_versions%rowtype; m public.meetings%rowtype; signatures jsonb; valid boolean;
begin
 select * into r from private.meeting_minutes_versions where id=p_version and status='final';
 if not found then return; end if;
 select * into m from public.meetings where id=r.meeting_id;
 if not found or m.workspace_id<>'bd7ea9a8-f1b7-4c32-9c8c-44725374ac6b'::uuid then return; end if;
 select coalesce(jsonb_agg(jsonb_build_object('name',coalesce(nullif(trim(p.full_name),''),'Katılımcı'),
  'approvedAt',v.responded_at,'id',gen_random_uuid()) order by v.responded_at,v.user_id),'[]'::jsonb),
  coalesce(bool_and(v.choice='approve' and v.responded_at is not null),false)
 into signatures,valid from private.meeting_minutes_votes v left join public.profiles p on p.id=v.user_id
 where v.review_id=r.id;
 if not valid or jsonb_array_length(signatures)<2 or r.finalized_by is null or r.finalized_at is null then
  raise exception 'Tutanağın katılımcı onay kaydı doğrulanamadı.';
 end if;
 insert into private.meeting_minutes_certificates(version_id,workspace_id,issuer,title,meeting_starts_at,finalized_by_label,attestations)
 values(r.id,m.workspace_id,'Özel Çekmeköy Elit Eğitim Kurumları Ltd. Şti. (Elit Koleji)',m.title,m.starts_at,
  coalesce((select nullif(trim(p.full_name),'') from public.profiles p where p.id=r.finalized_by),'Toplantı yöneticisi'),signatures)
 on conflict(version_id) do nothing;
end $$;
revoke all on function private.capture_meeting_minutes_certificate(uuid) from public,anon,authenticated;

create function private.meeting_minutes_certificate_trigger() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform private.capture_meeting_minutes_certificate(new.id);
 return new;
end $$;
revoke all on function private.meeting_minutes_certificate_trigger() from public,anon,authenticated;
create trigger meeting_minutes_certificate_on_finalize after update of status on private.meeting_minutes_versions
for each row when (new.status='final' and old.status is distinct from new.status)
execute function private.meeting_minutes_certificate_trigger();

create function public.meeting_minutes_certificate_v1(p_meeting uuid,p_certificate uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); m public.meetings%rowtype; r private.meeting_minutes_versions%rowtype; c private.meeting_minutes_certificates%rowtype; actor text;
begin
 if u is null then return null; end if;
 select * into m from public.meetings where id=p_meeting and archived_at is null;
 if not found then return null; end if;
 select w.role into actor from public.workspace_members w where w.workspace_id=m.workspace_id and w.user_id=u and w.is_active and w.archived_at is null;
 if actor is null then return null; end if;
 select v.* into r from private.meeting_minutes_versions v join public.meeting_minutes n on n.meeting_id=v.meeting_id
  where v.meeting_id=m.id and v.status='final' and n.status='approved'
   and n.approved_text=v.draft and n.approved_by=v.finalized_by;
 if not found then return null; end if;
 if actor<>'owner' and not (actor='manager' and (m.created_by is not distinct from u or m.chair_user_id is not distinct from u))
    and not exists(select 1 from private.meeting_minutes_votes z where z.review_id=r.id and z.user_id=u and z.choice='approve') then
  return null;
 end if;
 select * into c from private.meeting_minutes_certificates x where x.version_id=r.id and x.workspace_id=m.workspace_id
   and (p_certificate is null or x.id=p_certificate);
 if not found then return null; end if;
 return jsonb_build_object('id',c.id,'issuer',c.issuer,'title',c.title,'meetingAt',c.meeting_starts_at,'version',r.version,
  'text',r.draft,'finalName',c.finalized_by_label,'finalAt',r.finalized_at,'signatures',c.attestations,'kind','in_app_approval');
end $$;
revoke all on function public.meeting_minutes_certificate_v1(uuid,uuid) from public,anon;
grant execute on function public.meeting_minutes_certificate_v1(uuid,uuid) to authenticated;
