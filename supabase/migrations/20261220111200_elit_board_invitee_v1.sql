-- Board attendance is distinct from the workspace owner role.
-- Add the verified board member only as invited; no RSVP, attendance, or approval is implied.
create function private.add_elit_board_invitee_v1()
returns trigger language plpgsql security definer set search_path='' as $$
declare board_member constant uuid:='b947b258-c535-4cb1-94ea-7e8d73fade9d';
begin
 if new.workspace_id='bd7ea9a8-f1b7-4c32-9c8c-44725374ac6b'::uuid and new.archived_at is null
    and new.type in ('board','partners') and new.status in ('requested','scheduled')
    and exists(select 1 from public.workspace_members w where w.workspace_id=new.workspace_id
                and w.user_id=board_member and w.is_active and w.archived_at is null) then
  insert into public.meeting_participants(meeting_id,user_id,invitation_status,attendance)
   values(new.id,board_member,'invited','unknown') on conflict(meeting_id,user_id) do nothing;
 end if;
 return new;
end $$;
revoke all on function private.add_elit_board_invitee_v1() from public,anon,authenticated;
create trigger add_elit_board_invitee_v1 after insert or update of type,status on public.meetings
for each row execute function private.add_elit_board_invitee_v1();

insert into public.meeting_participants(meeting_id,user_id,invitation_status,attendance)
select m.id,w.user_id,'invited','unknown'
from public.meetings m join public.workspace_members w on w.workspace_id=m.workspace_id
where m.id='ade43dfc-ef29-493f-81e7-e83e96abd267'::uuid
 and m.workspace_id='bd7ea9a8-f1b7-4c32-9c8c-44725374ac6b'::uuid and m.type in ('board','partners')
 and m.status in ('requested','scheduled') and m.archived_at is null
 and w.user_id='b947b258-c535-4cb1-94ea-7e8d73fade9d'::uuid and w.is_active and w.archived_at is null
on conflict(meeting_id,user_id) do nothing;