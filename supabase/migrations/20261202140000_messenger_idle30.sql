-- Stage 3 is the existing first-reminder slot. Sharing it with the fast path
-- keeps a silent turn from receiving both the 30-second and 3-minute prompts.
create or replace function public.extra_messenger_ai_idle30_candidates(
  p_page_id text, p_job_id uuid default null, p_own_claim uuid default null
) returns table(job_id uuid,chat_id uuid,customer_message_id bigint,anchor_reply_id bigint,
                customer_body text,due_at timestamptz)
language sql stable security invoker set search_path='' as $$
  select j.id,c.id,cm.id,a.id,cm.body,o.sent_at + interval '30 seconds'
  from public.extra_messenger_ai_outbox o
  join public.extra_messenger_ai_jobs j on j.id=o.job_id and j.kind='inbound' and j.state='done'
  join public.extra_support_chats c on c.id=j.chat_id and c.id=o.chat_id
  join public.extra_messenger_ai_settings s on s.page_id=c.messenger_page_id
  join public.extra_messenger_ai_state st on st.chat_id=c.id
  join public.extra_support_messages cm on cm.id=j.source_message_id and cm.chat_id=c.id and cm.sender='customer'
  join public.extra_support_messages a on a.external_message_id=o.external_message_id and a.chat_id=c.id
  where c.messenger_page_id=p_page_id and c.channel='messenger' and c.status='open' and c.ai_mode='auto'
    and c.assigned_staff_id is null and c.ai_started_at is not null and s.enabled and s.short_followups_enabled
    and c.messenger_psid ~ '^[0-9]{5,80}$' and cm.created_at > now()-interval '23 hours 59 minutes'
    and st.status='in_progress' and st.current_order_code is null
    and (p_job_id is null or j.id=p_job_id)
    and o.state='sent' and o.purpose in ('reply','quote') and o.order_code is null
    and o.dedupe_key not like '%:short-tip' and o.sent_at between now()-interval '150 seconds' and now()
    and (p_job_id is not null or o.sent_at <= now()-interval '30 seconds')
    and a.sender='staff' and a.staff_name='EXTRA AI' and a.id>cm.id
    and not exists(select 1 from public.extra_support_messages n where n.chat_id=c.id and
        (n.id>a.id or (n.id>cm.id and (n.sender='customer' or n.staff_name is distinct from 'EXTRA AI'))))
    and not exists(select 1 from public.extra_messenger_ai_jobs n where n.chat_id=c.id and n.state in ('queued','running'))
    and not exists(select 1 from public.extra_messenger_ai_outbox n where n.chat_id=c.id and n.state in ('sending','uncertain'))
    and not exists(select 1 from public.extra_messenger_ai_followup_ledger f where f.chat_id=c.id
        and f.customer_message_id=cm.id and f.stage=3 and f.id is distinct from p_own_claim)
  order by o.sent_at,c.id limit 32
$$;

create or replace function public.extra_messenger_ai_idle30_claim(
  p_page_id text, p_job_id uuid, p_anchor_reply_id bigint, p_claim_id uuid default null, p_token uuid default null
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.extra_support_chats%rowtype; d record; l public.extra_messenger_ai_followup_ledger%rowtype;
begin
  select chats.* into c from public.extra_support_chats chats
    join public.extra_messenger_ai_jobs j on j.chat_id=chats.id
    where j.id=p_job_id and chats.messenger_page_id=p_page_id for update of chats;
  if not found then return null; end if;
  select * into d from public.extra_messenger_ai_idle30_candidates(p_page_id,p_job_id,p_claim_id);
  if not found or d.anchor_reply_id<>p_anchor_reply_id or d.due_at>clock_timestamp() then return null; end if;
  if p_claim_id is null then
    insert into public.extra_messenger_ai_followup_ledger(chat_id,customer_message_id,anchor_reply_id,stage)
      values(c.id,d.customer_message_id,d.anchor_reply_id,3)
      on conflict(chat_id,customer_message_id,stage) do nothing returning * into l;
    if not found then return null; end if;
    return jsonb_build_object('id',l.id,'token',l.claim_token);
  end if;
  if exists(select 1 from public.extra_messenger_ai_followup_ledger f where f.id=p_claim_id
      and f.chat_id=c.id and f.customer_message_id=d.customer_message_id and f.anchor_reply_id=d.anchor_reply_id
      and f.stage=3 and f.state='sending' and f.claim_token=p_token
      and f.created_at>clock_timestamp()-interval '45 seconds') then
    return jsonb_build_object('psid',c.messenger_psid);
  end if;
  return null;
end;
$$;

create or replace function public.extra_messenger_ai_followup_stage(
  p_anchor timestamptz,p_first_sent timestamptz,p_first_state text,p_now timestamptz
) returns smallint language sql immutable security invoker set search_path='' as $$
 select case
 when p_first_state is null and p_first_sent is null and p_anchor>p_now-interval '60 minutes'
   and p_anchor<=p_now-interval '3 minutes' then 3::smallint
 when p_first_state='sent' and p_first_sent>=p_anchor+interval '30 seconds'
   and p_anchor>=p_now-interval '120 minutes' and p_anchor<=p_now-interval '60 minutes'
   and p_first_sent<=p_now-interval '57 minutes' then 60::smallint
 else null::smallint end
$$;

revoke all on function public.extra_messenger_ai_idle30_candidates(text,uuid,uuid),
 public.extra_messenger_ai_idle30_claim(text,uuid,bigint,uuid,uuid) from public,anon,authenticated;
grant execute on function public.extra_messenger_ai_idle30_candidates(text,uuid,uuid),
 public.extra_messenger_ai_idle30_claim(text,uuid,bigint,uuid,uuid) to service_role;
