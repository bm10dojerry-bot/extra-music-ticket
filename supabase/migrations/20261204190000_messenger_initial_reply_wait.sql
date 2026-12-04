-- Protect the initial Messenger reply from racing a human adviser.
-- Keep all existing AI guard, outbox, lease, payment and human takeover rules.
-- The latest inbound job supersedes older ones in extra_messenger_ai_claim.
CREATE OR REPLACE FUNCTION public.extra_messenger_ai_initial_wait()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO pg_catalog, public
AS $function$
DECLARE v_created timestamptz;
BEGIN
  IF NEW.kind IS DISTINCT FROM 'inbound' OR NEW.state IS DISTINCT FROM 'queued' OR NEW.source_message_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT m.created_at INTO v_created
    FROM public.extra_support_messages m
    WHERE m.id=NEW.source_message_id AND m.chat_id=NEW.chat_id AND m.sender='customer';
  IF v_created IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.extra_support_messages m
    WHERE m.chat_id=NEW.chat_id AND m.sender='staff' AND m.id<NEW.source_message_id
  ) THEN
    NEW.available_at := GREATEST(COALESCE(NEW.available_at,clock_timestamp()),v_created+interval '60 seconds');
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION public.extra_messenger_ai_initial_wait() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.extra_messenger_ai_initial_wait() TO service_role;
DROP TRIGGER IF EXISTS extra_messenger_ai_initial_wait ON public.extra_messenger_ai_jobs;
CREATE TRIGGER extra_messenger_ai_initial_wait
BEFORE INSERT OR UPDATE OF available_at, state ON public.extra_messenger_ai_jobs
FOR EACH ROW EXECUTE FUNCTION public.extra_messenger_ai_initial_wait();
