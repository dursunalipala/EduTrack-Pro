-- Reconcile final outcomes even when the same result is re-saved or imported.
-- Keep the original task history and approval rules; final appointment outcomes
-- cancel unnecessary automatic follow-ups, never mark a staff task approved.
create or replace function private.on_appointment_followup_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
 if tg_op='UPDATE' and (
   new.deleted_at is not null or
   new.outcome in ('kayit','olumsuz','baska_okula_kayit','orgun','yas_hatasi')
 ) then
   -- Bulk imports may close an existing follow-up, but never create one.
   perform private.sync_appointment_followup_task(new.id,'appointment');
   return new;
 end if;
 if current_setting('app.appointment_bulk_import',true)='on' then return new; end if;
 if tg_op='UPDATE' and
   new.outcome is not distinct from old.outcome and
   new.appointment_date is not distinct from old.appointment_date and
   new.followup_date is not distinct from old.followup_date and
   new.staff_user_id is not distinct from old.staff_user_id and
   new.deleted_at is not distinct from old.deleted_at then
   return new;
 end if;
 perform private.sync_appointment_followup_task(new.id,'appointment');
 return new;
end
$function$;
