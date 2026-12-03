set local lock_timeout = '3s';
alter table public.extra_support_chats add column if not exists web_faq_hold_until timestamptz;

create or replace function public.extra_web_receive(p_chat_id uuid,p_body text,p_source text,p_hold boolean,p_human boolean)
returns boolean language plpgsql security invoker set search_path=pg_catalog,public as $$
declare c public.extra_support_chats%rowtype; t timestamptz:=clock_timestamp(); hold boolean:=false;
begin
 if p_body is null or length(trim(p_body)) not between 2 and 1200 then return false; end if;
 if p_source is not null and p_source <> 'unresolved' and p_source !~ '^show:[a-z0-9-]{3,100}$' then return false; end if;
 perform pg_advisory_xact_lock(48723,8015);
 select * into c from public.extra_support_chats where id=p_chat_id for update;
 if not found or c.channel <> 'website' or c.last_customer_at > t-interval '3500 milliseconds' then return false; end if;
 if (select count(*) from public.extra_support_messages where chat_id=p_chat_id and sender='customer' and created_at>t-interval '1 day')>=80 then return false; end if;
 hold:=coalesce(p_hold,false) and not coalesce(p_human,false) and c.ai_mode='auto' and not c.ai_admin_paused and c.assigned_staff_id is null and not exists (
 select 1 from public.extra_support_messages where chat_id=p_chat_id and sender='staff' and coalesce(staff_name,'')<>'EXTRA AI');
 insert into public.extra_support_messages(chat_id,sender,body,created_at) values(c.id,'customer',trim(p_body),t);
 update public.extra_support_chats set status='open', last_customer_at=t, updated_at=t,
 assigned_staff_id=case when c.status='closed' then null else c.assigned_staff_id end,
 assigned_at=case when c.status='closed' then null else c.assigned_at end,
 web_source_context=coalesce(p_source,web_source_context),
 web_faq_hold_until=case when hold then t+interval '3 minutes' end,
 ai_mode=case when p_human then 'manual' else ai_mode end where id=c.id;
 if not hold and (c.status='closed' or c.assigned_staff_id is null) then
  begin
   perform public.extra_support_assign_chat(c.id);
  exception when others then
   raise warning 'Website chat saved; staff assignment deferred';
  end;
 end if;
 return true;
end $$;
revoke all on function public.extra_web_receive(uuid,text,text,boolean,boolean) from public,anon,authenticated;
grant execute on function public.extra_web_receive(uuid,text,text,boolean,boolean) to service_role;
CREATE OR REPLACE FUNCTION public.extra_support_assign_chat(p_chat_id uuid, p_target_sale_id uuid DEFAULT NULL::uuid, p_exclude_sale_id uuid DEFAULT NULL::uuid, p_release boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE v_current uuid;v_status text;v_target uuid;v_assigned integer;
BEGIN
 PERFORM pg_advisory_xact_lock(48723,8015);
 SELECT assigned_staff_id,status INTO v_current,v_status FROM public.extra_support_chats WHERE id=p_chat_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('outcome','not_found'); END IF;
 IF p_release THEN UPDATE public.extra_support_chats SET assigned_staff_id=NULL,assigned_at=NULL,updated_at=now() WHERE id=p_chat_id; RETURN jsonb_build_object('outcome','released'); END IF;
 IF p_target_sale_id is null and exists(select 1 from public.extra_support_chats c where c.id=p_chat_id and c.channel='website' and c.status='open' and c.ai_mode='auto' and not c.ai_admin_paused and c.assigned_staff_id is null and (c.web_faq_hold_until>now() or (c.web_faq_hold_until is not null and c.last_staff_at>=c.last_customer_at) or (c.last_customer_at is null and c.created_at>now()-interval '10 seconds'))) then return jsonb_build_object('outcome','web_faq'); end if;
 IF public.extra_messenger_ai_is_active(p_chat_id) THEN RETURN jsonb_build_object('outcome','ai_managed'); END IF;
 IF v_status<>'open' THEN RETURN jsonb_build_object('outcome','closed'); END IF;
 IF p_target_sale_id IS NULL AND v_current IS NOT NULL AND (p_exclude_sale_id IS NULL OR v_current<>p_exclude_sale_id) AND EXISTS(SELECT 1 FROM public.staff_accounts WHERE id=v_current AND active AND role='sale') THEN RETURN jsonb_build_object('outcome','already_assigned','staff_id',v_current); END IF;
 IF p_target_sale_id IS NOT NULL THEN
  IF NOT EXISTS(SELECT 1 FROM public.staff_accounts WHERE id=p_target_sale_id AND active AND role='sale') THEN RETURN jsonb_build_object('outcome','invalid_target'); END IF;
  SELECT count(*) INTO v_assigned FROM public.extra_support_chats WHERE assigned_staff_id=p_target_sale_id AND status='open' AND id<>p_chat_id;
  IF v_assigned>=8 THEN RETURN jsonb_build_object('outcome','full','max',8); END IF;v_target:=p_target_sale_id;
 ELSE
  SELECT s.id INTO v_target FROM public.staff_accounts s CROSS JOIN LATERAL(SELECT count(*) AS count_open FROM public.extra_support_chats c WHERE c.assigned_staff_id=s.id AND c.status='open' AND c.id<>p_chat_id) load
  WHERE s.role='sale' AND s.active AND (p_exclude_sale_id IS NULL OR s.id<>p_exclude_sale_id) AND load.count_open<8
  ORDER BY load.count_open,COALESCE((SELECT max(c2.assigned_at) FROM public.extra_support_chats c2 WHERE c2.assigned_staff_id=s.id),'epoch'::timestamptz),s.created_at,s.id LIMIT 1;
  IF v_target IS NULL THEN RETURN jsonb_build_object('outcome','no_capacity','max',8); END IF;
 END IF;
 UPDATE public.extra_support_chats SET assigned_staff_id=v_target,assigned_at=now(),updated_at=now() WHERE id=p_chat_id;
 RETURN jsonb_build_object('outcome','assigned','staff_id',v_target,'max',8);
END
$function$
;
CREATE OR REPLACE FUNCTION public.extra_support_dispatch_queue(p_limit integer DEFAULT 64)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE v_chat uuid;v_result jsonb;v_assigned integer:=0;
BEGIN
 PERFORM pg_advisory_xact_lock(48723,8015);
 FOR v_chat IN SELECT id FROM public.extra_support_chats c WHERE status='open' AND assigned_staff_id IS NULL AND NOT public.extra_messenger_ai_is_active(id) and not coalesce((c.channel='website' and c.status='open' and c.ai_mode='auto' and not c.ai_admin_paused and c.assigned_staff_id is null and (coalesce(c.web_faq_hold_until>now(),false) or (c.web_faq_hold_until is not null and c.last_staff_at>=c.last_customer_at) or (c.last_customer_at is null and c.created_at>now()-interval '10 seconds'))),false)
 ORDER BY created_at,id LIMIT GREATEST(0,LEAST(COALESCE(p_limit,64),128)) LOOP
  v_result:=public.extra_support_assign_chat(v_chat);
  IF v_result->>'outcome'='assigned' THEN v_assigned:=v_assigned+1; ELSIF v_result->>'outcome'='no_capacity' THEN EXIT; END IF;
 END LOOP;
 RETURN jsonb_build_object('assigned',v_assigned);
END
$function$
;
CREATE OR REPLACE FUNCTION public.extra_web_faq_due(p_limit integer DEFAULT 12)
 RETURNS TABLE(chat_id uuid, show_id text, web_source_context text, customer_message_id bigint)
 LANGUAGE sql
 SET search_path TO 'public', 'pg_temp'
AS $function$
 select c.id,c.show_id,c.web_source_context,m.id
 from public.extra_support_chats c
 cross join lateral (select s.id,s.sender from public.extra_support_messages s where s.chat_id=c.id order by s.id desc limit 1) m
 where c.channel='website' and c.status='open' and c.ai_mode='auto'
 and c.web_faq_hold_until>now() and not c.ai_admin_paused and c.assigned_staff_id is null
 and c.last_customer_at <= now()-interval '60 seconds'
 and c.last_customer_at >= now()-interval '30 minutes'
 and (c.last_staff_at is null or c.last_staff_at<c.last_customer_at)
 and m.sender='customer'
 and not exists (select 1 from public.extra_support_messages h where h.chat_id=c.id and h.sender='staff' and coalesce(h.staff_name,'')<>'EXTRA AI')
 order by c.last_customer_at asc limit greatest(1,least(coalesce(p_limit,12),30))
$function$
;
CREATE OR REPLACE FUNCTION public.extra_web_faq_reply(p_chat_id uuid, p_message_id bigint, p_show_id text, p_date date, p_time text, p_venue text, p_prices jsonb, p_body text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare c public.extra_support_chats%rowtype; latest public.extra_support_messages%rowtype;
begin
 if p_body is null or length(p_body)<2 or length(p_body)>1200 then return false; end if;
 perform pg_advisory_xact_lock(48723,8015);
 select * into c from public.extra_support_chats where id=p_chat_id for update;
 if not found or c.channel<>'website' or c.status<>'open' or c.ai_mode<>'auto'
 or c.web_faq_hold_until is null or c.web_faq_hold_until<=now() or c.ai_admin_paused or c.assigned_staff_id is not null
 or c.last_customer_at is null or c.last_customer_at>now()-interval '60 seconds'
 or c.last_customer_at<now()-interval '30 minutes'
 or (c.last_staff_at is not null and c.last_staff_at>=c.last_customer_at) then return false; end if;
 select * into latest from public.extra_support_messages where chat_id=c.id order by id desc limit 1;
 if not found or latest.id<>p_message_id or latest.sender<>'customer' or latest.created_at>now()-interval '60 seconds' then return false; end if;
 if exists(select 1 from public.extra_support_messages where chat_id=c.id and sender='staff' and coalesce(staff_name,'')<>'EXTRA AI') then return false; end if;
 if not exists(select 1 from public.managed_shows s where s.id=p_show_id and s.status='announced' and s.show_date=p_date and left(s.show_time,5)=p_time and s.venue_id=p_venue
 and s.prices->'A' is not distinct from p_prices->'A' and s.prices->'B' is not distinct from p_prices->'B'
 and s.prices->'C' is not distinct from p_prices->'C' and s.prices->'D' is not distinct from p_prices->'D'
 and (case when s.show_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$' then (s.show_date+s.show_time::time) at time zone 'Asia/Ho_Chi_Minh' end)>now()) then return false; end if;
 insert into public.extra_support_messages(chat_id,sender,body,staff_name) values(c.id,'staff',p_body,'EXTRA AI');
 update public.extra_support_chats set last_staff_at=now(),updated_at=now(),show_id=p_show_id,
 web_source_context=case when c.show_id is distinct from p_show_id then null else c.web_source_context end where id=c.id;
 return true;
end $function$
;
