-- Vendor revamp 4/4 (2026-12-06, spec §7; owner: every new order notifies the vendor).
--   * notif_type gains 'vendor_new_order', and the four order kinds the notify function has sent since the shop revamp
--     but that were never added to the enum ('order_update', 'vendor_order_update', 'vendor_new_orders',
--     'order_arrival'). Without them the in-app row insert failed and those pushes were never sent.
--   * notify_context: every branch unchanged from 20261207000400_membership_reminders, plus 'vendor_order_new'
--     (ref = order id): order number, total, slot, hand-over, society, line count and the buyer's first name.
--   * private.on_order_created: one notify call per new order (was a ping at most every 30 min). The 'vendor_orders'
--     branch stays for calls already queued; private.order_pings is no longer written.

alter type public.notif_type add value if not exists 'order_update';
alter type public.notif_type add value if not exists 'vendor_order_update';
alter type public.notif_type add value if not exists 'vendor_new_orders';
alter type public.notif_type add value if not exists 'order_arrival';
alter type public.notif_type add value if not exists 'vendor_new_order';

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
  elsif p_kind = 'vendor_order_new' then
    -- Vendor revamp (2026-12-06): one push per new order, with its own sound. Buyer first name only, never a phone.
    select jsonb_build_object(
      'order', jsonb_build_object('id', o.id, 'number', o.number, 'status', o.status, 'total', o.total,
        'vendor_note', null, 'slot_start', o.slot_start, 'missed_reason', null, 'fulfilment', o.fulfilment,
        'society_name', s.name,
        'line_count', (select count(*) from public.order_items oi where oi.order_id = o.id),
        'buyer_name', case when bp.deleted_at is not null or bp.name is null then 'A buyer' else split_part(trim(bp.name), ' ', 1) end),
      'vendor', jsonb_build_object('id', ve.user_id, 'display_name', ve.display_name, 'verified', true),
      'recipients', jsonb_build_array(jsonb_build_object(
          'user_id', vp.user_id, 'push_token', vp.push_token, 'prefs', vp.notify_prefs, 'deleted', vp.deleted_at is not null)))
    into v
    from public.orders o
    join public.vendors ve on ve.user_id = o.vendor_id
    join public.profiles vp on vp.user_id = o.vendor_id
    join public.profiles bp on bp.user_id = o.buyer_id
    join public.societies s on s.id = o.society_id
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
  elsif p_kind = 'item_review' then
    -- Vendor: the team approved or turned down one of his own products (sent before verification too).
    select jsonb_build_object(
      'item', jsonb_build_object('id', i.id, 'name', i.name, 'status', i.review_status, 'reason', i.review_reason),
      'vendor', jsonb_build_object('id', ve.user_id, 'display_name', ve.display_name, 'verified', true),
      'recipients', jsonb_build_array(jsonb_build_object('user_id', vp.user_id, 'push_token', vp.push_token, 'prefs', vp.notify_prefs, 'deleted', vp.deleted_at is not null)))
    into v
    from public.items i
    join public.vendors ve on ve.user_id = i.created_by
    join public.profiles vp on vp.user_id = ve.user_id
    where i.id = p_ref and i.is_custom and i.review_status in ('approved', 'rejected');
  elsif p_kind = 'membership' then
    -- Membership expiry reminder (2026-12-05): the latest reminder recorded for this membership.
    select jsonb_build_object(
      'membership', jsonb_build_object('id', m.id, 'role', m.role, 'ends_at', m.ends_at,
        'reminder', (select r.kind from public.membership_reminders r where r.membership_id = m.id order by r.sent_at desc limit 1)),
      'recipients', jsonb_build_array(jsonb_build_object('user_id', p.user_id, 'push_token', p.push_token, 'prefs', p.notify_prefs,
        'deleted', p.deleted_at is not null)))
    into v
    from public.memberships m
    join public.profiles p on p.user_id = m.user_id
    where m.id = p_ref and exists (select 1 from public.membership_reminders r where r.membership_id = m.id);
  else
    raise exception 'unknown_kind';
  end if;
  return v;
end $function$;
revoke execute on function public.notify_context(text, uuid) from public, anon, authenticated;
grant execute on function public.notify_context(text, uuid) to service_role;

create or replace function private.on_order_created() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.enqueue_notify('vendor_order_new', new.id);
  return null;
end $$;
revoke execute on function private.on_order_created() from public, anon, authenticated;
