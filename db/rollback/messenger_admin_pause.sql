-- Refuse to silently reactivate an owner-paused conversation on rollback.
DO $guard$
BEGIN
 IF EXISTS(SELECT 1 FROM public.extra_support_chats WHERE ai_admin_paused) THEN
  RAISE EXCEPTION 'Active Admin pauses exist; keep database fix or explicitly resolve them before rollback';
 END IF;
END
$guard$;

CREATE OR REPLACE FUNCTION public.extra_day_before_claim(p_page text, p_chat uuid, p_show text, p_expected jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare candidate record;
begin
 select * into candidate from extra_day_before_due(p_page,p_chat,p_show);
 if not found or to_jsonb(candidate)<>p_expected then return false; end if;
 insert into extra_messenger_day_before(page_id,recipient,show_id,chat_id,kind)
 values(p_page,candidate.recipient,p_show,p_chat,candidate.kind) on conflict do nothing;
 return found;
end; $function$
;

CREATE OR REPLACE FUNCTION public.extra_messenger_ai_keep_auto()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF NEW.channel='messenger' AND (
    NEW.ai_mode='auto' OR EXISTS(
      SELECT 1 FROM public.extra_messenger_ai_settings s
      WHERE s.page_id=NEW.messenger_page_id AND s.enabled
    )
  ) THEN
    NEW.ai_mode:='auto';
    NEW.ai_started_at:=COALESCE(NEW.ai_started_at,clock_timestamp());
    NEW.assigned_staff_id:=NULL;
    NEW.assigned_at:=NULL;
  END IF;
  RETURN NEW;
END
$function$
;

CREATE OR REPLACE FUNCTION public.extra_messenger_ai_set_mode(p_chat_id uuid, p_mode text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
 c public.extra_support_chats%rowtype;
 v_source bigint;
 v_queue jsonb;
BEGIN
 IF p_mode IS NULL OR p_mode NOT IN ('auto','manual') THEN RETURN jsonb_build_object('outcome','invalid'); END IF;
 SELECT * INTO c FROM public.extra_support_chats WHERE id=p_chat_id FOR UPDATE;
 IF NOT FOUND OR c.channel <> 'messenger' THEN RETURN jsonb_build_object('outcome','not_found'); END IF;
 IF p_mode='manual' THEN
   IF EXISTS(SELECT 1 FROM public.extra_messenger_ai_settings s WHERE s.page_id=c.messenger_page_id AND s.enabled) THEN
     RETURN jsonb_build_object('outcome','blocked','mode','auto','reason','ai_only','in_flight',EXISTS(SELECT 1 FROM public.extra_messenger_ai_outbox WHERE chat_id=p_chat_id AND state='sending'));
   END IF;
   UPDATE public.extra_support_chats SET ai_mode='manual',updated_at=now() WHERE id=p_chat_id AND ai_mode IS DISTINCT FROM 'manual';
   UPDATE public.extra_messenger_ai_jobs SET state='cancelled',lease_token=NULL,lease_until=NULL,completed_at=now(),updated_at=now(),last_error='Chuyển cho nhân viên Sale; không tự trả lời tiếp.' WHERE chat_id=p_chat_id AND kind='inbound' AND state IN ('queued','running');
   RETURN jsonb_build_object('outcome','updated','mode','manual','in_flight',EXISTS(SELECT 1 FROM public.extra_messenger_ai_outbox WHERE chat_id=p_chat_id AND state='sending'));
 END IF;
 UPDATE public.extra_support_chats SET ai_mode='auto',ai_started_at=COALESCE(ai_started_at,clock_timestamp()),assigned_staff_id=NULL,assigned_at=NULL WHERE id=p_chat_id;
 IF c.ai_mode='manual' THEN
   UPDATE public.extra_messenger_ai_state SET status='in_progress',reason=NULL,updated_at=now() WHERE chat_id=p_chat_id AND status='needs_attention';
 END IF;
 IF c.status='open' AND c.last_customer_at>now()-interval '24 hours' AND c.last_customer_at>COALESCE(c.last_staff_at,'epoch'::timestamptz) THEN
   SELECT max(id) INTO v_source FROM public.extra_support_messages WHERE chat_id=p_chat_id AND sender='customer';
   IF v_source IS NOT NULL THEN
     v_queue:=public.extra_messenger_ai_enqueue(p_chat_id,'inbound','inbound:'||v_source,v_source);
   END IF;
 END IF;
 RETURN jsonb_build_object('outcome','updated','mode','auto','queue',v_queue,'in_flight',EXISTS(SELECT 1 FROM public.extra_messenger_ai_outbox WHERE chat_id=p_chat_id AND state='sending'));
END
$function$
;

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
 and c.ai_mode='manual' and c.status='open'
 and not exists(select 1 from public.extra_messenger_ai_state st where st.chat_id=c.id and st.status='needs_attention') and c.messenger_psid ~ '^[0-9]{5,80}$'
 and c.last_customer_at between now()-interval '23 hours 55 minutes' and now()
 and latest.created_at between now()-interval '23 hours 55 minutes' and now()
 and c.last_customer_at>coalesce(c.last_staff_at,'epoch'::timestamptz)
 and greatest(first_message.created_at,coalesce(c.assigned_at,first_message.created_at))<=now()-interval '3 minutes'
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
 if c.channel<>'messenger' or c.messenger_page_id is distinct from p_page_id or c.ai_mode<>'manual' or c.status<>'open'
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
 if not found or greatest(first_at,coalesce(c.assigned_at,first_at))>now()-interval '3 minutes' then return jsonb_build_object('outcome','stale');end if;
 return jsonb_build_object('outcome','ok','psid',c.messenger_psid,'show_id',c.show_id);
end $function$
;

DROP FUNCTION public.extra_messenger_ai_admin_set_mode(text,uuid,text);
ALTER TABLE public.extra_support_chats DROP COLUMN ai_admin_paused;

