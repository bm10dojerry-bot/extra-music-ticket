
alter table public.extra_messenger_show_signals add column if not exists source_ad_id text;
alter table public.extra_messenger_show_signals add column if not exists source_post_id text;
alter table public.extra_messenger_show_signals add column if not exists ad_context text;
alter table public.extra_support_chats add column if not exists web_source_context text;

create or replace function public.extra_web_faq_due(p_limit integer default 12)
returns table(chat_id uuid,show_id text,web_source_context text,customer_message_id bigint)
language sql security invoker set search_path=public,pg_temp as $$
 select c.id,c.show_id,c.web_source_context,m.id
 from public.extra_support_chats c
 cross join lateral (select s.id,s.sender from public.extra_support_messages s where s.chat_id=c.id order by s.id desc limit 1) m
 where c.channel='website' and c.status='open' and c.ai_mode='auto'
 and not c.ai_admin_paused and c.assigned_staff_id is null
 and c.last_customer_at <= now()-interval '60 seconds'
 and c.last_customer_at >= now()-interval '30 minutes'
 and (c.last_staff_at is null or c.last_staff_at<c.last_customer_at)
 and m.sender='customer'
 and not exists (select 1 from public.extra_support_messages h where h.chat_id=c.id and h.sender='staff' and coalesce(h.staff_name,'')<>'EXTRA AI')
 order by c.last_customer_at desc limit greatest(1,least(coalesce(p_limit,12),30))
$$;
revoke all on function public.extra_web_faq_due(integer) from public,anon,authenticated;
grant execute on function public.extra_web_faq_due(integer) to service_role;

create or replace function public.extra_web_faq_reply(p_chat_id uuid,p_message_id bigint,p_show_id text,p_date date,p_time text,p_venue text,p_prices jsonb,p_body text)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
declare c public.extra_support_chats%rowtype; latest public.extra_support_messages%rowtype;
begin
 if p_body is null or length(p_body)<2 or length(p_body)>1200 then return false; end if;
 perform pg_advisory_xact_lock(48723,8015);
 select * into c from public.extra_support_chats where id=p_chat_id for update;
 if not found or c.channel<>'website' or c.status<>'open' or c.ai_mode<>'auto'
 or c.ai_admin_paused or c.assigned_staff_id is not null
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
end $$;
revoke all on function public.extra_web_faq_reply(uuid,bigint,text,date,text,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.extra_web_faq_reply(uuid,bigint,text,date,text,text,jsonb,text) to service_role;
