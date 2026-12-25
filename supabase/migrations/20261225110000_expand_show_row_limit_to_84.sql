CREATE OR REPLACE FUNCTION public.extra_save_show_seat_layout(p_show text, p_venue text, p_rows jsonb, p_revision integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare v_revision integer; v_ids text[]; v_old_ids text[]; v_conflicts text[]; v_show public.managed_shows%rowtype;
begin
 if jsonb_typeof(p_rows) is distinct from 'object' then raise exception 'Invalid layout'; end if;
 if exists(select 1 from jsonb_each(p_rows) as r(code,n)
  where code !~ '^[A-O]$' or jsonb_typeof(n)<>'number' or n::text !~ '^(0|[1-9][0-9]?)$' or n::text::integer>84)
  then raise exception 'Invalid row counts'; end if;
 select array_agg(r.code||lpad(i::text,2,'0') order by r.code,i) into v_ids
 from jsonb_each_text(p_rows) as r(code,n) cross join lateral generate_series(1,r.n::integer) i;
 if coalesce(cardinality(v_ids),0)=0 then raise exception 'Empty layout'; end if;
 select * into v_show from public.managed_shows where id=p_show for share;
 if not found or v_show.venue_id<>p_venue or v_show.status not in ('announced','pending','sold_out') then
  return jsonb_build_object('ok',false,'error','Show hoặc địa điểm đã thay đổi, vui lòng tải lại.'); end if;
 -- Same transaction lock as checkout, guest invitations and seat blocks.
 perform pg_advisory_xact_lock(hashtext(p_show));
 select revision,case when venue_id=p_venue then valid_seats else null end into v_revision,v_old_ids from public.extra_show_seat_layouts where show_id=p_show;
 -- A lock left behind by a historical map must remain in storage, but must
 -- not prevent editing an unrelated current layout. Only protect locks that
 -- actually exist in the currently published map; all orders/tickets remain protected.
 if v_old_ids is null then
  with base as (
   select chr(64+i::int) row_code,n
   from unnest(case
    when p_venue='ccc' and p_show='dinh-dung-2811' then array_fill(50,array[11])
    when p_venue in ('ccc','the-bell') then array[50,50,52,52,68,68,80,80]
    when p_venue='moana' then array[25,35,45,40,40,40,40,40,40,40,50,50,15]
    when p_venue='laocai' then array_fill(40,array[15])
    else array[]::integer[] end) with ordinality as t(n,i)
  ), current_rows as (
   select b.row_code,case when p_venue='ccc' and p_show='dinh-dung-2811' then b.n else coalesce(r.seat_count,b.n) end n
   from base b left join public.venue_seat_rows r on r.venue_id=p_venue and r.row_code=b.row_code
  )
  select array_agg(x.row_code||lpad(i::text,2,'0')) into v_old_ids
  from current_rows x cross join lateral generate_series(1,x.n) i;
  if v_old_ids is null then raise exception 'Current layout unavailable'; end if;
 end if;
 v_revision:=coalesce(v_revision,0);
 if v_revision<>p_revision then return jsonb_build_object('ok',false,'error','Sơ đồ đã được Admin khác cập nhật.'); end if;
 -- Expired and review orders also remain protected because the payment system
 -- can accept late transfers. Never rewrite a ticket or an order.
 with used as (
  select unnest(seats) as seat from public.extra_payment_orders where show_id=p_show
  union select unnest(seats) from public.ticket_sales where show_id=p_show and payment_verified
  union select seat_id from public.extra_tickets where show_id=p_show
  union select seat_id from public.extra_show_blocked_seats where show_id=p_show and seat_id=any(v_old_ids)
 ) select array_agg(seat order by seat) into v_conflicts from used where not(seat=any(v_ids));
 if coalesce(cardinality(v_conflicts),0)>0 then
  return jsonb_build_object('ok',false,'conflicts',to_jsonb(v_conflicts)); end if;
 insert into public.extra_show_seat_layouts(show_id,venue_id,row_counts,valid_seats,revision) values(p_show,p_venue,p_rows,v_ids,v_revision+1)
 on conflict(show_id) do update set venue_id=excluded.venue_id,row_counts=excluded.row_counts,valid_seats=excluded.valid_seats,revision=excluded.revision,updated_at=now();
 return jsonb_build_object('ok',true,'revision',v_revision+1);
end $function$;
