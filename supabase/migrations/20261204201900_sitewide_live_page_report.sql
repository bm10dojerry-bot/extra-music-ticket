alter table public.extra_live_visitors add column if not exists page_context jsonb;

create or replace function public.extra_record_live_page(
 p_session_id uuid, p_show_id text, p_stage text, p_seen timestamptz, p_context jsonb
) returns void language sql security invoker set search_path = '' as $$
 insert into public.extra_live_visitors(session_id,show_id,stage,last_seen,page_context)
 values(p_session_id,p_show_id,p_stage,p_seen,p_context)
 on conflict(session_id) do update set
  show_id=excluded.show_id, stage=excluded.stage, last_seen=excluded.last_seen, page_context=excluded.page_context
 where public.extra_live_visitors.last_seen <= excluded.last_seen;
$$;

create or replace function public.extra_live_page_report()
returns jsonb language sql stable security invoker set search_path = '' as $$
 select jsonb_build_object('checkedAt',now(),'rows',coalesce(jsonb_agg(to_jsonb(grouped)), '[]'::jsonb))
 from (
  select page_context->>'page' as page, show_id as "showId", page_context->>'offer' as offer,
   page_context->'region' as region, stage, count(*) as sessions
  from public.extra_live_visitors where last_seen >= now() - interval '75 seconds'
  group by 1,2,3,4,5
 ) grouped;
$$;
revoke all on function public.extra_record_live_page(uuid,text,text,timestamptz,jsonb), public.extra_live_page_report() from public, anon, authenticated;
grant execute on function public.extra_record_live_page(uuid,text,text,timestamptz,jsonb), public.extra_live_page_report() to service_role;
