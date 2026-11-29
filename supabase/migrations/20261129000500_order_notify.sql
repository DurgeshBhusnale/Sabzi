-- Buyer shop revamp: order notifications (spec §5.5).
--   * buyer: vendor/system moved an order (accept, reject, new price, expiry, delivered, not delivered)
--   * vendor: buyer cancelled or answered a new price; throttled "new orders waiting" ping (30 min)
--   * arrival: buyers with a confirmed order for that visit get "with your order" (handled in `notify`)
-- notify_context is re-created with every earlier branch unchanged plus the order branches.

create or replace function public.notify_context(p_kind text, p_ref uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
  elsif p_kind = 'request_reply' then
    select jsonb_build_object(
      'request', jsonb_build_object('id', q.id, 'status', q.status, 'qty', q.qty, 'item', coalesce(i.name, q.free_text),
        'for_date', q.for_date, 'price', q.quoted_price, 'unit', q.quoted_unit, 'slot_start', q.slot_start,
        'missed_reason', q.missed_reason),
      'vendor', jsonb_build_object('id', ve.user_id, 'display_name', ve.display_name, 'verified', ve.status = 'verified'),
      'recipients', jsonb_build_array(jsonb_build_object(
          'user_id', q.buyer_id, 'push_token', p.push_token, 'prefs', p.notify_prefs, 'deleted', p.deleted_at is not null,
          'notify_requests', coalesce((select bool_or(f.notify_requests) from public.follows f where f.buyer_id = q.buyer_id and f.vendor_id = q.vendor_id), true))))
    into v
    from public.requests q
    join public.vendors ve on ve.user_id = q.vendor_id
    join public.profiles p on p.user_id = q.buyer_id
    left join public.items i on i.id = q.item_id
    where q.id = p_ref;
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
  elsif p_kind = 'vendor_requests' then
    select jsonb_build_object(
      'vendor', jsonb_build_object('id', ve.user_id, 'display_name', ve.display_name, 'verified', ve.status = 'verified'),
      'groups', coalesce((select jsonb_agg(jsonb_build_object('name', x.name, 'count', x.n))
                 from (select coalesce(i.name, initcap(q.free_text)) as name, count(*) as n
                         from public.requests q left join public.items i on i.id = q.item_id
                        where q.vendor_id = ve.user_id and q.slot_start > now() and q.status = 'open'
                        group by 1) x), '[]'::jsonb),
      'recipients', jsonb_build_array(jsonb_build_object('user_id', vp.user_id, 'push_token', vp.push_token, 'prefs', vp.notify_prefs, 'deleted', vp.deleted_at is not null)))
    into v
    from public.vendors ve join public.profiles vp on vp.user_id = ve.user_id
    where ve.user_id = p_ref;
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
end $$;

revoke execute on function public.notify_context(text, uuid) from public, anon, authenticated;
grant execute on function public.notify_context(text, uuid) to service_role;

-- ---------------------------------------------------------------- triggers
create table if not exists private.order_pings (vendor_id uuid primary key, last_at timestamptz not null);

create or replace function private.on_order_created() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  insert into private.order_pings as op (vendor_id, last_at) values (new.vendor_id, now())
  on conflict (vendor_id) do update set last_at = now() where op.last_at < now() - interval '30 minutes';
  get diagnostics n = row_count;
  if n > 0 then perform private.enqueue_notify('vendor_orders', new.vendor_id); end if;
  return null;
end $$;
create trigger orders_created_notify after insert on public.orders for each row execute function private.on_order_created();

create or replace function private.on_order_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = old.status then return null; end if;
  if new.last_actor in ('vendor', 'system') then
    -- A delivery mark that is undone ("reset" back to confirmed) is not news for the buyer.
    if new.status in ('confirmed', 'price_changed', 'rejected', 'expired', 'delivered', 'not_delivered')
       and not (new.status = 'confirmed' and old.status in ('delivered', 'not_delivered')) then
      perform private.enqueue_notify('order', new.id);
    end if;
  elsif new.last_actor = 'buyer' then
    if new.status = 'cancelled' and old.status = 'price_changed' then
      perform private.enqueue_notify('vendor_order_price_declined', new.id);
    elsif new.status = 'cancelled' then
      perform private.enqueue_notify('vendor_order_cancelled', new.id);
    elsif new.status = 'confirmed' and old.status = 'price_changed' then
      perform private.enqueue_notify('vendor_order_price_accepted', new.id);
    end if;
  end if;
  return null;
end $$;
create trigger orders_status_notify after update of status on public.orders for each row execute function private.on_order_status();

revoke execute on function private.on_order_created(), private.on_order_status() from public, anon, authenticated;
