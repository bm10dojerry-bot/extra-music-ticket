-- Prevent a real but invalid/previously paid booking code from being
-- auto-reassigned to another customer's order with the same amount.
CREATE OR REPLACE FUNCTION public.extra_confirm_payment_smart(p_tx bigint, p_code text, p_amount bigint, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_order public.extra_payment_orders%ROWTYPE;
  v_existing public.extra_payment_events%ROWTYPE;
  v_tx_at timestamptz := now();
  v_bank_time text := coalesce(p_payload->>'transactionDate', '');
  v_candidate text := '';
  v_candidate_count integer := 0;
  v_result text := 'unmatched';
  v_match text := '';
  v_how text := 'none';
BEGIN
  IF p_tx IS NULL OR p_tx <= 0 OR p_amount IS NULL OR p_amount <= 0
     OR coalesce(p_payload->>'transferType','') <> 'in'
     OR p_payload IS NULL THEN
    RAISE EXCEPTION 'Invalid incoming bank transfer';
  END IF;

  -- Serialize all transfers of the same amount, including webhook retries.
  PERFORM pg_advisory_xact_lock(76941, hashtext(p_amount::text));

  SELECT * INTO v_existing
  FROM public.extra_payment_events
  WHERE transaction_id = p_tx
  FOR UPDATE;
  IF FOUND THEN
    RETURN jsonb_build_object(
      'outcome', v_existing.outcome,
      'order_code', CASE WHEN v_existing.outcome = 'paid' THEN coalesce(v_existing.order_code,'') ELSE '' END,
      'matched_by', 'replay'
    );
  END IF;

  -- SePay's transactionDate is local bank time (Vietnam). Use it rather than
  -- webhook arrival time so a delayed notification cannot unfairly expire a paid booking.
  IF v_bank_time ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}$' THEN
    BEGIN
      v_tx_at := v_bank_time::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh';
    EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN
      v_tx_at := now();
    END;
  END IF;
  IF v_tx_at > now() + interval '5 minutes'
     OR v_tx_at < now() - interval '7 days' THEN
    v_tx_at := now();
  END IF;

  -- Fast path: exact code, exact amount, and the transfer falls within
  -- the 15-minute holding window (using time recorded by the bank).
  IF coalesce(p_code,'') ~ '^EX[0-9A-F]{16}$' THEN
    -- Known, already-paid or wrong-amount codes must not be reassigned.
    IF EXISTS (
      SELECT 1 FROM public.extra_payment_orders k
      WHERE k.code = p_code
        AND (k.status <> 'pending'
          OR k.amount_vnd <> p_amount
          OR k.is_vip_invitation = true
          OR v_tx_at NOT BETWEEN k.created_at AND k.expires_at)
    ) THEN
      v_result := 'code_conflict_review';
    END IF;
    SELECT * INTO v_order
    FROM public.extra_payment_orders
    WHERE code = p_code
      AND status = 'pending'
      AND is_vip_invitation = false
      AND amount_vnd = p_amount
      AND v_tx_at BETWEEN created_at AND expires_at
    FOR UPDATE;
    IF FOUND THEN
      v_how := 'order_code';
    END IF;
  END IF;

  -- A late transfer needs an exact order, original amount and an open performance.
  -- The shared show lock and all four stock checks below still apply.
  IF v_order.id IS NULL AND v_result='code_conflict_review' THEN
    SELECT o.* INTO v_order FROM public.extra_payment_orders o
    JOIN public.managed_shows s ON s.id=o.show_id AND s.venue_id=o.venue_id
    WHERE o.code=p_code AND o.amount_vnd=p_amount AND NOT o.is_vip_invitation
      AND o.status IN ('pending','expired') AND o.sepay_transaction_id IS NULL
      AND v_tx_at>=o.created_at AND now()>=o.expires_at
      AND s.status='announced' AND (s.show_date+s.show_time::time) AT TIME ZONE 'Asia/Ho_Chi_Minh'>now()
      AND NOT EXISTS (SELECT 1 FROM public.extra_payment_events e WHERE e.order_code=o.code AND e.outcome<>'unmatched')
    FOR UPDATE OF o;
    IF FOUND THEN v_how:='late_order_code'; END IF;
  END IF;

  -- Fallback for missing/typoed transfer content. Never match by amount alone:
  -- require a UNIQUE still-pending order active at the actual bank transfer time.
  IF v_order.id IS NULL AND v_result <> 'code_conflict_review' AND (SELECT count(DISTINCT hit[1]) FROM regexp_matches(upper(coalesce(p_payload->>'content','')), 'EX[0-9A-F]{16}', 'g') hit)<=1 THEN
    SELECT count(*), min(code) INTO v_candidate_count, v_candidate
    FROM (
      SELECT code
      FROM public.extra_payment_orders
      WHERE status = 'pending'
        AND is_vip_invitation = false
        AND amount_vnd = p_amount
        AND v_tx_at BETWEEN created_at AND expires_at
      LIMIT 2
    ) candidates;

    IF v_candidate_count = 1 THEN
      SELECT * INTO v_order
      FROM public.extra_payment_orders
      WHERE code = v_candidate AND status = 'pending'
        AND amount_vnd = p_amount
        AND v_tx_at BETWEEN created_at AND expires_at
      FOR UPDATE;
      IF FOUND THEN v_how := 'unique_amount_time'; END IF;
    ELSIF v_candidate_count > 1 THEN
      v_result := 'ambiguous_review';
    ELSE
      v_result := 'unmatched';
    END IF;
  END IF;

  IF v_order.id IS NOT NULL THEN
    -- Matches the advisory lock used by the booking/reservation RPC.
    PERFORM pg_advisory_xact_lock(hashtext(v_order.show_id));

    IF EXISTS (
      SELECT 1 FROM public.extra_payment_orders e
      WHERE e.id <> v_order.id AND e.show_id = v_order.show_id
        AND (e.status = 'paid' OR (e.status = 'pending' AND e.expires_at > now()))
        AND e.seats && v_order.seats
    ) OR EXISTS (
      SELECT 1 FROM public.ticket_sales t
      WHERE t.show_id = v_order.show_id AND t.payment_verified = true
        AND t.seats && v_order.seats
    ) OR EXISTS (
      SELECT 1 FROM public.extra_tickets t
      WHERE t.show_id = v_order.show_id AND t.seat_id = ANY(v_order.seats)
    ) OR EXISTS (
      SELECT 1 FROM public.extra_show_blocked_seats b
      WHERE b.show_id = v_order.show_id AND b.seat_id = ANY(v_order.seats)
    ) THEN
      v_result := 'seat_conflict_review';
    ELSE
      UPDATE public.extra_payment_orders
      SET status = 'paid',
          paid_at = v_tx_at,
          sepay_transaction_id = p_tx
      WHERE id=v_order.id AND (status='pending' OR (v_how='late_order_code' AND status='expired'));
      IF NOT FOUND THEN RAISE EXCEPTION 'Order changed during payment confirmation'; END IF;

      PERFORM public.extra_issue_paid_tickets(v_order.code);
      v_result := 'paid';
      v_match := v_order.code;
    END IF;
  END IF;

  INSERT INTO public.extra_payment_events(
    transaction_id, order_code, amount_vnd, payload, outcome
  ) VALUES (
    p_tx,
    CASE WHEN v_result = 'paid' THEN v_match ELSE coalesce(p_code,'') END,
    p_amount,
    p_payload,
    v_result
  );

  RETURN jsonb_build_object(
    'outcome', v_result,
    'order_code', v_match,
    'matched_by', CASE WHEN v_result = 'paid' THEN v_how ELSE 'none' END
  );
END;
$function$
;
REVOKE ALL ON FUNCTION public.extra_confirm_payment_smart(bigint,text,bigint,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.extra_confirm_payment_smart(bigint,text,bigint,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.extra_messenger_ai_timeout_due(p_page_id text, p_chat_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(chat_id uuid, customer_message_id bigint, first_waiting_id bigint, waiting_since timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
 select c.id,latest.id,first_message.id,greatest(first_message.created_at,coalesce(c.assigned_at,first_message.created_at))
 from public.extra_support_chats c
 join public.extra_messenger_ai_settings s on s.page_id=c.messenger_page_id and s.enabled and s.provider_checked_at is not null and s.provider_error is null
 join lateral(select m.id,m.created_at from public.extra_support_messages m where m.chat_id=c.id and m.sender='customer' order by id desc limit 1)latest on true
 join lateral(select m.id,m.created_at from public.extra_support_messages m where m.chat_id=c.id and m.sender='customer' and m.id>coalesce((select max(t.id) from public.extra_support_messages t where t.chat_id=c.id and t.sender='staff'),0) order by m.id limit 1)first_message on true
 where c.channel='messenger' and c.messenger_page_id=p_page_id and (p_chat_id is null or c.id=p_chat_id)
 and c.ai_mode='manual' and c.status='open' and NOT c.ai_admin_paused
 and not exists(select 1 from public.extra_messenger_ai_state st where st.chat_id=c.id and st.status='needs_attention') and c.messenger_psid ~ '^[0-9]{5,80}$'
 and c.last_customer_at between now()-interval '23 hours 55 minutes' and now()
 and latest.created_at between now()-interval '23 hours 55 minutes' and now()
 and c.last_customer_at>coalesce(c.last_staff_at,'epoch'::timestamptz)
 and greatest(first_message.created_at,coalesce(c.assigned_at,first_message.created_at))<=now()-interval '5 minutes'
 and first_message.id<=latest.id
 and not exists(select 1 from public.extra_messenger_ai_jobs j where j.chat_id=c.id and j.state in ('queued','running'))
 and not exists(select 1 from public.extra_messenger_ai_outbox o where o.chat_id=c.id and o.state in ('sending','uncertain'))
 and not exists(select 1 from public.extra_messenger_ai_followup_ledger f where f.chat_id=c.id and f.state in ('sending','uncertain'))
 and not exists(select 1 from public.extra_messenger_ai_timeout_ledger l where l.chat_id=c.id and (l.customer_message_id=latest.id or (l.first_waiting_id=first_message.id and l.state<>'skipped') or l.state in ('sending','uncertain')))
 order by greatest(first_message.created_at,coalesce(c.assigned_at,first_message.created_at)),c.id;
$function$
;

CREATE OR REPLACE FUNCTION public.extra_messenger_ai_timeout_verify(p_id uuid, p_claim_token uuid, p_page_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare l public.extra_messenger_ai_timeout_ledger%rowtype;c public.extra_support_chats%rowtype;cid uuid;first_at timestamptz;
begin
 if not exists(select 1 from public.extra_messenger_ai_timeout_control where singleton and enabled) then return jsonb_build_object('outcome','disabled');end if;
 select chat_id into cid from public.extra_messenger_ai_timeout_ledger where id=p_id;
 if not found then return jsonb_build_object('outcome','stale');end if;
 select * into c from public.extra_support_chats where id=cid for update;
 if not found then return jsonb_build_object('outcome','stale');end if;
 select * into l from public.extra_messenger_ai_timeout_ledger where id=p_id for update;
 if l.state<>'sending' or l.claim_token is distinct from p_claim_token or l.created_at<now()-interval '90 seconds' then return jsonb_build_object('outcome','stale');end if;
 if c.ai_admin_paused or c.channel<>'messenger' or c.messenger_page_id is distinct from p_page_id or c.ai_mode<>'manual' or c.status<>'open'
 or exists(select 1 from public.extra_messenger_ai_state st where st.chat_id=c.id and st.status='needs_attention')
 or c.messenger_psid is null or c.messenger_psid !~ '^[0-9]{5,80}$'
 or c.last_customer_at is null or c.last_customer_at not between now()-interval '23 hours 55 minutes' and now()
 or c.last_customer_at<=coalesce(c.last_staff_at,'epoch'::timestamptz)
 or not exists(select 1 from public.extra_messenger_ai_settings s where s.page_id=p_page_id and s.enabled and s.provider_checked_at is not null and s.provider_error is null)
 or exists(select 1 from public.extra_messenger_ai_jobs j where j.chat_id=c.id and j.state in ('queued','running'))
 or exists(select 1 from public.extra_messenger_ai_outbox o where o.chat_id=c.id and o.state in ('sending','uncertain'))
 or exists(select 1 from public.extra_messenger_ai_followup_ledger f where f.chat_id=c.id and f.state in ('sending','uncertain'))
 then return jsonb_build_object('outcome','stale');end if;
 if l.customer_message_id is distinct from (select max(m.id) from public.extra_support_messages m where m.chat_id=c.id and m.sender='customer')
 or exists(select 1 from public.extra_support_messages m where m.chat_id=c.id and m.sender='staff' and m.id>=l.first_waiting_id)
 then return jsonb_build_object('outcome','stale');end if;
 select created_at into first_at from public.extra_support_messages where chat_id=c.id and id=l.first_waiting_id and sender='customer';
 if not found or greatest(first_at,coalesce(c.assigned_at,first_at))>now()-interval '5 minutes' then return jsonb_build_object('outcome','stale');end if;
 return jsonb_build_object('outcome','ok','psid',c.messenger_psid,'show_id',c.show_id);
end $function$
;


ALTER TABLE public.extra_support_chats ADD COLUMN ai_sale_return_at timestamptz;
CREATE FUNCTION public.extra_sale_clear_return() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.ai_sale_return_at:=NULL; RETURN NEW; END $$;
CREATE TRIGGER extra_sale_clear_return BEFORE UPDATE OF ai_admin_paused ON public.extra_support_chats
FOR EACH ROW EXECUTE FUNCTION public.extra_sale_clear_return();

-- Queue a financial exception and assign only the conversation linked to the order.
CREATE FUNCTION public.extra_sale_assign_review(p_chat uuid,p_code text,p_reason text,p_key text)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE c public.extra_support_chats%rowtype; detail text; latest text;
BEGIN
 SELECT * INTO c FROM public.extra_support_chats WHERE id=p_chat AND channel='messenger' FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT left(body,240) INTO latest FROM public.extra_support_messages WHERE chat_id=c.id AND sender='customer' ORDER BY id DESC LIMIT 1;
 SELECT format('Đơn %s · Ghế %s · %s đ · Trạng thái đơn %s.',o.code,array_to_string(o.seats,', '),o.amount_vnd,o.status)
 INTO detail FROM public.extra_payment_orders o JOIN public.extra_messenger_ai_orders a ON a.order_code=o.code
 WHERE a.chat_id=c.id AND o.code=p_code;
 IF p_code IS NOT NULL AND detail IS NULL THEN RAISE EXCEPTION 'Order ownership mismatch'; END IF;
 PERFORM public.extra_messenger_ai_admin_set_mode(c.messenger_page_id,c.id,'manual');
 UPDATE public.extra_support_chats SET assigned_staff_id=(SELECT id FROM public.staff_accounts
 WHERE id='950a4702-aa77-4ba8-9845-fbf4ad09ab05' AND active AND role='sale'),assigned_at=now() WHERE id=c.id;
 INSERT INTO public.extra_messenger_ai_state(chat_id,status,reason,summary,current_order_code)
 VALUES(c.id,'needs_attention',left(p_reason,900),left(concat_ws(' ',detail,latest),1100),p_code)
 ON CONFLICT(chat_id) DO UPDATE SET status='needs_attention',reason=excluded.reason,summary=excluded.summary,current_order_code=excluded.current_order_code,updated_at=now();
 PERFORM public.extra_messenger_ai_record_outcome(c.id,'needs_attention',p_key,p_code,p_reason,left(concat_ws(' ',detail,latest),1100),NULL);
END $$;
REVOKE ALL ON FUNCTION public.extra_sale_assign_review(uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.extra_sale_assign_review(uuid,text,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.extra_messenger_ai_handoff(p_job_id uuid,p_lease_token uuid,p_summary text,p_reason text,p_order_code text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE g jsonb; code text;
BEGIN
 g:=public.extra_messenger_ai_guard(p_job_id,p_lease_token);
 IF g->>'outcome' IS DISTINCT FROM 'ok' THEN RETURN g; END IF;
 IF g->>'kind' IS DISTINCT FROM 'inbound' OR nullif(trim(p_reason),'') IS NULL THEN RETURN jsonb_build_object('outcome','invalid'); END IF;
 SELECT coalesce(p_order_code,s.current_order_code) INTO code FROM public.extra_messenger_ai_state s WHERE s.chat_id=(g->>'chat_id')::uuid;
 PERFORM public.extra_sale_assign_review((g->>'chat_id')::uuid,coalesce(code,p_order_code),concat_ws(' ',p_reason,p_summary),'handoff:'||p_job_id);
 IF code IS NULL AND p_order_code IS NULL AND p_reason NOT ILIKE ALL(ARRAY['%ghế%','%tiền%','%thanh toán%','%đơn%','%giao dịch%']) THEN
  UPDATE public.extra_support_chats SET ai_sale_return_at=now()+interval '5 minutes' WHERE id=(g->>'chat_id')::uuid;
 END IF;
 RETURN jsonb_build_object('outcome','updated','mode','manual');
END $$;

ALTER TABLE public.extra_payment_orders ADD COLUMN email_retry_at timestamptz, ADD COLUMN email_failures integer NOT NULL DEFAULT 0;
CREATE FUNCTION public.extra_ticket_email_failure(p_code text) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE n integer; cid uuid;
BEGIN
 UPDATE public.extra_payment_orders SET email_status='queued',email_claimed_at=NULL,email_failures=email_failures+1,
 email_retry_at=CASE WHEN email_failures<2 THEN now()+interval '2 minutes'*(email_failures+1) END
 WHERE code=p_code AND email_status='sending' RETURNING email_failures INTO n;
 IF n=3 THEN
 SELECT chat_id INTO cid FROM public.extra_messenger_ai_orders WHERE order_code=p_code;
 IF FOUND THEN PERFORM public.extra_sale_assign_review(cid,p_code,'Email vé gửi lỗi ba lần. Kiểm tra email và gửi lại vé đã cấp.','ticket-email:'||p_code); END IF;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.extra_ticket_email_failure(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.extra_ticket_email_failure(text) TO service_role;

CREATE TABLE public.extra_sale_transfer_notices(
 tx bigint PRIMARY KEY REFERENCES public.extra_payment_events(transaction_id),order_code text NOT NULL,
 retry_at timestamptz DEFAULT now(),attempts integer NOT NULL DEFAULT 0,sent_at timestamptz
);
ALTER TABLE public.extra_sale_transfer_notices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.extra_sale_transfer_notices FROM PUBLIC,anon,authenticated;
GRANT SELECT,UPDATE,INSERT ON public.extra_sale_transfer_notices TO service_role;
CREATE FUNCTION public.extra_sale_review_transfer() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE cid uuid;
BEGIN
 IF NEW.outcome IN ('code_conflict_review','seat_conflict_review') AND EXISTS(SELECT 1 FROM public.extra_payment_orders WHERE code=NEW.order_code AND status<>'paid') THEN
  SELECT chat_id INTO cid FROM public.extra_messenger_ai_orders WHERE order_code=NEW.order_code;
  IF FOUND THEN
   PERFORM public.extra_sale_assign_review(cid,NEW.order_code,'Đã ghi nhận chuyển khoản; cần đối soát tiền và ghế trước khi xuất vé.','bank-review:'||NEW.transaction_id);
   IF EXISTS(SELECT 1 FROM public.extra_payment_orders WHERE code=NEW.order_code AND amount_vnd=NEW.amount_vnd) THEN
    INSERT INTO public.extra_sale_transfer_notices(tx,order_code) VALUES(NEW.transaction_id,NEW.order_code);
   END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.extra_sale_review_transfer() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER extra_sale_review_transfer AFTER INSERT ON public.extra_payment_events FOR EACH ROW EXECUTE FUNCTION public.extra_sale_review_transfer();

CREATE FUNCTION public.extra_sale_resume_unanswered() RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE c public.extra_support_chats%rowtype;
BEGIN
 FOR c IN SELECT * FROM public.extra_support_chats WHERE ai_sale_return_at<=now() AND ai_admin_paused AND ai_mode='manual' AND status='open'
 ORDER BY ai_sale_return_at LIMIT 20 FOR UPDATE SKIP LOCKED LOOP
  UPDATE public.extra_support_chats SET ai_sale_return_at=NULL WHERE id=c.id;
  IF EXISTS(SELECT 1 FROM public.extra_support_messages WHERE chat_id=c.id AND sender='staff' AND staff_name IS DISTINCT FROM 'EXTRA AI' AND created_at>=c.assigned_at) THEN CONTINUE; END IF;
  IF EXISTS(SELECT 1 FROM public.extra_messenger_ai_state WHERE chat_id=c.id AND current_order_code IS NOT NULL) THEN CONTINUE; END IF;
  PERFORM public.extra_messenger_ai_admin_set_mode(c.messenger_page_id,c.id,'auto');
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.extra_sale_resume_unanswered() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.extra_sale_resume_unanswered() TO service_role;

-- AI quotes already contain verified child seat IDs. Preserve these on the
-- issued order so the payment recap, ticket email and gate use identical fares.
CREATE FUNCTION public.extra_sale_apply_child_fares(p_code text,p_quote uuid,p_chat uuid)
RETURNS void LANGUAGE sql SET search_path=pg_catalog,public AS $$
 UPDATE public.extra_payment_orders o SET commission_lines=(
  SELECT jsonb_agg(line || jsonb_build_object('fareType',CASE WHEN (q.quote->'childSeats') ? (line->>'seat') THEN 'child' ELSE 'adult' END) ORDER BY ord)
  FROM jsonb_array_elements(o.commission_lines) WITH ORDINALITY x(line,ord)
 )
 FROM public.extra_messenger_ai_quotes q
 WHERE q.id=p_quote AND q.chat_id=p_chat AND o.code=p_code AND q.quote->>'showId'=o.show_id
 AND jsonb_array_length(coalesce(q.quote->'childSeats','[]'))>0 AND jsonb_typeof(o.commission_lines)='array'
 AND o.seats @> ARRAY(SELECT jsonb_array_elements_text(q.quote->'childSeats'))
 AND o.seats <@ ARRAY(SELECT jsonb_array_elements_text(q.quote->'seats') UNION ALL SELECT jsonb_array_elements_text(q.quote->'giftSeats'));
$$;
REVOKE ALL ON FUNCTION public.extra_sale_apply_child_fares(text,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.extra_sale_apply_child_fares(text,uuid,uuid) TO service_role;
CREATE FUNCTION public.extra_sale_link_fares() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 PERFORM public.extra_sale_apply_child_fares(NEW.order_code,NEW.quote_id,NEW.chat_id);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.extra_sale_link_fares() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER extra_sale_link_fares AFTER INSERT ON public.extra_messenger_ai_orders FOR EACH ROW EXECUTE FUNCTION public.extra_sale_link_fares();
SELECT public.extra_sale_apply_child_fares(a.order_code,a.quote_id,a.chat_id)
FROM public.extra_messenger_ai_orders a JOIN public.extra_messenger_ai_quotes q ON q.id=a.quote_id
WHERE jsonb_array_length(coalesce(q.quote->'childSeats','[]'))>0;
