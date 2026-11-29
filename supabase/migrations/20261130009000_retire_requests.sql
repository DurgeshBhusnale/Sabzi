-- Buyer shop revamp, last step: retire the request flow (spec §6 "Requests are retired").
-- Orders replaced requests in the base PR (#35); every screen now uses orders (#36, #37, #38).
-- The rows are test data and are not migrated (owner, 2026-11-29). Kept: request_cutoff (order cutoffs),
-- the request_miss_reason enum (orders.missed_reason) and follows.notify_requests (old switch, unused).

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from cron.job where jobname = 'vendor-request-digest') then
    perform cron.unschedule('vendor-request-digest');
  end if;
end $$;

drop function if exists public.create_request(uuid, uuid, uuid, text, text, text, uuid, date);
drop function if exists public.answer_request(text, public.request_status, date, uuid, numeric, public.price_unit, text);
drop function if exists public.cancel_request(uuid);
drop function if exists public.respond_to_quote(uuid, boolean);
drop function if exists public.mark_delivery(uuid[], text, public.request_miss_reason);
drop function if exists public.report_not_received(uuid);
drop function if exists public.my_requests();
drop function if exists public.request_slots(uuid, uuid);
drop function if exists private.enqueue_vendor_request_digests();

drop view if exists public.v_vendor_requests;
drop table if exists public.requests; -- its triggers and policies go with it
drop function if exists public.guard_open_requests();
drop function if exists private.on_request_answer();
drop function if exists private.on_request_created();
drop table if exists private.request_pings;
drop type if exists public.request_status;

-- Account deletion no longer touches requests (open orders are cancelled by the orders trigger).
CREATE OR REPLACE FUNCTION public.delete_my_account()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  update public.profiles set deleted_at = now(), name = null, email = null, email_verified = false, push_token = null
   where user_id = v_uid;
  delete from public.follows where buyer_id = v_uid;
  delete from public.buyer_societies where buyer_id = v_uid;
  delete from public.waitlist where user_id = v_uid;
  update public.vendors set status = 'suspended', status_reason = 'account_deleted', allow_calls = false,
         vehicle_no = null, pmc_vendor_id = null, pmc_doc_path = null,
         display_name = 'Former vendor', photo_path = null
   where user_id = v_uid;
  update public.daily_menus set stock_photo_path = null where vendor_id = v_uid;
  update public.stops set active = false where vendor_id = v_uid;
  delete from public.notifications where user_id = v_uid;
  delete from public.app_opens where user_id = v_uid;
  delete from public.action_log where user_id = v_uid;
  update public.vendor_page_views set viewer_id = null where viewer_id = v_uid;
  update auth.users set phone = null, email = null, email_change = '', phone_change = '',
         raw_user_meta_data = '{}'::jsonb, banned_until = 'infinity'
   where id = v_uid;
  delete from auth.identities where user_id = v_uid;
  delete from auth.sessions where user_id = v_uid;
  delete from auth.refresh_tokens where user_id = v_uid::text;
end $function$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- notify_context without the request_reply and vendor_requests branches.
CREATE OR REPLACE FUNCTION public.notify_context(p_kind text, p_ref uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v jsonb;
begin
  if p_kind = 'stop_event' then
    select jsonb_build_object(
      'event', jsonb_build_object('id', e.id, 'type', e.type, 'created_at', e.created_at),
      'vendor', jsonb_build_object('id', ve.user_id, 'display_name', ve.display_name, 'verified', ve.status = 'verified'),
      'gate', jsonb_build_object('id', g.id, 'name', g.name),
      'society', jsonb_build_object('id', s.id, 'name', s.name),
      'menu', public.menu_json(e.vendor_id, (e.created_at at time zone 'Asia/Kolkata')::date),
      'recipients', coalesce((select jsonb_agg(jsonb_build_object(
          'user_id', f.buyer_id, 'push_token', p.push_token, 'notify_arrival', f.notify_arrival, 'notify_deals', f.notify_deals,
          'notify_requests', f.notify_requests, 'prefs', p.notify_prefs, 'deleted', p.deleted_at is not null))
        from public.follows f join public.profiles p on p.user_id = f.buyer_id
        where f.vendor_id = e.vendor_id and f.society_id = s.id), '[]'::jsonb)
      -- Buyer shop revamp: buyers with a confirmed order for this visit ("arrival with your order").
      || coalesce((select jsonb_agg(jsonb_build_object(
          'user_id', o.buyer_id, 'push_token', p.push_token, 'prefs', p.notify_prefs, 'deleted', p.deleted_at is not null,
          'order_buyer', true, 'order_id', o.id, 'fulfilment', o.fulfilment))
        from public.orders o join public.stops st on st.id = o.stop_id join public.profiles p on p.user_id = o.buyer_id
        where o.vendor_id = e.vendor_id and st.gate_id = e.gate_id and o.status = 'confirmed'
          and o.slot_date = (e.created_at at time zone 'Asia/Kolkata')::date), '[]'::jsonb))
    into v
    from public.stop_events e
    join public.vendors ve on ve.user_id = e.vendor_id
    join public.gates g on g.id = e.gate_id
    join public.societies s on s.id = g.society_id
    where e.id = p_ref;
  elsif p_kind = 'deal' then
    select jsonb_build_object(
      'deal', jsonb_build_object('id', d.id, 'date', d.date),
      'vendor', jsonb_build_object('id', ve.user_id, 'display_name', ve.display_name, 'verified', ve.status = 'verified'),
      'menu', public.menu_json(d.vendor_id, d.date),
      'recipients', coalesce((select jsonb_agg(distinct jsonb_build_object(
          'user_id', f.buyer_id, 'push_token', p.push_token, 'notify_arrival', f.notify_arrival, 'notify_deals', f.notify_deals,
          'notify_requests', f.notify_requests, 'prefs', p.notify_prefs, 'deleted', p.deleted_at is not null, 'society_id', f.society_id))
        from public.stops st
        join public.gates g on g.id = st.gate_id
        join public.follows f on f.vendor_id = st.vendor_id and f.society_id = g.society_id
        join public.profiles p on p.user_id = f.buyer_id
        where st.vendor_id = d.vendor_id and st.active and extract(isodow from d.date)::smallint = any(st.days_of_week)
          and not exists (select 1 from public.stop_skips k where k.stop_id = st.id and k.date = d.date)
          and not exists (select 1 from public.stop_events le where le.vendor_id = st.vendor_id and le.gate_id = st.gate_id
                           and le.type = 'left' and (le.created_at at time zone 'Asia/Kolkata')::date = d.date)), '[]'::jsonb))
    into v
    from public.deals d join public.vendors ve on ve.user_id = d.vendor_id
    where d.id = p_ref;
  elsif p_kind = 'rating' then
    select jsonb_build_object(
      'review', jsonb_build_object('id', r.id, 'stars', r.stars, 'tags', r.tags, 'text', r.text,
        'society', (select s.name from public.follows f join public.societies s on s.id = f.society_id
                     where f.buyer_id = r.buyer_id and f.vendor_id = r.vendor_id order by f.created_at limit 1)),
      'vendor', jsonb_build_object('id', ve.user_id, 'display_name', ve.display_name, 'verified', ve.status = 'verified'),
      'recipients', jsonb_build_array(jsonb_build_object('user_id', vp.user_id, 'push_token', vp.push_token, 'prefs', vp.notify_prefs, 'deleted', vp.deleted_at is not null)))
    into v
    from public.reviews r
    join public.vendors ve on ve.user_id = r.vendor_id
    join public.profiles vp on vp.user_id = r.vendor_id
    where r.id = p_ref;
  elsif p_kind = 'society_added' then
    -- No vendor involved: the society the admin linked, and everyone in this "mark as added" batch.
    select jsonb_build_object(
      'society', jsonb_build_object('id', s.id, 'name', s.name),
      'requested_name', (select w.society_name from public.waitlist w where w.resolve_batch = p_ref limit 1),
      'recipients', coalesce((select jsonb_agg(distinct jsonb_build_object(
          'user_id', w.user_id, 'push_token', p.push_token, 'prefs', p.notify_prefs, 'deleted', p.deleted_at is not null))
        from public.waitlist w join public.profiles p on p.user_id = w.user_id
        where w.resolve_batch = p_ref), '[]'::jsonb))
    into v
    from public.societies s
    where s.id = (select w.resolved_society_id from public.waitlist w where w.resolve_batch = p_ref limit 1);
  elsif p_kind = 'order' then
    -- Buyer: the vendor or the system moved the order (accept, reject, new price, expiry, delivery).
    select jsonb_build_object(
      'order', jsonb_build_object('id', o.id, 'number', o.number, 'status', o.status, 'total', o.total,
        'vendor_note', o.vendor_note, 'slot_start', o.slot_start, 'missed_reason', o.missed_reason),
      'vendor', jsonb_build_object('id', ve.user_id, 'display_name', ve.display_name, 'verified', true),
      'society', jsonb_build_object('id', o.society_id, 'name', (select s.name from public.societies s where s.id = o.society_id)),
      'recipients', jsonb_build_array(jsonb_build_object(
          'user_id', o.buyer_id, 'push_token', p.push_token, 'prefs', p.notify_prefs, 'deleted', p.deleted_at is not null)))
    into v
    from public.orders o
    join public.vendors ve on ve.user_id = o.vendor_id
    join public.profiles p on p.user_id = o.buyer_id
    where o.id = p_ref;
  elsif p_kind in ('vendor_order_cancelled', 'vendor_order_price_accepted', 'vendor_order_price_declined') then
    -- Vendor: the buyer cancelled or answered a new price. Sent even if the vendor was suspended meanwhile.
    select jsonb_build_object(
      'order', jsonb_build_object('id', o.id, 'number', o.number, 'status', o.status, 'total', o.total,
        'vendor_note', o.vendor_note, 'slot_start', o.slot_start, 'missed_reason', o.missed_reason,
        'event', substr(p_kind, 14),
        'buyer_name', case when bp.deleted_at is not null or bp.name is null then 'A buyer' else trim(bp.name) end),
      'vendor', jsonb_build_object('id', ve.user_id, 'display_name', ve.display_name, 'verified', true),
      'recipients', jsonb_build_array(jsonb_build_object(
          'user_id', vp.user_id, 'push_token', vp.push_token, 'prefs', vp.notify_prefs, 'deleted', vp.deleted_at is not null)))
    into v
    from public.orders o
    join public.vendors ve on ve.user_id = o.vendor_id
    join public.profiles vp on vp.user_id = o.vendor_id
    join public.profiles bp on bp.user_id = o.buyer_id
    where o.id = p_ref;
  elsif p_kind = 'vendor_orders' then
    -- Vendor ping: how many orders wait for an answer.
    select jsonb_build_object(
      'vendor', jsonb_build_object('id', ve.user_id, 'display_name', ve.display_name, 'verified', ve.status = 'verified'),
      'order_count', (select count(*) from public.orders o where o.vendor_id = ve.user_id and o.status = 'placed' and o.slot_start > now()),
      'recipients', jsonb_build_array(jsonb_build_object('user_id', vp.user_id, 'push_token', vp.push_token, 'prefs', vp.notify_prefs, 'deleted', vp.deleted_at is not null)))
    into v
    from public.vendors ve join public.profiles vp on vp.user_id = ve.user_id
    where ve.user_id = p_ref;
  else
    raise exception 'unknown_kind';
  end if;
  return v;
end $function$;
revoke execute on function public.notify_context(text, uuid) from public, anon, authenticated;
grant execute on function public.notify_context(text, uuid) to service_role;
