set local lock_timeout='3s';
CREATE FUNCTION public.extra_facebook_connection_disconnect(p_expected_version uuid, p_authorized_by text, p_page_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE c public.extra_facebook_managed_connection%rowtype;
BEGIN
 IF p_page_id='1223940670813189' THEN RETURN jsonb_build_object('outcome','invalid'); END IF;
 IF coalesce(p_authorized_by,'') !~ '^[A-Za-z0-9_-]{1,120}$' OR p_expected_version IS NULL THEN RETURN jsonb_build_object('outcome','invalid'); END IF;
 SELECT * INTO c FROM public.extra_facebook_managed_connection WHERE page_id=p_page_id FOR UPDATE;
 IF c.page_id IS NULL THEN RETURN jsonb_build_object('outcome','missing_connection'); END IF;
 IF c.version IS DISTINCT FROM p_expected_version THEN RETURN jsonb_build_object('outcome','connection_changed'); END IF;
 UPDATE public.extra_facebook_managed_connection SET version=gen_random_uuid(),credential_mode='disabled',page_token_cipher=NULL,granted_scopes=ARRAY[]::text[],token_expires_at=NULL,data_access_expires_at=NULL,verified_at=NULL,connected_by=NULL,connected_at=NULL,updated_at=now() WHERE page_id=c.page_id RETURNING * INTO c;
 -- The version change above invalidates unfinished attempts. Keep the receipt and discard only this Page's unused authorization codes.
 UPDATE public.extra_facebook_managed_oauth_attempts SET code_cipher=NULL WHERE page_id=c.page_id AND code_cipher IS NOT NULL;
 RETURN jsonb_build_object('outcome','disconnected','version',c.version);
END $function$;
REVOKE ALL ON FUNCTION public.extra_facebook_connection_disconnect(uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.extra_facebook_connection_disconnect(uuid,text,text) TO service_role;

CREATE FUNCTION public.extra_facebook_managed_oauth_start(p_state_hash text, p_browser_hash text, p_authorized_by text, p_origin text, p_callback_browser_hash text, p_page_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE c public.extra_facebook_managed_connection%rowtype;a public.extra_facebook_managed_oauth_attempts%rowtype;
BEGIN
 IF coalesce(p_state_hash,'') !~ '^[a-f0-9]{64}$' OR coalesce(p_browser_hash,'') !~ '^[a-f0-9]{64}$' OR coalesce(p_authorized_by,'') !~ '^[A-Za-z0-9_-]{1,120}$' OR p_origin IS DISTINCT FROM 'https://admin.iextra.net' OR coalesce(p_callback_browser_hash,'') !~ '^[a-f0-9]{64}$' THEN RETURN jsonb_build_object('outcome','invalid'); END IF;
 IF p_page_id='1223940670813189' OR coalesce(p_page_id,'') !~ '^[0-9]{5,40}$' THEN RETURN jsonb_build_object('outcome','invalid'); END IF;
 -- The foreign key binds the attempt to an inert connection until verification succeeds.
 INSERT INTO public.extra_facebook_managed_connection(page_id,credential_mode)
 VALUES(p_page_id,'disabled') ON CONFLICT(page_id) DO NOTHING;
 SELECT * INTO c FROM public.extra_facebook_managed_connection WHERE page_id=p_page_id FOR UPDATE;
 IF c.page_id IS NULL THEN RETURN jsonb_build_object('outcome','missing_connection'); END IF;
 -- Retain the scoped audit row. Expired callback codes are no longer needed.
 UPDATE public.extra_facebook_managed_oauth_attempts SET code_cipher=NULL WHERE page_id=c.page_id AND expires_at<=now() AND code_cipher IS NOT NULL;
 SELECT * INTO a FROM public.extra_facebook_managed_oauth_attempts WHERE state_hash=p_state_hash;
 IF a.id IS NOT NULL THEN
  IF a.page_id=c.page_id AND a.browser_hash=p_browser_hash AND a.callback_browser_hash=p_callback_browser_hash AND a.authorized_by=p_authorized_by AND a.origin=p_origin AND a.expected_version=c.version AND a.expires_at>now() AND a.consumed_at IS NULL THEN RETURN jsonb_build_object('outcome','started','expires_at',a.expires_at); END IF;
  RETURN jsonb_build_object('outcome','state_unavailable');
 END IF;
 INSERT INTO public.extra_facebook_managed_oauth_attempts(page_id,state_hash,browser_hash,authorized_by,origin,expected_version,callback_browser_hash) VALUES(c.page_id,p_state_hash,p_browser_hash,p_authorized_by,p_origin,c.version,p_callback_browser_hash) RETURNING * INTO a;
 RETURN jsonb_build_object('outcome','started','expires_at',a.expires_at);
END $function$;
REVOKE ALL ON FUNCTION public.extra_facebook_managed_oauth_start(text,text,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.extra_facebook_managed_oauth_start(text,text,text,text,text,text) TO service_role;

CREATE FUNCTION public.extra_facebook_managed_oauth_stage_callback(p_state_hash text, p_callback_browser_hash text, p_code_cipher text, p_callback_result text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE a public.extra_facebook_managed_oauth_attempts%rowtype;
BEGIN
 IF coalesce(p_state_hash,'') !~ '^[a-f0-9]{64}$' OR coalesce(p_callback_browser_hash,'') !~ '^[a-f0-9]{64}$' OR coalesce(p_callback_result,'') NOT IN('code','cancelled','oauth_failed') THEN RETURN jsonb_build_object('outcome','invalid'); END IF;
 IF p_callback_result='code' THEN
  IF p_code_cipher IS NULL OR char_length(p_code_cipher) NOT BETWEEN 45 AND 12000 OR p_code_cipher !~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{22}$' OR char_length(split_part(p_code_cipher,'.',3)) NOT BETWEEN 2 AND 10923 THEN RETURN jsonb_build_object('outcome','invalid'); END IF;
 ELSIF p_code_cipher IS NOT NULL THEN RETURN jsonb_build_object('outcome','invalid'); END IF;
 SELECT attempt.* INTO a FROM public.extra_facebook_managed_oauth_attempts AS attempt WHERE state_hash=p_state_hash AND callback_browser_hash=p_callback_browser_hash AND consumed_at IS NULL AND expires_at>now()
  AND expected_version=(SELECT connection.version FROM public.extra_facebook_managed_connection AS connection WHERE connection.page_id=attempt.page_id) FOR UPDATE;
 IF a.id IS NULL THEN RETURN jsonb_build_object('outcome','invalid_state'); END IF;
 IF a.callback_staged_at IS NOT NULL THEN RETURN jsonb_build_object('outcome','staged'); END IF;
 UPDATE public.extra_facebook_managed_oauth_attempts SET callback_staged_at=now(),callback_result=p_callback_result,code_cipher=p_code_cipher WHERE id=a.id;
 RETURN jsonb_build_object('outcome','staged');
END $function$;
REVOKE ALL ON FUNCTION public.extra_facebook_managed_oauth_stage_callback(text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.extra_facebook_managed_oauth_stage_callback(text,text,text,text) TO service_role;

CREATE FUNCTION public.extra_facebook_managed_oauth_consume(p_state_hash text, p_browser_hash text, p_authorized_by text, p_origin text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE a public.extra_facebook_managed_oauth_attempts%rowtype;v_code_cipher text;
BEGIN
 IF coalesce(p_state_hash,'') !~ '^[a-f0-9]{64}$' OR coalesce(p_browser_hash,'') !~ '^[a-f0-9]{64}$' OR coalesce(p_authorized_by,'') !~ '^[A-Za-z0-9_-]{1,120}$' OR p_origin IS DISTINCT FROM 'https://admin.iextra.net' THEN RETURN jsonb_build_object('outcome','invalid_state'); END IF;
 SELECT attempt.* INTO a FROM public.extra_facebook_managed_oauth_attempts AS attempt
 WHERE state_hash=p_state_hash AND browser_hash=p_browser_hash AND authorized_by=p_authorized_by AND origin=p_origin AND consumed_at IS NULL AND expires_at>now()
  AND callback_staged_at>now()-interval '2 minutes' AND callback_result IS NOT NULL
  AND expected_version=(SELECT connection.version FROM public.extra_facebook_managed_connection AS connection WHERE connection.page_id=attempt.page_id) FOR UPDATE;
 IF a.id IS NULL THEN RETURN jsonb_build_object('outcome','invalid_state'); END IF;
 v_code_cipher:=a.code_cipher;
 UPDATE public.extra_facebook_managed_oauth_attempts SET consumed_at=now(),exchange_token=gen_random_uuid(),exchange_expires_at=now()+interval '2 minutes',code_cipher=NULL WHERE id=a.id RETURNING * INTO a;
 RETURN jsonb_build_object('outcome','consumed','attempt_id',a.id,'page_id',a.page_id,'exchange_token',a.exchange_token,'expected_version',a.expected_version,'authorized_by',a.authorized_by,'exchange_expires_at',a.exchange_expires_at,'code_cipher',v_code_cipher,'callback_result',a.callback_result);
END $function$;
REVOKE ALL ON FUNCTION public.extra_facebook_managed_oauth_consume(text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.extra_facebook_managed_oauth_consume(text,text,text,text) TO service_role;

CREATE FUNCTION public.extra_facebook_managed_oauth_finish(p_attempt_id uuid, p_exchange_token uuid, p_authorized_by text, p_page_token_cipher text, p_verified_metadata jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE c public.extra_facebook_managed_connection%rowtype;a public.extra_facebook_managed_oauth_attempts%rowtype;scopes text[];v_verified timestamptz;v_expiry timestamptz;v_data_expiry timestamptz;k text;
BEGIN
 SELECT connection.* INTO c FROM public.extra_facebook_managed_connection AS connection
 JOIN public.extra_facebook_managed_oauth_attempts AS attempt ON attempt.page_id=connection.page_id
 WHERE attempt.id=p_attempt_id FOR UPDATE OF connection;
 IF c.page_id IS NULL THEN RETURN jsonb_build_object('outcome','missing_connection'); END IF;
 SELECT * INTO a FROM public.extra_facebook_managed_oauth_attempts WHERE id=p_attempt_id FOR UPDATE;
 IF a.id IS NULL OR a.page_id IS DISTINCT FROM c.page_id OR p_exchange_token IS NULL OR a.exchange_token IS DISTINCT FROM p_exchange_token OR a.consumed_at IS NULL OR a.callback_result IS DISTINCT FROM 'code' OR p_authorized_by IS DISTINCT FROM a.authorized_by OR a.origin<>'https://admin.iextra.net' THEN RETURN jsonb_build_object('outcome','invalid_exchange'); END IF;
 IF a.finished_at IS NOT NULL THEN
  IF c.version=a.result_version AND c.credential_mode='stored' AND c.page_token_cipher=p_page_token_cipher THEN RETURN jsonb_build_object('outcome','connected','version',c.version,'idempotent',true); END IF;
  RETURN jsonb_build_object('outcome','already_finished');
 END IF;
 IF a.exchange_expires_at<=now() THEN RETURN jsonb_build_object('outcome','exchange_expired'); END IF;
 IF c.version IS DISTINCT FROM a.expected_version THEN RETURN jsonb_build_object('outcome','connection_changed'); END IF;
 IF p_page_token_cipher IS NULL OR char_length(p_page_token_cipher) NOT BETWEEN 70 AND 12000 OR p_page_token_cipher !~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{22}$' OR char_length(split_part(p_page_token_cipher,'.',3)) NOT BETWEEN 27 AND 10923 THEN RETURN jsonb_build_object('outcome','invalid_cipher'); END IF;
 IF p_verified_metadata IS NULL OR jsonb_typeof(p_verified_metadata)<>'object' OR octet_length(p_verified_metadata::text)>10000 OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_verified_metadata) key WHERE key NOT IN('app_id','page_id','granted_scopes','verified_at','token_expires_at','data_access_expires_at')) THEN RETURN jsonb_build_object('outcome','invalid_metadata'); END IF;
 IF p_verified_metadata->>'app_id' IS DISTINCT FROM c.app_id OR p_verified_metadata->>'page_id' IS DISTINCT FROM c.page_id THEN RETURN jsonb_build_object('outcome','scope_mismatch'); END IF;
 IF jsonb_typeof(p_verified_metadata->'granted_scopes') IS DISTINCT FROM 'array' OR jsonb_array_length(p_verified_metadata->'granted_scopes')>40 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_verified_metadata->'granted_scopes') item WHERE jsonb_typeof(item)<>'string' OR (item#>>'{}') !~ '^[a-z][a-z0-9_]{0,79}$') THEN RETURN jsonb_build_object('outcome','invalid_metadata'); END IF;
 SELECT array_agg(DISTINCT value ORDER BY value) INTO scopes FROM jsonb_array_elements_text(p_verified_metadata->'granted_scopes');
 IF scopes IS NULL OR NOT(scopes @> ARRAY['pages_messaging','pages_read_engagement','pages_read_user_content','pages_manage_metadata','pages_show_list']) THEN RETURN jsonb_build_object('outcome','scope_missing'); END IF;
 FOR k IN SELECT unnest(ARRAY['verified_at','token_expires_at','data_access_expires_at']) LOOP
  IF p_verified_metadata->>k IS NOT NULL AND (jsonb_typeof(p_verified_metadata->k)<>'string' OR p_verified_metadata->>k !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$') THEN RETURN jsonb_build_object('outcome','invalid_metadata'); END IF;
 END LOOP;
 v_verified:=(p_verified_metadata->>'verified_at')::timestamptz;v_expiry:=(p_verified_metadata->>'token_expires_at')::timestamptz;v_data_expiry:=(p_verified_metadata->>'data_access_expires_at')::timestamptz;
 IF v_verified IS NULL OR v_verified<now()-interval '5 minutes' OR v_verified>now()+interval '1 minute' THEN RETURN jsonb_build_object('outcome','verification_stale'); END IF;
 IF (v_expiry IS NOT NULL AND v_expiry<=greatest(now(),v_verified)) OR (v_data_expiry IS NOT NULL AND v_data_expiry<=greatest(now(),v_verified)) THEN RETURN jsonb_build_object('outcome','token_expired'); END IF;
 UPDATE public.extra_facebook_managed_connection SET version=gen_random_uuid(),credential_mode='stored',page_token_cipher=p_page_token_cipher,granted_scopes=scopes,verified_at=v_verified,token_expires_at=v_expiry,data_access_expires_at=v_data_expiry,connected_by=a.authorized_by,connected_at=now(),updated_at=now()
 WHERE page_id=c.page_id AND version=a.expected_version RETURNING * INTO c;
 IF c.page_id IS NULL THEN RETURN jsonb_build_object('outcome','connection_changed'); END IF;
 INSERT INTO public.extra_messenger_ai_settings (page_id,enabled,model,question_quotes_enabled,short_followups_enabled)
 SELECT c.page_id,t.enabled,t.model,t.question_quotes_enabled AND t.question_quotes_test_psid IS NULL,t.short_followups_enabled
 FROM public.extra_messenger_ai_settings AS t WHERE t.page_id='1223940670813189'
 ON CONFLICT (page_id) DO NOTHING;
 UPDATE public.extra_facebook_managed_oauth_attempts SET finished_at=now(),result_version=c.version WHERE id=a.id;
 RETURN jsonb_build_object('outcome','connected','version',c.version);
EXCEPTION WHEN invalid_text_representation OR datetime_field_overflow OR check_violation OR numeric_value_out_of_range THEN RETURN jsonb_build_object('outcome','invalid_metadata');
END $function$;
REVOKE ALL ON FUNCTION public.extra_facebook_managed_oauth_finish(uuid,uuid,text,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.extra_facebook_managed_oauth_finish(uuid,uuid,text,text,jsonb) TO service_role;

