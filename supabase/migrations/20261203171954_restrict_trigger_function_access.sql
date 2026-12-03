-- These functions are invoked by database triggers.
DO $migration$
BEGIN
  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
  END IF;
END
$migration$;

ALTER FUNCTION public.extra_sale_clear_return() SET search_path = pg_catalog;
