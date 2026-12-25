-- Immediate inbound processing: existing available_at, lease, latest-message and send guards remain authoritative.
CREATE OR REPLACE FUNCTION public.extra_messenger_ai_initial_wait()
RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog, public
AS $function$
BEGIN
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION public.extra_messenger_ai_initial_wait() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.extra_messenger_ai_initial_wait() TO service_role;
