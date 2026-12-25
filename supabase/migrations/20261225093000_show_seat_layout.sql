-- Show-scoped seat layout, independent of the shared venue default.
create table if not exists public.extra_show_seat_layouts (
 show_id text primary key references public.managed_shows(id) on delete cascade,
 venue_id text not null,
 row_counts jsonb not null,
 valid_seats text[] not null,
 revision integer not null check(revision>0),
 updated_at timestamptz not null default now()
);
alter table public.extra_show_seat_layouts enable row level security;
revoke all on public.extra_show_seat_layouts from public,anon,authenticated;
grant select,insert,update on public.extra_show_seat_layouts to service_role;

create or replace function public.extra_save_show_seat_layout(p_show text,p_venue text,p_rows jsonb,p_revision integer)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare v_revision integer; v_ids text[]; v_conflicts text[]; v_show public.managed_shows%rowtype;
begin
 if jsonb_typeof(p_rows) is distinct from 'object' then raise exception 'Invalid layout'; end if;
 if exists(select 1 from jsonb_each(p_rows) as r(code,n)
  where code !~ '^[A-O]$' or jsonb_typeof(n)<>'number' or n::text !~ '^(0|[1-9][0-9]?)$' or n::text::integer>80)
  then raise exception 'Invalid row counts'; end if;
 select array_agg(r.code||lpad(i::text,2,'0') order by r.code,i) into v_ids
 from jsonb_each_text(p_rows) as r(code,n) cross join lateral generate_series(1,r.n::integer) i;
 if coalesce(cardinality(v_ids),0)=0 then raise exception 'Empty layout'; end if;
 select * into v_show from public.managed_shows where id=p_show for share;
 if not found or v_show.venue_id<>p_venue or v_show.status not in ('announced','pending','sold_out') then
  return jsonb_build_object('ok',false,'error','Show hoặc địa điểm đã thay đổi, vui lòng tải lại.'); end if;
 -- Same transaction lock as checkout, guest invitations and seat blocks.
 perform pg_advisory_xact_lock(hashtext(p_show));
 select revision into v_revision from public.extra_show_seat_layouts where show_id=p_show;
 v_revision:=coalesce(v_revision,0);
 if v_revision<>p_revision then return jsonb_build_object('ok',false,'error','Sơ đồ đã được Admin khác cập nhật.'); end if;
 -- Expired and review orders also remain protected because the payment system
 -- can accept late transfers. Never rewrite a ticket or an order.
 with used as (
  select unnest(seats) as seat from public.extra_payment_orders where show_id=p_show
  union select unnest(seats) from public.ticket_sales where show_id=p_show and payment_verified
  union select seat_id from public.extra_tickets where show_id=p_show
  union select seat_id from public.extra_show_blocked_seats where show_id=p_show
 ) select array_agg(seat order by seat) into v_conflicts from used where not(seat=any(v_ids));
 if coalesce(cardinality(v_conflicts),0)>0 then
  return jsonb_build_object('ok',false,'conflicts',to_jsonb(v_conflicts)); end if;
 insert into public.extra_show_seat_layouts(show_id,venue_id,row_counts,valid_seats,revision) values(p_show,p_venue,p_rows,v_ids,v_revision+1)
 on conflict(show_id) do update set venue_id=excluded.venue_id,row_counts=excluded.row_counts,valid_seats=excluded.valid_seats,revision=excluded.revision,updated_at=now();
 return jsonb_build_object('ok',true,'revision',v_revision+1);
end $$;
revoke all on function public.extra_save_show_seat_layout(text,text,jsonb,integer) from public,anon,authenticated;
grant execute on function public.extra_save_show_seat_layout(text,text,jsonb,integer) to service_role;

-- Protect against a stale browser, AI quote or direct legacy API call that
-- started before a layout edit. This check is dormant without an override.
create or replace function public.extra_assert_show_layout_seats(p_show text,p_seats text[])
returns void language plpgsql security invoker set search_path=pg_catalog,public as $$
declare v_ids text[];
begin
 if p_show is null then return;end if;
 perform pg_advisory_xact_lock(hashtext(p_show));
 select l.valid_seats into v_ids from public.extra_show_seat_layouts l join public.managed_shows s on s.id=l.show_id and s.venue_id=l.venue_id where l.show_id=p_show;
 if found and not(p_seats <@ v_ids) then raise exception 'Seats are no longer in the show layout';end if;
end $$;
revoke all on function public.extra_assert_show_layout_seats(text,text[]) from public,anon,authenticated;
grant execute on function public.extra_assert_show_layout_seats(text,text[]) to service_role;

create or replace function public.extra_check_show_layout_order()
returns trigger language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
 if tg_op='UPDATE' then
  if new.show_id is not distinct from old.show_id and new.seats is not distinct from old.seats then return new;end if;
 end if;
 perform public.extra_assert_show_layout_seats(new.show_id,new.seats);return new;
end $$;
revoke all on function public.extra_check_show_layout_order() from public,anon,authenticated;
grant execute on function public.extra_check_show_layout_order() to service_role;
create trigger extra_show_layout_order_guard before insert or update of show_id,seats on public.extra_payment_orders for each row execute function public.extra_check_show_layout_order();

create or replace function public.extra_check_show_layout_block()
returns trigger language plpgsql security invoker set search_path=pg_catalog,public as $$
begin perform public.extra_assert_show_layout_seats(new.show_id,array[new.seat_id]);return new;end $$;
revoke all on function public.extra_check_show_layout_block() from public,anon,authenticated;
grant execute on function public.extra_check_show_layout_block() to service_role;
create trigger extra_show_layout_block_guard before insert or update of show_id,seat_id on public.extra_show_blocked_seats for each row execute function public.extra_check_show_layout_block();

create or replace function public.extra_check_show_layout_legacy_sale()
returns trigger language plpgsql security invoker set search_path=pg_catalog,public as $$
begin if new.payment_verified then perform public.extra_assert_show_layout_seats(new.show_id,new.seats);end if;return new;end $$;
revoke all on function public.extra_check_show_layout_legacy_sale() from public,anon,authenticated;
grant execute on function public.extra_check_show_layout_legacy_sale() to service_role;
create trigger extra_show_layout_sale_guard before insert or update of show_id,seats,payment_verified on public.ticket_sales for each row execute function public.extra_check_show_layout_legacy_sale();

-- Preserve all current quote/discount logic, validate row counts against the
-- same show-level layout used by public and Sale checkout.
CREATE OR REPLACE FUNCTION public.extra_messenger_ai_price_quote(p_input jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
 s public.managed_shows%rowtype;
 child_seats text[]; paid_seats text[]; gifts text[]; all_seats text[]; promo text;
 customer_name text; customer_phone text; customer_email text;
 seat text; row_index integer; seat_number integer; row_size integer; default_size integer;
 zone text; zone_rank integer; lowest_rank integer:=0; price numeric; gross numeric:=0; total numeric;
 prices jsonb:='[]'::jsonb; lines jsonb; seen text[]:=array[]::text[];
 venue_name text; venue_address text; v_now timestamptz:=now();
begin
 if p_input ? 'offer' then
  return public.extra_messenger_ai_price_minh_vuong_gift(p_input);
 end if;
 if jsonb_typeof(p_input) is distinct from 'object'
  or jsonb_typeof(coalesce(p_input->'childSeats','[]'::jsonb)) is distinct from 'array'
  or jsonb_typeof(p_input->'seats') is distinct from 'array'
  or jsonb_typeof(coalesce(p_input->'giftSeats','[]'::jsonb)) is distinct from 'array'
  or exists(select 1 from jsonb_array_elements(p_input->'seats') x where jsonb_typeof(x) is distinct from 'string')
  or exists(select 1 from jsonb_array_elements(coalesce(p_input->'giftSeats','[]'::jsonb)) x where jsonb_typeof(x) is distinct from 'string')
 then raise exception 'AI_INVALID_QUOTE'; end if;
 select coalesce(array_agg(value order by ord),array[]::text[]) into paid_seats from jsonb_array_elements_text(p_input->'seats') with ordinality as x(value,ord);
 select coalesce(array_agg(value order by ord),array[]::text[]) into gifts from jsonb_array_elements_text(coalesce(p_input->'giftSeats','[]'::jsonb)) with ordinality as x(value,ord);
 select coalesce(array_agg(value order by value),array[]::text[]) into child_seats from jsonb_array_elements_text(coalesce(p_input->'childSeats','[]'::jsonb));
 if not (child_seats <@ paid_seats) or cardinality(child_seats)<>(select count(distinct x) from unnest(child_seats) x) then raise exception 'AI_INVALID_CHILD_SEAT'; end if;
 all_seats:=paid_seats||gifts;promo:=coalesce(p_input->>'promotion','none');
 customer_name:=trim(coalesce(p_input->>'name',''));customer_phone:=trim(coalesce(p_input->>'phone',''));customer_email:=trim(coalesce(p_input->>'email',''));
 if cardinality(paid_seats)<1 or cardinality(paid_seats)>20 or cardinality(gifts)>3
  or cardinality(all_seats)<>(select count(distinct x) from unnest(all_seats) x)
  or length(customer_name)<2 or length(customer_name)>120 or customer_name ~ E'[\r\n]'
  or customer_phone !~ '^[0-9+(). -]{9,20}$'
  or length(customer_email)>254 or customer_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  or coalesce(p_input->>'showId','') !~ '^[a-z0-9-]{3,100}$'
 then raise exception 'AI_INVALID_QUOTE'; end if;
 if not (
  (promo='none' and cardinality(paid_seats)<=12 and cardinality(gifts)=0)
  or (promo='couple5' and cardinality(paid_seats)=2 and cardinality(gifts)=0)
  or (promo='buy5' and cardinality(paid_seats)=5 and cardinality(gifts)=1)
  or (promo='buy10' and cardinality(paid_seats)=10 and cardinality(gifts)=2)
  or (promo='buy20' and cardinality(paid_seats)=20 and cardinality(gifts)=3)
  or (promo='birthday5' and cardinality(gifts)=0)
  or (promo='birthday10' and cardinality(paid_seats)=10 and cardinality(gifts)=1)
 ) then raise exception 'AI_INVALID_PROMOTION'; end if;
 select * into s from public.managed_shows where id=p_input->>'showId' for share;
 if not found or s.status<>'announced' or s.venue_id not in('the-bell','ccc','moana','laocai')
  or ((s.show_date::text||' '||s.show_time::text)::timestamp at time zone 'Asia/Ho_Chi_Minh')<=v_now
 then raise exception 'AI_SHOW_CLOSED'; end if;
 foreach seat in array all_seats loop
  if seat !~ '^[A-O][0-9]{2}$' then raise exception 'AI_INVALID_SEAT'; end if;
  row_index:=ascii(left(seat,1))-ascii('A');seat_number:=substring(seat from 2)::integer;
  select (row_counts->>left(seat,1))::integer into row_size from public.extra_show_seat_layouts where show_id=s.id and venue_id=s.venue_id;
  if found then
   row_size:=coalesce(row_size,0);
  else
   if row_index<0 or row_index>(case (case when s.venue_id='the-bell' then 'ccc' else s.venue_id end) when 'ccc' then 7 when 'laocai' then 14 else 12 end) then raise exception 'AI_INVALID_SEAT'; end if;
   default_size:=case (case when s.venue_id='the-bell' then 'ccc' else s.venue_id end) when 'ccc' then case row_index when 0 then 50 when 1 then 50 when 2 then 52 when 3 then 52 when 4 then 68 when 5 then 68 when 6 then 80 when 7 then 80 end when 'laocai' then 40 else case row_index when 0 then 25 when 1 then 35 when 2 then 45 when 10 then 50 when 11 then 50 when 12 then 15 else 40 end end;
   select seat_count into row_size from public.venue_seat_rows where venue_id=s.venue_id and row_code=left(seat,1) for share;
   if row_size is null or row_size<2 or row_size>80 then row_size:=default_size; end if;
  end if;
  if seat_number<1 or seat_number>row_size then raise exception 'AI_INVALID_SEAT'; end if;
  zone:=case (case when s.venue_id='the-bell' then 'ccc' else s.venue_id end)
    when 'ccc' then case when row_index<2 then 'A' when row_index<4 then 'B' when row_index<6 then 'C' else 'D' end
    when 'laocai' then case when row_index<3 then 'A' when row_index<6 then 'B' when row_index<10 then 'C' else 'D' end
    else case when row_index<3 then 'A' when row_index<5 then 'B' when row_index<8 then 'C' else 'D' end end;
  if p_input->>'requiredGiftZone' = 'D' and zone is distinct from 'D' then
   raise exception 'AI_INVALID_PROMOTION';
  end if;
  zone_rank:=ascii(zone)-ascii('A');
  if seat=any(paid_seats) then
   if jsonb_typeof(s.prices->zone) is distinct from 'number' then raise exception 'AI_PRICE_UNAVAILABLE'; end if;
   price:=(s.prices->>zone)::numeric;
   if price<=0 or price<>trunc(price) or price>9007199254740991 then raise exception 'AI_PRICE_UNAVAILABLE'; end if;
   if seat=any(child_seats) then price:=round(price*70/100); end if;
   gross:=gross+price;lowest_rank:=greatest(lowest_rank,zone_rank);
   prices:=prices||jsonb_build_array(jsonb_build_object('seat',seat,'price',price,'zone',zone));
  end if;
  seen:=array_append(seen,seat);
 end loop;
 foreach seat in array gifts loop
  row_index:=ascii(left(seat,1))-ascii('A');
  zone_rank:=case (case when s.venue_id='the-bell' then 'ccc' else s.venue_id end)
    when 'ccc' then case when row_index<2 then 0 when row_index<4 then 1 when row_index<6 then 2 else 3 end
    when 'laocai' then case when row_index<3 then 0 when row_index<6 then 1 when row_index<10 then 2 else 3 end
    else case when row_index<3 then 0 when row_index<5 then 1 when row_index<8 then 2 else 3 end end;
  if zone_rank<lowest_rank then raise exception 'AI_INVALID_PROMOTION'; end if;
 end loop;
 total:=case when promo in ('couple5','birthday5') then round(gross*95/100) else gross end;
 if total<cardinality(paid_seats) or total>9007199254740991 then raise exception 'AI_PRICE_UNAVAILABLE'; end if;
 -- Same largest-remainder proportional snapshot as allocateSaleCommissionLines.
 with weighted as (
  select x->>'seat' as seat,trunc(total*(x->>'price')::numeric/gross) as net,
   mod(total*(x->>'price')::numeric,gross) as remainder
  from jsonb_array_elements(prices) x
 ), ranked as (
  select w.*,row_number() over(order by w.remainder desc,w.seat asc) as priority,
   total-sum(w.net) over() as to_allocate from weighted w
 ), final_lines as (
  select r.seat,r.net+case when r.priority<=r.to_allocate then 1 else 0 end as amount from ranked r
  union all select gift,0 from unnest(gifts) gift
 ) select jsonb_agg(jsonb_build_object('seat',f.seat,'netAmount',f.amount) order by f.seat) into lines from final_lines f;
 venue_name:=case s.venue_id when 'the-bell' then 'The Bell Coffee' when 'ccc' then 'Không gian Văn hóa Sa Pa – CCC' when 'moana' then 'Moana Sa Pa' else '+1 Extra Music Show Lào Cai' end;
 venue_address:=case s.venue_id when 'the-bell' then 'Cạnh tu viện cổ Tả Phìn, tổ 2 Hàm Rồng, phường Sa Pa, tỉnh Lào Cai' when 'ccc' then '002 Phan Xi Păng, Sa Pa, Lào Cai' when 'moana' then '68 Violet, Sa Pa, Lào Cai' else '68P Phú Thịnh, Cam Đường, Lào Cai' end;
 return jsonb_build_object('showId',s.id,'venueId',s.venue_id,'artist',s.artist,'title',s.title,'date',s.show_date::text,'time',left(s.show_time::text,5),
  'venueName',venue_name,'venueAddress',venue_address,'seats',to_jsonb(paid_seats),'giftSeats',to_jsonb(gifts),'promotion',promo,
  'name',customer_name,'phone',customer_phone,'email',customer_email,'amount',total,'commissionLines',lines) || case when cardinality(child_seats)>0 then jsonb_build_object('childSeats',child_seats) else '{}'::jsonb end;
end $function$;
