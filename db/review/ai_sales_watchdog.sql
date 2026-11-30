-- Additive watchdog: reports current incidents and reuses the original guarded queue.
-- Does not mark paid, issue tickets, change inventory, or contact customers itself.
ALTER TABLE public.extra_messenger_ai_jobs ADD COLUMN watchdog_messenger_only boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.extra_messenger_ai_jobs.watchdog_messenger_only IS 'Watchdog recovery sends only the verified existing ticket via Messenger; never retries an unconfirmed email.';

CREATE FUNCTION public.extra_messenger_ai_watchdog_candidates(
 p_page_id text, p_chat_id uuid DEFAULT NULL, p_limit integer DEFAULT 51, p_new_only boolean DEFAULT false)
RETURNS TABLE(issue_key text,chat_id uuid,customer_name text,order_code text,source_message_id bigint,kind text,since_at timestamptz,paused boolean,reason text,priority integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'pg_catalog','public'
AS $function$
WITH chats AS (
 SELECT c.*,s.enabled AS page_enabled
 FROM public.extra_support_chats c JOIN public.extra_messenger_ai_settings s ON s.page_id=c.messenger_page_id
 WHERE c.channel='messenger' AND c.messenger_page_id=p_page_id AND (p_chat_id IS NULL OR c.id=p_chat_id)
), orders AS (
 SELECT c.id AS cid,coalesce(c.customer_name,'Khách Messenger') AS customer_name,c.ai_admin_paused OR c.ai_mode IS DISTINCT FROM 'auto' OR NOT c.page_enabled OR c.status IS DISTINCT FROM 'open' AS paused,
 o.code,o.status,o.created_at,o.paid_at,o.email_status,o.email_sent_at,
 CASE WHEN o.status='paid' THEN public.extra_messenger_ai_paid_delivery_ready(c.id,o.code) ELSE false END AS tickets_ready,
 EXISTS(SELECT 1 FROM public.extra_messenger_ai_outbox b WHERE b.chat_id=c.id AND b.order_code=o.code
   AND b.state='sent' AND b.external_message_id IS NOT NULL AND b.sent_at IS NOT NULL AND b.purpose='ticket') AS ticket_sent,
 (EXISTS(SELECT 1 FROM public.extra_messenger_ai_outbox b WHERE b.chat_id=c.id AND b.order_code=o.code
   AND b.state='sent' AND b.external_message_id IS NOT NULL AND b.sent_at IS NOT NULL
   AND ((b.purpose='payment' AND position('https://img.vietqr.io/image/' in b.body)>0 AND position(o.code in b.body)>0)
        OR b.dedupe_key LIKE '%:payment_qr:0'))
  OR EXISTS(SELECT 1 FROM public.extra_support_messages m WHERE m.chat_id=c.id AND m.sender='staff'
    AND m.external_message_id IS NOT NULL AND m.created_at>=o.created_at
    AND position(o.code in m.body)>0 AND position('https://img.vietqr.io/image/' in m.body)>0)) AS payment_sent
 FROM chats c JOIN public.extra_messenger_ai_orders a ON a.chat_id=c.id
 JOIN public.extra_payment_orders o ON o.code=a.order_code
 WHERE NOT o.is_vip_invitation AND (
  (o.status IN ('pending','expired') AND o.created_at BETWEEN now()-interval '24 hours' AND now()-interval '3 minutes')
  OR (o.status='paid' AND o.paid_at<=now()-interval '3 minutes'
    AND (o.paid_at>=now()-interval '7 days' OR EXISTS(SELECT 1 FROM public.managed_shows sh WHERE sh.id=o.show_id AND sh.show_date>=(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date))))
), order_issues AS (
 SELECT 'watchdog:paid:'||o.code AS issue_key,o.cid AS chat_id,o.customer_name,o.code AS order_code,NULL::bigint AS source_message_id,
 'paid'::text AS kind,o.paid_at AS since_at,o.paused,
 CASE WHEN NOT o.tickets_ready THEN 'Đã xác nhận thanh toán nhưng chưa đủ bộ vé hợp lệ; cần đối soát vé.'
 ELSE 'Đã xác nhận thanh toán nhưng chưa có xác nhận giao đủ vé qua Messenger hoặc email.' END AS reason,1 AS priority
 FROM orders o WHERE o.status='paid' AND (NOT o.tickets_ready OR NOT(o.ticket_sent OR (o.email_status='sent' AND o.email_sent_at IS NOT NULL)))
 UNION ALL
 SELECT 'watchdog:qr:'||o.code,o.cid,o.customer_name,o.code,NULL::bigint,'qr',o.created_at,o.paused,
 CASE WHEN o.status='expired' THEN 'Đơn đã hết hạn nhưng chưa có xác nhận gửi QR hoặc đường dẫn thanh toán.'
 ELSE 'Đơn đã tạo quá 3 phút nhưng chưa có xác nhận gửi QR hoặc đường dẫn thanh toán.' END,2
 FROM orders o WHERE o.status IN ('pending','expired') AND NOT o.payment_sent
), waiting AS (
 SELECT 'watchdog:wait:'||c.id::text||':'||m.id::text AS issue_key,c.id AS chat_id,coalesce(c.customer_name,'Khách Messenger') AS customer_name,NULL::text AS order_code,m.id AS source_message_id,
 'wait'::text AS kind,first_message.waiting_since AS since_at,false AS paused,
 'Khách đã chờ phản hồi trên 3 phút, chưa ghi nhận tin trả lời mới.'::text AS reason,3 AS priority
 FROM chats c
 JOIN LATERAL(SELECT id,created_at FROM public.extra_support_messages WHERE chat_id=c.id AND sender='customer' ORDER BY id DESC LIMIT 1)m ON true
 LEFT JOIN LATERAL(SELECT max(id) AS id FROM public.extra_support_messages WHERE chat_id=c.id AND sender='staff')staff ON true
 JOIN LATERAL(SELECT min(created_at) AS waiting_since FROM public.extra_support_messages WHERE chat_id=c.id AND sender='customer' AND id>coalesce(staff.id,0))first_message ON true
 WHERE c.page_enabled AND c.status='open' AND c.ai_mode='auto' AND NOT c.ai_admin_paused
 AND m.id>coalesce(staff.id,0) AND (c.last_staff_at IS NULL OR c.last_staff_at<m.created_at)
 AND m.created_at BETWEEN now()-interval '24 hours' AND now()
 AND first_message.waiting_since<=now()-interval '3 minutes'
 AND NOT EXISTS(SELECT 1 FROM order_issues i WHERE i.chat_id=c.id)
), issues AS (SELECT * FROM order_issues UNION ALL SELECT * FROM waiting)
SELECT i.* FROM issues i
WHERE NOT coalesce(p_new_only,false) OR NOT EXISTS(SELECT 1 FROM public.extra_messenger_ai_outcomes e WHERE e.dedupe_key=i.issue_key)
ORDER BY i.priority,i.since_at,i.chat_id,i.issue_key LIMIT greatest(1,least(coalesce(p_limit,51),100));
$function$;

CREATE FUNCTION public.extra_messenger_ai_watchdog_run(p_page_id text,p_allow_recovery boolean DEFAULT false,p_limit integer DEFAULT 10)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path TO 'pg_catalog','public'
AS $function$
DECLARE r record; fresh record; c public.extra_support_chats%rowtype; j public.extra_messenger_ai_jobs%rowtype;
 latest_id bigint; latest_at timestamptz; current_code text; current_status text; current_reason text;
 job_key text; job_kind text; job_order text; job_source bigint; res jsonb; recovered boolean; eligible boolean;
 n_alerts integer:=0; n_recovered integer:=0; n_skipped integer:=0; n_errors integer:=0;
BEGIN
 FOR r IN SELECT * FROM public.extra_messenger_ai_watchdog_candidates(p_page_id,NULL,greatest(1,least(coalesce(p_limit,10),20)),true) LOOP
 BEGIN
  SELECT * INTO c FROM public.extra_support_chats WHERE id=r.chat_id AND messenger_page_id=p_page_id AND channel='messenger' FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN n_skipped:=n_skipped+1; CONTINUE; END IF;
  -- Recheck after acquiring the same chat lock used by enqueue/claim/send and Admin pause.
  SELECT * INTO fresh FROM public.extra_messenger_ai_watchdog_candidates(p_page_id,c.id,100,true) x WHERE x.issue_key=r.issue_key;
  IF NOT FOUND THEN n_skipped:=n_skipped+1; CONTINUE; END IF;
  recovered:=false; eligible:=false; job_key:=NULL;job_kind:=NULL;job_order:=NULL;job_source:=NULL;
  SELECT id,created_at INTO latest_id,latest_at FROM public.extra_support_messages WHERE chat_id=c.id AND sender='customer' ORDER BY id DESC LIMIT 1;
  SELECT current_order_code,status,reason INTO current_code,current_status,current_reason FROM public.extra_messenger_ai_state WHERE chat_id=c.id;
  IF coalesce(p_allow_recovery,false) AND NOT fresh.paused AND c.ai_mode='auto' AND NOT c.ai_admin_paused AND c.status='open'
   AND public.extra_messenger_ai_is_active(c.id)
   AND EXISTS(SELECT 1 FROM public.extra_messenger_ai_settings WHERE page_id=p_page_id AND enabled AND provider_checked_at IS NOT NULL AND provider_error IS NULL)
   AND c.last_customer_at>now()-interval '23 hours 55 minutes'
   AND NOT EXISTS(SELECT 1 FROM public.extra_messenger_ai_jobs WHERE chat_id=c.id AND state IN ('queued','running'))
   AND NOT EXISTS(SELECT 1 FROM public.extra_messenger_ai_outbox WHERE chat_id=c.id AND state IN ('sending','uncertain'))
   AND NOT EXISTS(SELECT 1 FROM public.extra_messenger_ai_followup_ledger WHERE chat_id=c.id AND state IN ('sending','uncertain'))
   AND NOT EXISTS(SELECT 1 FROM public.extra_messenger_ai_timeout_ledger WHERE chat_id=c.id AND state IN ('sending','uncertain'))
   AND NOT EXISTS(SELECT 1 FROM public.extra_messenger_day_before WHERE chat_id=c.id AND state='sending')
  THEN
   IF fresh.kind='wait' AND latest_id=fresh.source_message_id AND latest_at>now()-interval '15 minutes'
     AND latest_at<=now()-interval '15 seconds' AND coalesce(current_status,'in_progress') IN ('in_progress','successful')
     AND NOT EXISTS(SELECT 1 FROM public.extra_messenger_ai_orders a JOIN public.extra_payment_orders o ON o.code=a.order_code
       WHERE a.chat_id=c.id AND (a.created_at>=now()-interval '24 hours' OR o.status IN ('pending','review')))
     AND NOT EXISTS(SELECT 1 FROM public.extra_messenger_ai_jobs q JOIN public.extra_messenger_ai_outbox b ON b.job_id=q.id
       WHERE q.chat_id=c.id AND q.source_message_id=latest_id AND b.state IN ('sent','sending','uncertain'))
   THEN
    eligible:=true;job_kind:='inbound';job_source:=latest_id;job_key:='inbound:'||latest_id;
   ELSIF fresh.kind='qr' AND current_code=fresh.order_code AND coalesce(current_status,'in_progress') IN ('in_progress','awaiting_payment')
    AND latest_at>now()-interval '15 minutes' AND latest_at<=now()-interval '15 seconds'
    AND (c.last_staff_at IS NULL OR c.last_staff_at<latest_at)
    AND NOT EXISTS(SELECT 1 FROM public.extra_support_messages m WHERE m.chat_id=c.id AND m.sender='staff' AND m.id>latest_id)
    AND NOT EXISTS(SELECT 1 FROM public.extra_messenger_ai_outbox b WHERE b.chat_id=c.id AND b.order_code=fresh.order_code
     AND (b.state IN ('sent','sending','uncertain') OR position('chưa chuyển thêm hoặc đặt lại đơn' in b.body)>0))
    AND coalesce(current_reason,'') NOT LIKE '[payment_reported:%'
    AND EXISTS(SELECT 1 FROM public.extra_messenger_ai_orders a JOIN public.extra_payment_orders o ON o.code=a.order_code
     JOIN public.extra_messenger_ai_quotes q ON q.id=a.quote_id AND q.chat_id=c.id
     WHERE a.chat_id=c.id AND o.code=fresh.order_code AND o.status='pending' AND o.expires_at>now()+interval '1 minute'
     AND q.sent_at IS NULL AND q.source_message_id=latest_id
     AND NOT EXISTS(SELECT 1 FROM public.extra_messenger_ai_quotes newer WHERE newer.chat_id=c.id AND newer.created_at>q.created_at))
   THEN
    -- Original direct-checkout evidence only; the worker rechecks order, amount, QR, consent, and expiry.
    eligible:=true;job_kind:='inbound';job_source:=latest_id;job_key:='inbound:'||latest_id;
   ELSIF fresh.kind='paid' AND (current_code IS NULL OR current_code=fresh.order_code)
    AND public.extra_messenger_ai_paid_delivery_ready(c.id,fresh.order_code)
    AND NOT EXISTS(SELECT 1 FROM public.extra_messenger_ai_outcomes e WHERE e.dedupe_key='paid-delivery:'||fresh.order_code)
    AND NOT EXISTS(SELECT 1 FROM public.extra_messenger_ai_outbox b WHERE b.chat_id=c.id AND b.order_code=fresh.order_code
     AND (b.purpose='ticket' OR b.dedupe_key LIKE '%:ticket:%') AND b.state IN ('sent','sending','uncertain'))
    AND NOT EXISTS(SELECT 1 FROM public.extra_support_messages m WHERE m.chat_id=c.id AND m.sender='staff'
     AND m.created_at>=fresh.since_at AND m.staff_name IS DISTINCT FROM 'EXTRA AI')
    AND NOT EXISTS(SELECT 1 FROM public.extra_messenger_ai_orders a JOIN public.extra_messenger_ai_orders original ON original.order_code=fresh.order_code
     WHERE a.chat_id=c.id AND a.created_at>original.created_at)
   THEN
    eligible:=true;job_kind:='paid_ticket';job_order:=fresh.order_code;job_key:='paid_ticket:'||fresh.order_code;
   END IF;
   IF eligible AND job_key IS NOT NULL THEN
    -- Never create a different job for the same source/order; never increase the original retry budget.
    SELECT * INTO j FROM public.extra_messenger_ai_jobs WHERE dedupe_key=job_key FOR UPDATE;
    IF NOT FOUND THEN
     IF NOT EXISTS(SELECT 1 FROM public.extra_messenger_ai_jobs q WHERE q.chat_id=c.id AND q.kind=job_kind
       AND ((job_kind='inbound' AND q.source_message_id=job_source) OR (job_kind='paid_ticket' AND q.order_code=job_order))) THEN
      res:=public.extra_messenger_ai_enqueue(c.id,job_kind,job_key,job_source,job_order,NULL);
      IF res->>'outcome'='queued' THEN
       IF job_kind='paid_ticket' THEN UPDATE public.extra_messenger_ai_jobs SET watchdog_messenger_only=true WHERE chat_id=c.id AND dedupe_key=job_key; END IF;
       recovered:=true;
      END IF;
     END IF;
    ELSIF j.chat_id=c.id AND j.kind=job_kind AND j.source_message_id IS NOT DISTINCT FROM job_source AND j.order_code IS NOT DISTINCT FROM job_order
     AND j.state IN ('done','failed','cancelled') AND j.attempts<j.max_attempts
     AND NOT EXISTS(SELECT 1 FROM public.extra_messenger_ai_outbox b WHERE b.job_id=j.id AND b.state IN ('sent','sending','uncertain'))
     AND NOT EXISTS(SELECT 1 FROM public.extra_messenger_ai_jobs q WHERE q.chat_id=c.id AND q.kind=job_kind AND q.id<>j.id
       AND ((job_kind='inbound' AND q.source_message_id=job_source) OR (job_kind='paid_ticket' AND q.order_code=job_order)))
    THEN
     UPDATE public.extra_messenger_ai_jobs SET state='queued',available_at=now(),lease_token=NULL,lease_until=NULL,completed_at=NULL,updated_at=now(),
       watchdog_messenger_only=watchdog_messenger_only OR job_kind='paid_ticket'
     WHERE id=j.id;
     recovered:=true;
    END IF;
   END IF;
  END IF;
  -- Existing outcome/notification unique key is the one-shot recovery and alert ledger.
  -- Keep the real chat/payment state and payment-claim reason intact.
  res:=public.extra_messenger_ai_record_outcome(c.id,'needs_attention',fresh.issue_key,fresh.order_code,
    fresh.reason||CASE WHEN recovered THEN ' Đã đưa tác vụ gốc vào hàng đợi khôi phục an toàn; chưa xác nhận gửi thành công.'
      WHEN fresh.paused THEN ' AI đang tạm dừng hoặc cuộc chat đã đóng; chỉ cảnh báo Admin.'
      ELSE ' Cần kiểm tra; hệ thống không tự gửi lại khi chưa đủ bằng chứng an toàn.' END,
    'Giám sát chốt vé tự động',NULL);
  IF res->>'outcome'<>'recorded' THEN RAISE EXCEPTION 'Watchdog outcome was not recorded'; END IF;
  n_alerts:=n_alerts+1;IF recovered THEN n_recovered:=n_recovered+1;END IF;
 EXCEPTION WHEN OTHERS THEN
  -- Subtransaction rolls back any queued recovery if its alert could not be recorded.
  n_errors:=n_errors+1;
 END;
 END LOOP;
 RETURN jsonb_build_object('alerts',n_alerts,'recovered',n_recovered,'skipped',n_skipped,'errors',n_errors);
END
$function$;

REVOKE ALL ON FUNCTION public.extra_messenger_ai_watchdog_candidates(text,uuid,integer,boolean) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.extra_messenger_ai_watchdog_run(text,boolean,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.extra_messenger_ai_watchdog_candidates(text,uuid,integer,boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.extra_messenger_ai_watchdog_run(text,boolean,integer) TO service_role;
NOTIFY pgrst,'reload schema';
