-- The installed hardware releases the electric strike, not a motor.
-- Serialize by door and keep the conservative hold on unresolved commands.
CREATE OR REPLACE FUNCTION public.elit_door_reserve_v1(p_actor uuid, p_request uuid, p_action text)
RETURNS boolean
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  checked_at timestamptz;
BEGIN
  IF p_actor IS NULL OR p_request IS NULL OR p_action IS DISTINCT FROM 'open' THEN RETURN false; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(172849522, 1);
  checked_at := pg_catalog.clock_timestamp();
  IF EXISTS (
    SELECT 1 FROM public.elit_door_command_audit AS a
    WHERE (a.finished_at IS NULL AND a.created_at > checked_at - interval '60 seconds')
       OR (a.outcome = 'accepted' AND a.finished_at > checked_at - interval '3 seconds')
       OR (a.outcome IS DISTINCT FROM 'accepted' AND a.finished_at > checked_at - interval '60 seconds')
  ) THEN RETURN false; END IF;
  INSERT INTO public.elit_door_command_audit(request_id,actor,action)
  VALUES(p_request,p_actor,p_action) ON CONFLICT DO NOTHING;
  RETURN FOUND;
END;
$function$;
