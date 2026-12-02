-- One transaction moves the show, its tickets and its pending customer notices.
create table public.extra_venue_change_notices (
 id bigint generated always as identity primary key,
 show_id text not null, order_code text not null, recipient text not null,
 venue_id text not null, artist text not null, show_date date not null, show_time text not null,
 seats text[] not null, attempts integer not null default 0,
 retry_at timestamptz not null default now(), sent_at timestamptz, superseded_at timestamptz,
 provider_id text
);
alter table public.extra_venue_change_notices enable row level security;
revoke all on public.extra_venue_change_notices from public,anon,authenticated;
grant select,update on public.extra_venue_change_notices to service_role;
create index extra_venue_change_due on public.extra_venue_change_notices(retry_at)
where sent_at is null and superseded_at is null;

create function public.extra_sync_show_venue(p_show text,p_old text) returns void
language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 s public.managed_shows%rowtype;
 names jsonb:='{"ccc":"Không gian Văn hóa Sa Pa – CCC","the-bell":"The Bell Coffee","moana":"Moana Sa Pa","laocai":"+1 Extra Music Show Lào Cai"}';
 addresses jsonb:='{"ccc":"002 Phan Xi Păng, Sa Pa, Lào Cai","the-bell":"Cạnh tu viện cổ Tả Phìn, tổ 2 Hàm Rồng, phường Sa Pa, tỉnh Lào Cai","moana":"68 Violet, Sa Pa, Lào Cai","laocai":"68P Phú Thịnh, Cam Đường, Lào Cai"}';
 sizes int[]; bad text; intro text; edited text;
begin
 select * into strict s from public.managed_shows where id=p_show for update;
 if p_old=s.venue_id then return; end if;
 sizes:=case when s.venue_id='ccc' and p_show='dinh-dung-2811' then array_fill(50,array[11])
 when s.venue_id in ('ccc','the-bell') then array[50,50,52,52,68,68,80,80]
 when s.venue_id='moana' then array[25,35,45,40,40,40,40,40,40,40,50,50,15]
 when s.venue_id='laocai' then array_fill(40,array[15]) end;
 if sizes is null then raise exception 'Địa điểm chưa có sơ đồ ghế'; end if;
 with used as (
 select unnest(seats) seat from public.extra_payment_orders where show_id=p_show and (status='paid' or (status='pending' and expires_at>now()))
 union select seat_id from public.extra_tickets where show_id=p_show
 union select unnest(seats) from public.ticket_sales where show_id=p_show and payment_verified
 ), layout as (
 select chr(64+i) row_code,coalesce(r.seat_count,sizes[i]) n from generate_subscripts(sizes,1)i
 left join public.venue_seat_rows r on r.venue_id=s.venue_id and r.row_code=chr(64+i)
 )
 select u.seat into bad from used u where not exists(select 1 from layout l,generate_series(1,l.n) num where u.seat=l.row_code||lpad(num::text,2,'0')) limit 1;
 if found then raise exception 'Ghế % đã đặt không có ở địa điểm mới. Cần chọn ghế thay thế trước khi chuyển.',bad; end if;
 update public.extra_venue_change_notices set superseded_at=now() where show_id=p_show and sent_at is null and superseded_at is null;
 insert into public.extra_venue_change_notices(show_id,order_code,recipient,venue_id,artist,show_date,show_time,seats)
 select p_show,code,email,s.venue_id,s.artist,s.show_date,s.show_time,seats from (
 select o.code,o.buyer_email email,o.seats from public.extra_payment_orders o where o.show_id=p_show and o.status='paid'
 union all select t.order_code,t.customer_email,t.seats from public.ticket_sales t where t.show_id=p_show and t.payment_verified
 and not exists(select 1 from public.extra_payment_orders o where o.show_id=p_show and o.code=t.order_code and o.status='paid')
 ) customers where nullif(trim(email),'') is not null;
 update public.extra_payment_orders set venue_id=s.venue_id where show_id=p_show and venue_id is distinct from s.venue_id;
 update public.extra_tickets set venue_id=s.venue_id where show_id=p_show and venue_id is distinct from s.venue_id;
 update public.ticket_sales set venue_name=names->>s.venue_id where show_id=p_show and venue_name is distinct from (names->>s.venue_id);
 update public.extra_messenger_ai_quotes set expires_at=now() where quote->>'showId'=p_show and confirmed_message_id is null and expires_at>now();
 delete from public.extra_messenger_show_signals where show_id=p_show and media_url is not null;
 update public.extra_show_reminder_settings set canopy_confirmed=false where show_id=p_show;
 select introduction into intro from public.show_landing_content where show_id=p_show for update;
 if intro is not null then
  edited:=regexp_replace(intro,addresses->>p_old,addresses->>s.venue_id,'gi');
  edited:=replace(edited,names->>p_old,names->>s.venue_id);
  update public.show_landing_content set introduction=edited,updated_at=now() where show_id=p_show and introduction is distinct from edited;
 end if;
end $$;
revoke all on function public.extra_sync_show_venue(text,text) from public,anon,authenticated,service_role;
create function public.extra_sync_show_venue_trigger() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
begin perform public.extra_sync_show_venue(new.id,old.venue_id); return new; end $$;
revoke all on function public.extra_sync_show_venue_trigger() from public,anon,authenticated;
create trigger extra_sync_show_venue after update of venue_id on public.managed_shows
for each row when(old.venue_id is distinct from new.venue_id) execute function public.extra_sync_show_venue_trigger();

-- Reconcile the two edits made immediately before this trigger was installed.
do $$ begin
 if not exists(select 1 from public.managed_shows where id='khanh-phuong-1912' and venue_id='ccc')
 or not exists(select 1 from public.managed_shows where id='khac-viet-2612' and venue_id='the-bell')
 then raise exception 'Lịch diễn đã thay đổi, kiểm tra lại'; end if;
 perform public.extra_sync_show_venue('khanh-phuong-1912','the-bell');
 perform public.extra_sync_show_venue('khac-viet-2612','ccc');
end $$;
