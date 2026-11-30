-- Minimal range-parsing fix v2. No orders, seats, jobs, or messages are modified.
-- Preserve the existing signature, volatility, invoker security and service-role-only ACL.
CREATE OR REPLACE FUNCTION public.extra_messenger_ai_details_ready(p_messages jsonb, p_quote jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE r record; wanted text[]; mentioned text[]; raw text; normalized text; artist text; email text; phone text; buyer text;
  anchor integer:=0; seen_show boolean:=false; seen_email boolean:=false; seen_phone boolean:=false;
  has_email boolean; has_phone boolean; exact_seats boolean; customer_choice boolean; booking_prompt boolean;
  adverse boolean; latest_ready boolean:=false; last_sender text:='';
  seat_text text; seat_range_text text; seat_range text[]; seat_range_start integer; seat_range_end integer;
  seat_ranges_valid boolean;
BEGIN
 IF jsonb_typeof(p_messages) IS DISTINCT FROM 'array' OR jsonb_array_length(p_messages)>40 OR jsonb_typeof(p_quote) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
 SELECT array_agg(DISTINCT value ORDER BY value) INTO wanted FROM (SELECT jsonb_array_elements_text(p_quote->'seats') AS value UNION ALL SELECT jsonb_array_elements_text(COALESCE(p_quote->'giftSeats','[]'::jsonb))) x;
 artist:=replace(regexp_replace(lower(normalize(COALESCE(p_quote->>'artist',''),NFD)),U&'[\0300-\036f]','','g'),'đ','d');
 email:=lower(trim(COALESCE(p_quote->>'email','')));
 phone:=regexp_replace(COALESCE(p_quote->>'phone',''),'[^0-9]','','g');
 buyer:=replace(regexp_replace(lower(normalize(COALESCE(p_quote->>'name',''),NFD)),U&'[\0300-\036f]','','g'),'đ','d');
 IF cardinality(wanted) IS NULL OR cardinality(wanted)=0 OR length(artist)<2 OR length(email)<5 OR length(phone)<9 THEN RETURN false; END IF;
 IF left(phone,2)='84' AND length(phone)=11 THEN phone:='0'||substring(phone from 3); END IF;
 FOR r IN SELECT value AS msg, ord::integer AS idx FROM jsonb_array_elements(p_messages) WITH ORDINALITY x(value,ord) ORDER BY ord LOOP
  raw:=COALESCE(r.msg->>'body','');
  normalized:=replace(regexp_replace(lower(normalize(raw,NFD)),U&'[\0300-\036f]','','g'),'đ','d');
  normalized:=trim(regexp_replace(normalized,'[[:space:]]+',' ','g'));
  last_sender:=COALESCE(r.msg->>'sender','');
  latest_ready:=false;
  IF last_sender NOT IN ('customer','staff') THEN CONTINUE; END IF;
  IF last_sender='staff' AND r.msg->>'staff_name' IS DISTINCT FROM 'EXTRA AI' THEN CONTINUE; END IF;
  IF strpos(normalized,artist)>0 THEN seen_show:=true; END IF;
  -- Contact email characters are not seat-selection evidence.
  seat_text:=regexp_replace(upper(raw),'[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}',' ','g');
  SELECT COALESCE(array_agg(DISTINCT a[1] ORDER BY a[1]),ARRAY[]::text[]) INTO mentioned FROM regexp_matches(seat_text,'\m([A-O][0-9]{2})\M','g') a;
  -- An explicit same-row range means every seat between its endpoints.
  -- Scan entire alphanumeric range-shaped fragments first so malformed tails,
  -- partial, chained, reversed, cross-row and large ranges fail closed.
  seat_ranges_valid:=true;
  FOR seat_range_text IN
   SELECT a[1] FROM regexp_matches(seat_text,
    '\m([A-Z]?[0-9][[:alnum:]_]*(?:[[:space:]]*[-–—][[:space:]–—-]*[[:alnum:]_]+)+)\M','g') a
   WHERE a[1] ~ '[A-Z]'
  LOOP
   seat_range:=regexp_match(seat_range_text,
    '^([A-O])([0-9]{2})[[:space:]]*[-–—][[:space:]]*([A-O])([0-9]{2})$');
   IF seat_range IS NULL OR seat_range[1] IS DISTINCT FROM seat_range[3] THEN
    seat_ranges_valid:=false; CONTINUE;
   END IF;
   seat_range_start:=seat_range[2]::integer; seat_range_end:=seat_range[4]::integer;
   IF seat_range_start<1 OR seat_range_end>80 OR seat_range_end<seat_range_start
    OR seat_range_end-seat_range_start+1>20 THEN
    seat_ranges_valid:=false; CONTINUE;
   END IF;
   SELECT array_agg(DISTINCT seat_code ORDER BY seat_code) INTO mentioned FROM (
    SELECT unnest(mentioned) AS seat_code
    UNION ALL
    SELECT seat_range[1]||lpad(n::text,2,'0') FROM generate_series(seat_range_start,seat_range_end) n
   ) expanded;
  END LOOP;
  -- A malformed later turn clears earlier consent, but a later valid booking
  -- prompt or explicit customer choice can establish a fresh anchor.
  IF NOT seat_ranges_valid THEN anchor:=0; END IF;
  exact_seats:=seat_ranges_valid AND mentioned=wanted;
  adverse:=NOT seat_ranges_valid OR raw ~ '[?？]' OR normalized ~ '\m(khong dong y|chua dong y|chua chot|chua dat|khong dat|khong mua|khong lay|doi ghe|doi cho|doi ngay|doi show|show khac|doi suat|huy|tham khao|chi hoi|neu|gia su|de khi khac)\M';
  IF last_sender='customer' THEN
   IF adverse OR (anchor>0 AND cardinality(mentioned)>0 AND NOT mentioned<@wanted) THEN anchor:=0; END IF;
   SELECT EXISTS(SELECT 1 FROM regexp_matches(lower(raw),'[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}','g') a WHERE a[1]=email) INTO has_email;
   SELECT EXISTS(SELECT 1 FROM regexp_matches(raw,'[+]?[0-9][0-9 ().-]{7,20}[0-9]','g') a CROSS JOIN LATERAL (SELECT regexp_replace(a[1],'[^0-9]','','g') AS digits) d WHERE d.digits=phone OR (left(d.digits,2)='84' AND length(d.digits)=11 AND '0'||substring(d.digits from 3)=phone)) INTO has_phone;
   seen_email:=seen_email OR has_email; seen_phone:=seen_phone OR has_phone;
   customer_choice:=exact_seats AND NOT adverse AND (normalized ~ '\m(chot|lay|chon|dat|mua|giu)\M' OR regexp_replace(normalized,'\m[a-o][0-9]{2}\M|[[:space:],.;+–—-]','','g') ~ '^(a|nhe|nha|em)?$');
   IF customer_choice AND seen_show THEN anchor:=r.idx; END IF;
   latest_ready:=NOT adverse AND (has_email OR has_phone OR customer_choice OR (length(buyer)>2 AND normalized=buyer) OR (anchor>0 AND public.extra_messenger_ai_is_confirmation(raw)));
  ELSE
   booking_prompt:=exact_seats AND normalized ~ '\m(xin|cho|gui)\M' AND normalized ~ '\m(email|mail|dien thoai|sdt)\M' AND normalized ~ '\m(dat ve|lap don|giu ghe|thanh toan)\M';
   IF booking_prompt AND seen_show AND normalized !~ '\m(tham khao|chi hoi|khong dat)\M' THEN anchor:=r.idx; END IF;
  END IF;
 END LOOP;
 RETURN anchor>0 AND seen_email AND seen_phone AND latest_ready AND last_sender='customer';
END
$function$
;

REVOKE ALL ON FUNCTION public.extra_messenger_ai_details_ready(jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.extra_messenger_ai_details_ready(jsonb,jsonb) TO service_role;
