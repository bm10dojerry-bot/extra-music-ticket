CREATE TABLE public.extra_facebook_managed_connection (
  LIKE public.extra_facebook_page_connection INCLUDING DEFAULTS,
  CHECK ((app_id = '2447629075989535'::text)),
  CHECK ((((credential_mode = 'stored'::text) AND (page_token_cipher IS NOT NULL) AND (verified_at IS NOT NULL) AND (connected_at IS NOT NULL) AND (connected_by IS NOT NULL) AND (granted_scopes @> ARRAY['pages_messaging'::text, 'pages_read_engagement'::text, 'pages_read_user_content'::text, 'pages_manage_metadata'::text, 'pages_show_list'::text])) OR ((credential_mode = ANY (ARRAY['env'::text, 'disabled'::text])) AND (page_token_cipher IS NULL) AND (verified_at IS NULL) AND (connected_at IS NULL) AND (connected_by IS NULL) AND (cardinality(granted_scopes) = 0) AND (token_expires_at IS NULL) AND (data_access_expires_at IS NULL)))),
  CHECK (((token_expires_at IS NULL) OR (isfinite(token_expires_at) AND (token_expires_at > verified_at)))),
  CHECK (((data_access_expires_at IS NULL) OR (isfinite(data_access_expires_at) AND (data_access_expires_at > verified_at)))),
  CHECK ((cipher_version = 'v1'::text)),
  CHECK (((char_length(connected_by) >= 1) AND (char_length(connected_by) <= 120))),
  CHECK ((credential_mode = ANY (ARRAY['env'::text, 'stored'::text, 'disabled'::text]))),
  CHECK ((cardinality(granted_scopes) <= 40)),
  CHECK (page_id ~ '^[0-9]{5,40}$' AND page_id <> '1223940670813189'),
  CHECK (((page_token_cipher IS NULL) OR (((char_length(page_token_cipher) >= 70) AND (char_length(page_token_cipher) <= 12000)) AND (page_token_cipher ~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{22}$'::text) AND ((char_length(split_part(page_token_cipher, '.'::text, 3)) >= 27) AND (char_length(split_part(page_token_cipher, '.'::text, 3)) <= 10923))))),
  PRIMARY KEY (page_id),
  CHECK (credential_mode <> 'env' OR page_id='872878119252348')
);
ALTER TABLE public.extra_facebook_managed_connection ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.extra_facebook_managed_connection FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.extra_facebook_managed_connection TO service_role;

CREATE TABLE public.extra_facebook_managed_oauth_attempts (
  LIKE public.extra_facebook_oauth_attempts INCLUDING DEFAULTS,
  CHECK ((authorized_by ~ '^[A-Za-z0-9_-]{1,120}$'::text)),
  CHECK ((browser_hash ~ '^[a-f0-9]{64}$'::text)),
  CHECK ((callback_browser_hash ~ '^[a-f0-9]{64}$'::text)),
  CHECK ((callback_result = ANY (ARRAY['code'::text, 'cancelled'::text, 'oauth_failed'::text]))),
  CHECK ((((callback_staged_at IS NULL) AND (callback_result IS NULL) AND (code_cipher IS NULL)) OR ((callback_staged_at IS NOT NULL) AND (callback_result IS NOT NULL) AND (((callback_result = 'code'::text) AND ((code_cipher IS NOT NULL) OR (consumed_at IS NOT NULL))) OR ((callback_result = ANY (ARRAY['cancelled'::text, 'oauth_failed'::text])) AND (code_cipher IS NULL)))))),
  CHECK (((expires_at > created_at) AND (expires_at <= (created_at + '00:10:00'::interval)))),
  CHECK ((((consumed_at IS NULL) AND (exchange_token IS NULL) AND (exchange_expires_at IS NULL)) OR ((consumed_at IS NOT NULL) AND (exchange_token IS NOT NULL) AND (exchange_expires_at IS NOT NULL) AND (consumed_at < expires_at) AND (exchange_expires_at > consumed_at) AND (exchange_expires_at <= (consumed_at + '00:02:00'::interval))))),
  CHECK ((((finished_at IS NULL) AND (result_version IS NULL)) OR ((finished_at IS NOT NULL) AND (result_version IS NOT NULL) AND (consumed_at IS NOT NULL)))),
  CHECK (((code_cipher IS NULL) OR (((char_length(code_cipher) >= 45) AND (char_length(code_cipher) <= 12000)) AND (code_cipher ~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{22}$'::text) AND ((char_length(split_part(code_cipher, '.'::text, 3)) >= 2) AND (char_length(split_part(code_cipher, '.'::text, 3)) <= 10923))))),
  CHECK ((origin = 'https://admin.iextra.net'::text)),
  CHECK (page_id ~ '^[0-9]{5,40}$' AND page_id <> '1223940670813189'),
  FOREIGN KEY (page_id) REFERENCES public.extra_facebook_managed_connection(page_id),
  PRIMARY KEY (id),
  CHECK ((state_hash ~ '^[a-f0-9]{64}$'::text)),
  UNIQUE (state_hash)
);
ALTER TABLE public.extra_facebook_managed_oauth_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.extra_facebook_managed_oauth_attempts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.extra_facebook_managed_oauth_attempts TO service_role;

INSERT INTO public.extra_facebook_managed_connection(page_id,credential_mode) VALUES('872878119252348','env');

CREATE FUNCTION public.extra_facebook_connection_secret(p_page_id text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
 SELECT CASE WHEN p_page_id='1223940670813189' THEN public.extra_facebook_connection_secret() ELSE coalesce((SELECT jsonb_build_object('outcome','available','mode',credential_mode,'version',version,'app_id',app_id,'page_id',page_id,'page_token_cipher',page_token_cipher,'verified_at',verified_at,'token_expires_at',token_expires_at,'data_access_expires_at',data_access_expires_at)
 FROM public.extra_facebook_managed_connection WHERE page_id=p_page_id),jsonb_build_object('outcome','missing_connection')) END;
$function$;
REVOKE ALL ON FUNCTION public.extra_facebook_connection_secret(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.extra_facebook_connection_secret(text) TO service_role;

CREATE FUNCTION public.extra_facebook_connection_status(p_page_id text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
 SELECT CASE WHEN p_page_id='1223940670813189' THEN public.extra_facebook_connection_status() ELSE coalesce((SELECT jsonb_build_object('outcome','available','mode',credential_mode,'version',version,'app_id',app_id,'page_id',page_id,'granted_scopes',granted_scopes,'verified_at',verified_at,'connected_at',connected_at,'connected_by',connected_by,'token_expires_at',token_expires_at,'data_access_expires_at',data_access_expires_at,'updated_at',updated_at,
  'connected',credential_mode='stored' AND (token_expires_at IS NULL OR token_expires_at>now()) AND (data_access_expires_at IS NULL OR data_access_expires_at>now()),
  'expired',credential_mode='stored' AND ((token_expires_at IS NOT NULL AND token_expires_at<=now()) OR (data_access_expires_at IS NOT NULL AND data_access_expires_at<=now())))
 FROM public.extra_facebook_managed_connection WHERE page_id=p_page_id),jsonb_build_object('outcome','missing_connection')) END;
$function$;
REVOKE ALL ON FUNCTION public.extra_facebook_connection_status(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.extra_facebook_connection_status(text) TO service_role;

CREATE FUNCTION public.extra_facebook_managed_pages()
RETURNS TABLE(page_id text,credential_mode text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $function$
 SELECT p.page_id, CASE
   WHEN p.credential_mode='stored' AND (p.verified_at IS NULL OR least(p.token_expires_at,p.data_access_expires_at)<=now()) THEN 'disabled'
   ELSE p.credential_mode END
 FROM (SELECT page_id,credential_mode,verified_at,token_expires_at,data_access_expires_at FROM public.extra_facebook_page_connection
   UNION ALL
   SELECT page_id,credential_mode,verified_at,token_expires_at,data_access_expires_at FROM public.extra_facebook_managed_connection) AS p ORDER BY p.page_id
$function$;
REVOKE ALL ON FUNCTION public.extra_facebook_managed_pages() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.extra_facebook_managed_pages() TO service_role;
