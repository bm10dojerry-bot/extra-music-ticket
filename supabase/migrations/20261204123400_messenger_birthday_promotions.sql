-- AI Sale Messenger only. Existing public checkout, regular offers, ACLs and quote verification stay unchanged.
-- Fail closed if deployed pricing or quote guards have drifted.
DO $birthday_migration$
DECLARE price_def text; create_def text;
BEGIN
 price_def:=pg_get_functiondef('public.extra_messenger_ai_price_quote(jsonb)'::regprocedure);
 create_def:=pg_get_functiondef('public.extra_messenger_ai_create_quote(uuid,uuid,jsonb)'::regprocedure);
 IF (length(price_def)-length(replace(price_def,$birthday_patch$  or (promo='buy20' and cardinality(paid_seats)=20 and cardinality(gifts)=3)$birthday_patch$,'')))/length($birthday_patch$  or (promo='buy20' and cardinality(paid_seats)=20 and cardinality(gifts)=3)$birthday_patch$) <> 1 THEN RAISE EXCEPTION 'Birthday migration: unexpected pricing function'; END IF;
 price_def:=replace(price_def,$birthday_patch$  or (promo='buy20' and cardinality(paid_seats)=20 and cardinality(gifts)=3)$birthday_patch$,$birthday_patch$  or (promo='buy20' and cardinality(paid_seats)=20 and cardinality(gifts)=3)
  or (promo='birthday5' and cardinality(gifts)=0)
  or (promo='birthday10' and cardinality(paid_seats)=10 and cardinality(gifts)=1)$birthday_patch$);
 IF (length(price_def)-length(replace(price_def,$birthday_patch$total:=case when promo='couple5' then round(gross*95/100) else gross end;$birthday_patch$,'')))/length($birthday_patch$total:=case when promo='couple5' then round(gross*95/100) else gross end;$birthday_patch$) <> 1 THEN RAISE EXCEPTION 'Birthday migration: unexpected pricing function'; END IF;
 price_def:=replace(price_def,$birthday_patch$total:=case when promo='couple5' then round(gross*95/100) else gross end;$birthday_patch$,$birthday_patch$total:=case when promo in ('couple5','birthday5') then round(gross*95/100) else gross end;$birthday_patch$);
 IF (length(create_def)-length(replace(create_def,$birthday_patch$ canonical:=public.extra_messenger_ai_price_quote(p_input);$birthday_patch$,'')))/length($birthday_patch$ canonical:=public.extra_messenger_ai_price_quote(p_input);$birthday_patch$) <> 1 THEN RAISE EXCEPTION 'Birthday migration: unexpected quote guard'; END IF;
 create_def:=replace(create_def,$birthday_patch$ canonical:=public.extra_messenger_ai_price_quote(p_input);$birthday_patch$,$birthday_patch$ -- Birthday offers are only available to Messenger customers who mentioned a birthday.
 if p_input->>'promotion' in ('birthday5','birthday10') then
  if p_input ? 'offer' or not exists(select 1 from public.extra_support_chats c where c.id=chat and c.channel='messenger')
   or not exists(select 1 from public.extra_support_messages m where m.chat_id=chat and m.sender='customer' and m.id<=source_id and m.created_at>=now()-interval '24 hours'
    and replace(regexp_replace(lower(normalize(m.body,NFD)),U&'[\0300-\036f]','','g'),'đ','d') ~ '(^|[^a-z0-9])(sinh[[:space:]]*nhat|birthday|sinh[[:space:]]*nhut)([^a-z0-9]|$)')
   then raise exception 'AI_INVALID_PROMOTION'; end if;
 end if;
 canonical:=public.extra_messenger_ai_price_quote(p_input);$birthday_patch$);
 EXECUTE price_def;
 EXECUTE create_def;
END
$birthday_migration$;
