-- Messenger and the gift landing page reserve through extra_reserve_order_with_commission.
-- Preserve the existing quote fingerprint, ownership, lease, inventory, and atomic order linkage.
create or replace function public.extra_messenger_ai_price_minh_vuong_gift(p_input jsonb)
returns jsonb
language plpgsql
security invoker
set search_path to 'pg_catalog', 'public'
as $gift$
declare
  regular jsonb;
  paid_count integer;
  commission_lines jsonb;
begin
  if p_input->>'offer' is distinct from 'minh-vuong-gift'
     or p_input->>'showId' is distinct from 'minh-vuong-0512'
     or coalesce(p_input->>'promotion', 'none') not in ('none', 'minh-vuong-gift') then
    raise exception 'AI_INVALID_PROMOTION';
  end if;

  -- Reuse the canonical catalog, current show status, layout, and contact checks.
  -- Removing the offer dispatches this nested call to the existing standard fare path.
  regular := public.extra_messenger_ai_price_quote(
    (p_input - 'offer') || jsonb_build_object('promotion', 'none', 'requiredGiftZone', 'D')
  );
  paid_count := jsonb_array_length(regular->'seats');
  if regular->>'venueId' is distinct from 'ccc'
     or regular->>'date' is distinct from '2026-12-05'
     or paid_count not between 1 and 5
     or jsonb_array_length(coalesce(regular->'childSeats', '[]'::jsonb)) <> 0
     or jsonb_array_length(regular->'giftSeats') <> 0
     or exists (
       select 1 from jsonb_array_elements_text(regular->'seats') seat(id)
       where id !~ '^[GH](1[6-9]|[2-5][0-9]|6[0-5])$'
     ) then
    raise exception 'AI_INVALID_PROMOTION';
  end if;
  select jsonb_agg(jsonb_build_object(
    'seat', id, 'netAmount', 99000, 'promotional', true, 'fareType', 'adult'
  ) order by id) into commission_lines
  from jsonb_array_elements_text(regular->'seats') seat(id);
  return regular || jsonb_build_object(
    'offer', 'minh-vuong-gift', 'amount', 99000 * paid_count, 'commissionLines', commission_lines
  );
end
$gift$;
revoke all on function public.extra_messenger_ai_price_minh_vuong_gift(jsonb) from public, anon, authenticated;
grant execute on function public.extra_messenger_ai_price_minh_vuong_gift(jsonb) to service_role;

-- Install a narrow dispatch in the deployed functions without replacing unrelated sales rules.
-- Fail atomically if an integration point has changed since review.
do $install$
declare
  definition text;
  anchor text;
  guard text;
begin
  definition := pg_get_functiondef('public.extra_messenger_ai_price_quote(jsonb)'::regprocedure);
  anchor := ' if jsonb_typeof(p_input) is distinct from ''object''';
  guard := $dispatch$ if p_input ? 'offer' then
  return public.extra_messenger_ai_price_minh_vuong_gift(p_input);
 end if;
$dispatch$;
  if array_length(string_to_array(definition, anchor), 1) <> 2 then
    raise exception 'Unexpected Messenger pricing function';
  end if;
  if strpos(definition, guard) = 0 then
    definition := replace(definition, anchor, guard || anchor);
  end if;
  anchor := '  zone_rank:=ascii(zone)-ascii(''A'');';
  guard := $zone$  if p_input->>'requiredGiftZone' = 'D' and zone is distinct from 'D' then
   raise exception 'AI_INVALID_PROMOTION';
  end if;
$zone$;
  if array_length(string_to_array(definition, anchor), 1) <> 2 then
    raise exception 'Unexpected Messenger seat-zone mapping';
  end if;
  if strpos(definition, guard) = 0 then
    definition := replace(definition, anchor, guard || anchor);
  end if;
  execute definition;

  -- This offer requires an affirmative message after delivery of its verified quote.
  -- Ordinary orders keep their existing direct-after-details path.
  definition := pg_get_functiondef('public.extra_messenger_ai_details_ready(jsonb,jsonb)'::regprocedure);
  anchor := ' IF jsonb_typeof(p_messages) IS DISTINCT FROM ''array''';
  guard := $dispatch$ IF p_quote->>'offer' = 'minh-vuong-gift' THEN RETURN false; END IF;
$dispatch$;
  if array_length(string_to_array(definition, anchor), 1) <> 2 then
    raise exception 'Unexpected Messenger confirmation function';
  end if;
  if strpos(definition, guard) = 0 then
    execute replace(definition, anchor, guard || anchor);
  end if;
end
$install$;
