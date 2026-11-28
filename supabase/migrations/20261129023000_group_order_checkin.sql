-- Order QR admission: one transaction per admission, shared ticket rows with legacy seat QR.
-- Apply only after integration tests on a separate database.
begin;
create table public.extra_group_checkin_requests (
 request_id uuid primary key,
 order_id uuid not null references public.extra_payment_orders(id) on delete restrict,
 quantity integer not null check(quantity > 0),
 staff_name text not null,
 result jsonb not null,
 created_at timestamptz not null default now()
);
alter table public.extra_group_checkin_requests enable row level security;
revoke all on public.extra_group_checkin_requests from public, anon, authenticated;
grant select, insert on public.extra_group_checkin_requests to service_role;
create or replace function public.extra_checkin_group(
 p_code text,p_access_token text,p_show text,p_quantity integer,p_request_id uuid,p_staff text
) returns jsonb
language plpgsql security definer set search_path=public
as $$
declare
 o public.extra_payment_orders%rowtype;
 replay public.extra_group_checkin_requests%rowtype;
 total integer; used integer; remaining integer;
 chosen uuid[]; admitted text[]; remaining_seats text[]; output jsonb;
begin
 if p_show is null or p_show='' or p_staff is null or p_staff='' then
   return jsonb_build_object('result','invalid');
 end if;
 select * into o from public.extra_payment_orders where code=p_code for update;
 if not found or p_access_token is null or o.access_token<>p_access_token then
   return jsonb_build_object('result','invalid');
 end if;
 if o.show_id<>p_show then return jsonb_build_object('result','wrong_show'); end if;
 if p_quantity is not null and (p_quantity<1 or p_quantity>550 or p_request_id is null) then
   return jsonb_build_object('result','invalid_quantity');
 end if;
 if p_request_id is not null then
   select * into replay from public.extra_group_checkin_requests where request_id=p_request_id;
   if found then
     if replay.order_id<>o.id or replay.quantity is distinct from p_quantity or replay.staff_name<>p_staff then
       return jsonb_build_object('result','request_conflict');
     end if;
     return replay.result;
   end if;
 end if;
 if o.status<>'paid' then return jsonb_build_object('result','unpaid'); end if;
 if not exists(select 1 from public.managed_shows s where s.id=o.show_id and s.status in ('announced','live','sold_out')) then
   return jsonb_build_object('result','show_closed');
 end if;
 -- Lock every ticket before counting. Legacy single-seat scans use the same row locks.
 perform t.id from public.extra_tickets t where t.order_id=o.id order by t.id for update;
 select count(*),count(*) filter(where checked_in_at is not null),
        coalesce(array_agg(seat_id order by seat_id) filter(where checked_in_at is null),'{}'::text[])
 into total,used,remaining_seats from public.extra_tickets where order_id=o.id;
 if total<1 or total<>cardinality(o.seats) or exists(
   select 1 from public.extra_tickets t where t.order_id=o.id and (t.show_id<>o.show_id or not(t.seat_id=any(o.seats)))
 ) then return jsonb_build_object('result','tickets_incomplete'); end if;
 remaining:=total-used;
 output:=jsonb_build_object('code',o.code,'total',total,'checkedIn',used,'remaining',remaining,'remainingSeats',remaining_seats);
 if p_quantity is null then return output||jsonb_build_object('result','ready'); end if;
 if remaining=0 then return output||jsonb_build_object('result','already_used'); end if;
 if p_quantity>remaining then return output||jsonb_build_object('result','not_enough'); end if;
 select array_agg(id order by seat_id),array_agg(seat_id order by seat_id) into chosen,admitted
 from (select id,seat_id from public.extra_tickets where order_id=o.id and checked_in_at is null order by seat_id limit p_quantity) q;
 update public.extra_tickets set checked_in_at=now(),checked_in_by=p_staff where id=any(chosen) and checked_in_at is null;
 if not found then raise exception 'Admission changed'; end if;
 if (select count(*) from public.extra_tickets where id=any(chosen) and checked_in_at is not null)<>p_quantity then
   raise exception 'Admission count mismatch';
 end if;
 select coalesce(array_agg(seat_id order by seat_id),'{}'::text[]) into remaining_seats from public.extra_tickets where order_id=o.id and checked_in_at is null;
 output:=jsonb_build_object('result','checked_in','code',o.code,'total',total,'checkedIn',used+p_quantity,'remaining',remaining-p_quantity,'remainingSeats',remaining_seats,'admitted',p_quantity,'admittedSeats',admitted);
 insert into public.extra_group_checkin_requests(request_id,order_id,quantity,staff_name,result) values(p_request_id,o.id,p_quantity,p_staff,output);
 return output;
end $$;
revoke all on function public.extra_checkin_group(text,text,text,integer,uuid,text) from public,anon,authenticated;
grant execute on function public.extra_checkin_group(text,text,text,integer,uuid,text) to service_role;
commit;
