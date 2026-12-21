-- Internal review only. No payroll, notifications, or membership changes.
-- No workspace is enabled by this migration.
create table private.personnel_review_enabled (
 workspace_id uuid primary key
);
create table private.personnel_review_cases (
 id uuid primary key default pg_catalog.gen_random_uuid(),
 workspace_id uuid not null,
 task_id uuid not null,
 executor_id uuid not null,
 school_unit text,
 due_date date not null,
 stage text not null default 'incident' check(stage in ('incident','board','submitted','closed','withdrawn')),
 version integer not null default 1,
 incident_note text not null,
 defense_status text check(defense_status in ('received','no_reply_documented')),
 defense_note text,
 withdrawal_reason text,
 meeting_id uuid,
 decision_id uuid unique,
 decision_text text,
 finalized_at timestamptz,
 result text check(result in ('no_action','remediation','legal_referral')),
 created_at timestamptz not null default now(),
 created_by uuid not null,
 unique(workspace_id,task_id)
);
create table private.personnel_review_events (
 id uuid primary key default pg_catalog.gen_random_uuid(),
 case_id uuid not null references private.personnel_review_cases(id),
 event text not null,
 actor_id uuid not null,
 created_at timestamptz not null default now()
);
create index personnel_review_events_case on private.personnel_review_events(case_id,created_at);
alter table private.personnel_review_enabled enable row level security;
alter table private.personnel_review_cases enable row level security;
alter table private.personnel_review_events enable row level security;
revoke all on private.personnel_review_enabled, private.personnel_review_cases, private.personnel_review_events from public, anon, authenticated, service_role;

-- Accept only the exact version finalized through the existing meeting vote ledger.
create function private.personnel_review_board_final(p_workspace uuid,p_meeting uuid,p_decision uuid,p_text text)
returns timestamptz language sql stable set search_path='' as $body$
 select r.finalized_at from private.meeting_review_versions r
 join public.meeting_decisions d on d.id=r.decision_id
 join public.meetings m on m.id=d.meeting_id
 where d.id=p_decision and m.id=p_meeting and m.workspace_id=p_workspace and m.type='board'
   and m.archived_at is null and m.status<>'cancelled'
   and d.status='approved' and d.approved_at is not null and d.decision_text=p_text
   and r.status='final' and r.finalized_at is not null and r.draft=p_text
   and (select count(*) from private.meeting_review_responses v where v.review_id=r.id)>=2
   and not exists(select 1 from private.meeting_review_responses v where v.review_id=r.id and v.choice<>'approve')
 order by r.version desc limit 1
$body$;
revoke all on function private.personnel_review_board_final(uuid,uuid,uuid,text) from public,anon,authenticated,service_role;

create function private.personnel_review_finalize_from_board()
returns trigger language plpgsql security definer set search_path='' as $body$
declare r record;
begin
 for r in
  update private.personnel_review_cases c
   set stage='closed',version=version+1,finalized_at=new.approved_at
   where c.decision_id=new.id and c.meeting_id=new.meeting_id and c.stage='submitted'
    and new.decision_text=c.decision_text
    and exists(select 1 from private.personnel_review_enabled e where e.workspace_id=c.workspace_id)
    and private.personnel_review_board_final(c.workspace_id,c.meeting_id,c.decision_id,c.decision_text) is not null
   returning c.id
 loop
  insert into private.personnel_review_events(case_id,event,actor_id)
   values(r.id,'board_final_verified',new.approved_by);
 end loop;
 return new;
end
$body$;
revoke all on function private.personnel_review_finalize_from_board() from public,anon,authenticated,service_role;
create trigger personnel_review_finalize_from_board
 after update of status on public.meeting_decisions for each row
 when (old.status='draft' and new.status='approved' and new.approved_by is not null)
 execute function private.personnel_review_finalize_from_board();

create function private.personnel_review_impl_v1(
 p_workspace uuid, p_action text, p_payload jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path = ''
as $sql$
declare
 actor uuid:=auth.uid();
 c private.personnel_review_cases%rowtype;
 wanted_task uuid;
 case_id uuid;
 expected_version integer;
 evt text;
 cut date:=(now() at time zone 'Europe/Istanbul')::date;
 note text;
 response_kind text;
 target_meeting uuid;
 linked_agenda uuid;
 linked_decision uuid;
 draft_text text;
 approved_on timestamptz;
 result_code text;
 out_value jsonb;
begin
 if actor is null or not exists(
  select 1 from public.workspace_members
  where workspace_id=p_workspace and user_id=actor and role='owner'
    and is_active and archived_at is null and deactivated_at is null
 ) then
  if p_action='capabilities' then return jsonb_build_object('enabled',false);end if;
  raise exception 'Bu alana erişim yok' using errcode='42501';
 end if;
 if p_action='capabilities' then
  return jsonb_build_object('enabled',exists(select 1 from private.personnel_review_enabled where workspace_id=p_workspace));
 end if;
 if not exists(select 1 from private.personnel_review_enabled where workspace_id=p_workspace) then
  raise exception 'İnceleme modülü henüz etkin değil' using errcode='42501';
 end if;
 if jsonb_typeof(p_payload) is distinct from 'object' then raise exception 'Geçersiz form'; end if;
 if p_action='candidates' then
  select coalesce(jsonb_agg(to_jsonb(x) order by x.due_date,x.id),'[]'::jsonb) into out_value from (
    select t.id,t.title,t.due_date,t.school_unit,t.executor_id from public.tasks t
    where t.workspace_id=p_workspace and t.deleted_at is null and t.executor_id is not null
     and t.due_date<cut and t.status in ('beklemede','devam_ediyor')
     and not exists(select 1 from private.personnel_review_cases r where r.workspace_id=p_workspace and r.task_id=t.id)
    order by t.due_date,t.id limit 50
  ) x;
  return out_value;
 end if;
 if p_action='meetings' then
  select coalesce(jsonb_agg(to_jsonb(x) order by x.starts_at nulls last,x.id),'[]'::jsonb) into out_value from (
   select m.id,m.title,m.starts_at from public.meetings m where m.workspace_id=p_workspace
    and m.type='board' and m.status in ('scheduled','in_progress','minutes_pending')
    and m.archived_at is null and not exists(select 1 from public.meeting_minutes n where n.meeting_id=m.id and n.status in ('review','approved'))
   order by m.starts_at nulls last,m.id limit 50
  ) x;
  return out_value;
 end if;
 if p_action='list' then
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc,x.id), '[]'::jsonb) into out_value
  from (select id,task_id,executor_id,due_date,school_unit,stage,result,created_at
        from private.personnel_review_cases where workspace_id=p_workspace order by created_at desc,id limit 100) x;
  return out_value;
 end if;
 if p_action='open' then
  wanted_task:=(p_payload->>'task_id')::uuid;
  -- Reject stale task attribution after changes to the assignee or due date.
  if not exists(
   select 1 from public.tasks t where t.id=wanted_task and t.workspace_id=p_workspace
      and t.executor_id=(p_payload->>'expected_executor')::uuid and t.due_date=(p_payload->>'expected_due')::date
  ) then raise exception 'Atama veya son tarih değişti; listeyi yenileyin'; end if;
  note:=nullif(btrim(p_payload->>'note'),'');
  if note is null or length(note)>1500
    or (p_payload->'assignment_checked') is distinct from 'true'::jsonb
    or (p_payload->'context_checked') is distinct from 'true'::jsonb then
   raise exception 'Olay notu, atama geçmişi ve mazeret kontrolü gerekli';
  end if;
  insert into private.personnel_review_cases(workspace_id,task_id,executor_id,school_unit,due_date,incident_note,created_by)
   select t.workspace_id,t.id,t.executor_id,t.school_unit,t.due_date,note,actor
   from public.tasks t where t.id=wanted_task and t.workspace_id=p_workspace and t.deleted_at is null
      and t.executor_id=(p_payload->>'expected_executor')::uuid and t.due_date=(p_payload->>'expected_due')::date and t.due_date<cut and t.status in ('beklemede','devam_ediyor')
   on conflict(workspace_id,task_id) do nothing returning * into c;
  if c.id is null then
   select * into c from private.personnel_review_cases where workspace_id=p_workspace and task_id=wanted_task;
   if c.id is not null then return to_jsonb(c); end if;
   raise exception 'İnceleme açmak için aktif, süresi geçmiş ve uygulayıcısı atanmış bir görev gerekli';
  end if;
  evt:='opened';
 elsif p_action in ('get','defense','submit_board','sync_board','withdraw') then
  case_id:=(p_payload->>'id')::uuid;
  select * into c from private.personnel_review_cases r where r.id=case_id and r.workspace_id=p_workspace for update;
  if c.id is null then raise exception 'İnceleme dosyası bulunamadı'; end if;
  if p_action='get' then
   return to_jsonb(c)||jsonb_build_object('events',(select coalesce(jsonb_agg(jsonb_build_object('event',e.event,'at',e.created_at) order by e.created_at,e.id),'[]')
     from private.personnel_review_events e where e.case_id=c.id));
  end if;
  expected_version:=(p_payload->>'version')::int;
  if expected_version is distinct from c.version then raise exception 'Dosya başka oturumda değişti; yeniden açın';end if;
  note:=nullif(btrim(p_payload->>'note'),'');
  if p_action='withdraw' then
   if c.stage not in ('incident','board') or note is null or length(note)>300 then
    raise exception 'Yalnız kurula gönderilmemiş dosya, gerekçesi yazılarak geri çekilebilir';
   end if;
   update private.personnel_review_cases set stage='withdrawn',version=version+1,withdrawal_reason=note
    where id=c.id returning * into c;
   evt:='withdrawn';
  elsif p_action='defense' then
   if note is null or length(note)>1500 then raise exception 'Değerlendirme notu gerekli'; end if;
   if c.stage<>'incident' then raise exception 'Dosya bu adımda değil';end if;
   response_kind:=p_payload->>'defense_status';
   if response_kind is null or response_kind not in ('received','no_reply_documented') then raise exception 'Savunma süreci belgelenmeli';end if;
   update private.personnel_review_cases set stage='board',version=version+1,defense_status=response_kind,defense_note=note
    where id=c.id returning * into c;
   evt:='defense_recorded';
  elsif p_action='submit_board' then
   if c.stage<>'board' then raise exception 'Savunma değerlendirmesi tamamlanmadan kurul gündemine alınamaz';end if;
   if (p_payload->'board_scope_checked') is distinct from 'true'::jsonb then
    raise exception 'Kurul yetkisini ve gizli dosyanın yalnız yetkili üyelerce incelendiğini doğrulayın';
   end if;
   target_meeting:=(p_payload->>'meeting_id')::uuid;
   perform 1 from public.meetings m where m.id=target_meeting and m.workspace_id=p_workspace and m.type='board'
    and m.archived_at is null and m.status in ('scheduled','in_progress','minutes_pending') for update;
   if not found or exists(select 1 from public.meeting_minutes n where n.meeting_id=target_meeting and n.status in ('review','approved')) then
    raise exception 'Karar taslağı yalnızca açık bir Yönetim Kurulu toplantısına eklenebilir';
   end if;
   result_code:=p_payload->>'result';
   if result_code is null or result_code not in ('no_action','remediation','legal_referral') then
    raise exception 'Ücret kesintisi ve oran bu sürümde kapalı. Geçerli inceleme sonucu seçin';
   end if;
   draft_text:='Sınırlı erişimli dosya '||c.id::text||': '||case result_code
    when 'no_action' then 'İşlem yapılmaması'
    when 'remediation' then 'Düzeltme planı oluşturulması'
    else 'Hukuki uygunluk incelemesine sevk' end||'. Ücret ve bordro işlemi içermez.';
   insert into public.meeting_agenda(meeting_id,proposed_by,title)
    values(target_meeting,actor,'Sınırlı erişimli personel incelemesi') returning id into linked_agenda;
   insert into public.meeting_decisions(meeting_id,agenda_id,decision_text,status)
    values(target_meeting,linked_agenda,draft_text,'draft') returning id into linked_decision;
   update private.personnel_review_cases set stage='submitted',version=version+1,meeting_id=target_meeting,
    decision_id=linked_decision,decision_text=draft_text,result=result_code where id=c.id returning * into c;
   evt:='submitted_to_board';
  else
   if c.stage<>'submitted' then raise exception 'Kurula gönderilen açık karar bulunamadı';end if;
   approved_on:=private.personnel_review_board_final(c.workspace_id,c.meeting_id,c.decision_id,c.decision_text);
   if approved_on is null then raise exception 'Toplantı Merkezi’nde aynı karar sürümü kesinleşmeden dosya kapanmaz';end if;
   update private.personnel_review_cases set stage='closed',version=version+1,finalized_at=approved_on where id=c.id returning * into c;
   evt:='board_final_verified';
  end if;
 else
  raise exception 'Geçersiz işlem';
 end if;
 insert into private.personnel_review_events(case_id,event,actor_id) values(c.id,evt,actor);
 return to_jsonb(c);
end
$sql$;
revoke all on function private.personnel_review_impl_v1(uuid,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function private.personnel_review_impl_v1(uuid,text,jsonb) to authenticated;
create function public.personnel_review_v1(p_workspace uuid,p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $wrapper$
 select private.personnel_review_impl_v1(p_workspace,p_action,p_payload);
$wrapper$;
revoke all on function public.personnel_review_v1(uuid,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.personnel_review_v1(uuid,text,jsonb) to authenticated;
