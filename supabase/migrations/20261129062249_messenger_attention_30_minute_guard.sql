CREATE OR REPLACE FUNCTION public.extra_messenger_ai_attention30_safe(p_body text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog'
AS $function$
 with x as (
   select lower(translate(regexp_replace(normalize(coalesce(p_body,''),NFD),'[̀-ͯ]','','g'),'đĐ','dD')) as b
 )
 select length(btrim(b)) between 4 and 500
 and (b ~ '\m(ghe|ve|gia|hang|khu|show|san khau|ca si|dem nhac|goc nhin|lich dien|gio dien|dia diem|loi di|dat cho|dat ban|ngoi|truc dien|bao xa|may gio|mua ve|tu van|an uong|mua nuoc|mua thi|troi mua)\M')
 and b !~ '(thanh toan|chuyen khoan|chuyen tien|doi soat|hoan tien|tra tien|ma qr|ma don|ma ve|khieu nai|huy|doi ve|doi ghe|da mua|mua roi|da dat|dat roi|da nhan|co ve roi|da coc|coc roi|lua dao|dao lua|anh gui|khach gui|nhan vien|nguoi that|quan ly|hotline|dung nhan|ngung nhan|khong mua|khong di|khong can|khong muon|khong lay|khong dat|khoi|thoi|de sau|de hom khac|de lan khac|se bao|se lien he|tu lien he|de minh xem|de anh xem|de chi xem|de em xem|tham khao|test|thu nghiem|@|https?://|[0-9]{8,})'
 from x;
$function$;

CREATE OR REPLACE FUNCTION public.extra_messenger_ai_attention30_candidate(p_page_id text, p_chat_id uuid DEFAULT NULL::uuid, p_own_claim uuid DEFAULT NULL::uuid)
 RETURNS TABLE(chat_id uuid, customer_message_id bigint, waiting_since timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
 select c.id,m.id,greatest(st.updated_at,m.created_at,coalesce(c.assigned_at,m.created_at))
 from public.extra_support_chats c
 join public.extra_messenger_ai_settings cfg on cfg.page_id=c.messenger_page_id and cfg.enabled and cfg.provider_checked_at is not null and cfg.provider_error is null
 join public.extra_messenger_ai_state st on st.chat_id=c.id and st.status='needs_attention' and st.current_order_code is null
 join lateral(select x.id,x.body,x.created_at from public.extra_support_messages x where x.chat_id=c.id and x.sender='customer' order by x.id desc limit 1)m on true
 where c.channel='messenger' and c.messenger_page_id=p_page_id and (p_chat_id is null or c.id=p_chat_id)
 and c.status='open' and c.ai_mode='auto' and c.ai_started_at is not null and c.assigned_staff_id is null
 and st.reason in ('AI yêu cầu nhân viên xử lý.','AI chưa thể trả lời chính xác.')
 and c.messenger_psid ~ '^[0-9]{5,80}$' and c.messenger_psid is distinct from cfg.question_quotes_test_psid
 and c.last_customer_at between now()-interval '23 hours 55 minutes' and now()
 and m.created_at between now()-interval '23 hours 55 minutes' and now()
 and c.last_customer_at>coalesce(c.last_staff_at,'epoch'::timestamptz)
 and greatest(st.updated_at,m.created_at,coalesce(c.assigned_at,m.created_at))<=now()-interval '30 minutes'
 and public.extra_messenger_ai_attention30_safe(m.body)
 and not exists(select 1 from public.extra_support_messages x where x.chat_id=c.id and x.sender='staff' and x.id>m.id)
 and not exists(select 1 from public.extra_support_messages x where x.chat_id=c.id and x.sender='customer' and lower(x.body) ~ '(đừng nhắn|ngừng nhắn|không mua|không đi nữa|không cần tư vấn|đã mua|mua rồi|đã đặt|đặt rồi|đã thanh toán|thanh toán rồi|đã chuyển khoản|chuyển khoản rồi|đã cọc|cọc rồi|đã nhận vé|có vé rồi|khiếu nại|hoàn tiền|gặp nhân viên|gặp người thật|thử nghiệm)')
 and not exists(select 1 from public.extra_support_messages x where x.chat_id=c.id and x.sender='customer' and x.id>coalesce((select max(z.id) from public.extra_support_messages z where z.chat_id=c.id and z.sender='staff'),0) and lower(x.body) ~ '(thanh toán|chuyển khoản|chuyển tiền|đối soát|hoàn tiền|trả lại|khiếu nại|hủy đơn|đổi vé|đổi ghế|mã đơn|mã qr|\[khách gửi|nhân viên|người thật|lừa đảo)')
 and not public.extra_messenger_ai_followup_has_order(c.id)
 and not exists(select 1 from public.extra_messenger_ai_jobs j where j.chat_id=c.id and j.state in ('queued','running'))
 and not exists(select 1 from public.extra_messenger_ai_outbox o where o.chat_id=c.id and (o.state in ('sending','uncertain') or (o.state='failed' and o.created_at>=m.created_at)))
 and not exists(select 1 from public.extra_messenger_ai_followup_ledger f where f.chat_id=c.id and (f.state in ('sending','uncertain') or f.customer_message_id=m.id or f.created_at>=now()-interval '60 minutes'))
 and not exists(select 1 from public.extra_messenger_ai_timeout_ledger l where l.chat_id=c.id and l.id is distinct from p_own_claim and (l.customer_message_id=m.id or l.state in ('sending','uncertain') or l.created_at>=now()-interval '60 minutes'))
 and not exists(select 1 from public.extra_messenger_day_before d where d.chat_id=c.id and d.claimed_at>=now()-interval '24 hours')
 order by greatest(st.updated_at,m.created_at,coalesce(c.assigned_at,m.created_at)),c.id
$function$;

CREATE OR REPLACE FUNCTION public.extra_messenger_ai_attention30_claim(p_page_id text, p_chat_id uuid, p_customer_message_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
 declare d record; l public.extra_messenger_ai_timeout_ledger%rowtype;
 begin
  perform 1 from public.extra_support_chats c where c.id=p_chat_id and c.messenger_page_id=p_page_id for update;
  if not found then return jsonb_build_object('outcome','stale');end if;
  select * into d from public.extra_messenger_ai_attention30_candidate(p_page_id,p_chat_id,null);
  if not found or d.customer_message_id is distinct from p_customer_message_id then return jsonb_build_object('outcome','stale');end if;
  insert into public.extra_messenger_ai_timeout_ledger(chat_id,customer_message_id,first_waiting_id) values(p_chat_id,p_customer_message_id,p_customer_message_id)
  on conflict(chat_id,customer_message_id) do nothing returning * into l;
  if not found then return jsonb_build_object('outcome','duplicate');end if;
  return jsonb_build_object('outcome','claimed','id',l.id,'claim_token',l.claim_token);
 end
$function$;

CREATE OR REPLACE FUNCTION public.extra_messenger_ai_attention30_due(p_page_id text)
 RETURNS TABLE(chat_id uuid, customer_message_id bigint, waiting_since timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
 select * from public.extra_messenger_ai_attention30_candidate(p_page_id,null,null) limit 4
$function$;

CREATE OR REPLACE FUNCTION public.extra_messenger_ai_attention30_verify(p_page_id text, p_id uuid, p_claim_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
 declare l public.extra_messenger_ai_timeout_ledger%rowtype;c public.extra_support_chats%rowtype;cid uuid;d record;
 begin
  select chat_id into cid from public.extra_messenger_ai_timeout_ledger where id=p_id;
  if not found then return jsonb_build_object('outcome','stale');end if;
  select * into c from public.extra_support_chats where id=cid for update;
  if not found then return jsonb_build_object('outcome','stale');end if;
  select * into l from public.extra_messenger_ai_timeout_ledger where id=p_id for update;
  if not found or l.state<>'sending' or l.claim_token is distinct from p_claim_token or l.created_at<now()-interval '60 seconds' then return jsonb_build_object('outcome','stale');end if;
  select * into d from public.extra_messenger_ai_attention30_candidate(p_page_id,cid,p_id);
  if not found or d.customer_message_id is distinct from l.customer_message_id or l.first_waiting_id is distinct from l.customer_message_id then return jsonb_build_object('outcome','stale');end if;
  return jsonb_build_object('outcome','ok','psid',c.messenger_psid);
 end
$function$;
revoke all on function public.extra_messenger_ai_attention30_safe(text) from public,anon,authenticated;
grant execute on function public.extra_messenger_ai_attention30_safe(text) to service_role;
revoke all on function public.extra_messenger_ai_attention30_candidate(text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.extra_messenger_ai_attention30_candidate(text,uuid,uuid) to service_role;
revoke all on function public.extra_messenger_ai_attention30_due(text) from public,anon,authenticated;
grant execute on function public.extra_messenger_ai_attention30_due(text) to service_role;
revoke all on function public.extra_messenger_ai_attention30_claim(text,uuid,bigint) from public,anon,authenticated;
grant execute on function public.extra_messenger_ai_attention30_claim(text,uuid,bigint) to service_role;
revoke all on function public.extra_messenger_ai_attention30_verify(text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.extra_messenger_ai_attention30_verify(text,uuid,uuid) to service_role;