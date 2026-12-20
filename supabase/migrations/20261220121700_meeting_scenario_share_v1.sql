create function public.meeting_share_v1(p_meeting uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 m public.meetings%rowtype; actor text; u uuid:=auth.uid();
 scenarios jsonb; scenario jsonb; recipient uuid; route text; title_ text; body_ text; certificate uuid;
begin
 if u is null or p_action is null or p_action not in ('read','send') or jsonb_typeof(p_data) is distinct from 'object'
  or char_length(p_data::text)>12000 then raise exception 'Geçersiz paylaşım isteği.' using errcode='42501';end if;
 if p_action='send' then select * into m from public.meetings where id=p_meeting and archived_at is null for update;
 else select * into m from public.meetings where id=p_meeting and archived_at is null;end if;
 if not found then raise exception 'Toplantıya erişilemiyor.' using errcode='42501';end if;
 select w.role into actor from public.workspace_members w where w.workspace_id=m.workspace_id and w.user_id=u and w.is_active and w.archived_at is null;
 if not coalesce(actor='owner' or (actor='manager' and (m.created_by=u or m.chair_user_id=u)),false) then
  raise exception 'Paylaşımı yalnızca toplantı yöneticisi hazırlayabilir.' using errcode='42501';
 end if;
 select c.id into certificate from private.meeting_minutes_certificates c join private.meeting_minutes_versions v on v.id=c.version_id
   join public.meeting_minutes n on n.meeting_id=v.meeting_id and n.status='approved' and n.approved_text=v.draft
   where v.meeting_id=m.id and v.status='final' and c.workspace_id=m.workspace_id;
 with people as (
  select p.user_id,coalesce(nullif(trim(pr.full_name),''),'Katılımcı') as name,p.invitation_status,p.attendance
  from public.meeting_participants p join public.workspace_members w on w.user_id=p.user_id and w.workspace_id=m.workspace_id and w.is_active and w.archived_at is null
  left join public.profiles pr on pr.id=p.user_id where p.meeting_id=m.id
 ), minute_votes as (
  select z.user_id,z.choice,v.status
  from private.meeting_minutes_votes z join private.meeting_minutes_versions v on v.id=z.review_id
  where v.meeting_id=m.id and v.status in ('open','final')
 ), decision_votes as (
  select z.user_id,z.choice from private.meeting_review_responses z
  join private.meeting_review_versions v on v.id=z.review_id and v.status='open'
  join public.meeting_decisions d on d.id=v.decision_id and d.meeting_id=m.id and d.status='draft'
 ), templates(k,section,available) as (values
  ('invite','rsvp',m.status in ('requested','scheduled')),
  ('rsvp_reminder','rsvp',m.status in ('requested','scheduled')),
  ('agenda','agenda',m.status<>'cancelled'),
  ('schedule','overview',m.status in ('requested','scheduled')),
  ('cancel','overview',m.status='cancelled'),
  ('decision_review','decisions',exists(select 1 from decision_votes)),
  ('minutes_review','minutes',exists(select 1 from minute_votes where status='open')),
  ('revision','minutes',m.status in ('in_progress','minutes_pending','completed') and certificate is null),
  ('final','certificate',certificate is not null),
  ('follow_up','decisions',m.status in ('minutes_pending','completed')),
  ('custom','overview',true)
 )
 select jsonb_object_agg(t.k,jsonb_build_object('route',t.section,'available',t.available,
 'recipients',coalesce((select jsonb_agg(jsonb_build_object('id',p.user_id,'name',p.name) order by p.name)
  from people p where t.available and case
   when t.k in ('invite','rsvp_reminder') then p.invitation_status='invited'
   when t.k='decision_review' then exists(select 1 from decision_votes z where z.user_id=p.user_id and z.choice='pending')
   when t.k='minutes_review' then exists(select 1 from minute_votes z where z.user_id=p.user_id and z.status='open' and z.choice='pending')
   when t.k='final' then exists(select 1 from minute_votes z where z.user_id=p.user_id and z.status='final' and z.choice='approve')
   when t.k in ('revision','follow_up') then p.attendance='present'
   else true end),'[]'::jsonb)))
 into scenarios from templates t;
 if p_action='read' then return jsonb_build_object('templates',scenarios,'certificate',certificate);end if;
 scenario:=scenarios->(p_data->>'scenario');route:=scenario->>'route';
 title_:=trim(coalesce(p_data->>'subject',''));body_:=trim(coalesce(p_data->>'body',''));
 recipient:=(p_data->>'recipient')::uuid;
 if not coalesce((scenario->>'available')::boolean,false) or recipient is null or not exists(
   select 1 from jsonb_array_elements(scenario->'recipients') x where x->>'id'=recipient::text
  ) then raise exception 'Seçtiğiniz kişi bu bildirimi almaya uygun değil. Listeyi yeniden açın.';end if;
 if length(title_) not between 3 and 120 or length(body_) not between 3 and 1600 then raise exception 'Başlığı ve mesajı kontrol edin.';end if;
 if exists(select 1 from public.user_notifications n where n.workspace_id=m.workspace_id and n.recipient_id=recipient
  and n.kind='meeting_shared_update' and n.created_at>now()-interval '30 seconds' and n.title=title_
  and n.payload->>'meeting_id'=m.id::text and n.payload->>'scenario'=p_data->>'scenario' and n.payload->>'body'=body_) then
  return jsonb_build_object('duplicate',true);
 end if;
 insert into public.user_notifications(workspace_id,recipient_id,kind,title,payload)
 values(m.workspace_id,recipient,'meeting_shared_update',title_,jsonb_strip_nulls(jsonb_build_object(
  'meeting_id',m.id,'scenario',p_data->>'scenario','route',route,'certificate_id',case when route='certificate' then certificate end,'body',body_,'sender_id',u)));
 return jsonb_build_object('ok',true);
end $$;
revoke all on function public.meeting_share_v1(uuid,text,jsonb) from public,anon;
grant execute on function public.meeting_share_v1(uuid,text,jsonb) to authenticated;