-- Buyer shop revamp: orders (one per cart, one vendor) that the vendor accepts, rejects or re-prices.
-- Spec §5.1–5.6. Requests stay untouched here; lane 3 retires them later.

create type public.order_status as enum ('placed', 'price_changed', 'confirmed', 'rejected', 'cancelled', 'expired', 'delivered', 'not_delivered');
create type public.order_fulfilment as enum ('pickup', 'door');

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  buyer_id uuid not null references public.profiles(user_id) on delete cascade,
  vendor_id uuid not null references public.vendors(user_id) on delete cascade,
  society_id uuid not null references public.societies(id) on delete cascade,
  stop_id uuid references public.stops(id) on delete set null,
  gate_name text,
  slot_date date not null,
  slot_start timestamptz not null,
  slot_end timestamptz not null,
  cutoff_at timestamptz not null,
  fulfilment public.order_fulfilment not null,
  address_label text,
  address_tower text,
  address_flat text,
  buyer_note text check (buyer_note is null or char_length(buyer_note) <= 140),
  vendor_note text check (vendor_note is null or char_length(vendor_note) <= 140),
  status public.order_status not null default 'placed',
  last_actor text not null default 'buyer' check (last_actor in ('buyer', 'vendor', 'system')),
  total numeric(9,2) not null check (total >= 0),
  final_amount numeric(9,2) check (final_amount is null or final_amount between 0 and 99999),
  missed_reason public.request_miss_reason,
  client_id uuid,
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  confirmed_at timestamptz,
  closed_at timestamptz,
  delivered_at timestamptz,
  buyer_disputed_at timestamptz,
  updated_at timestamptz not null default now()
);
create index orders_buyer_idx on public.orders(buyer_id, slot_start desc);
create index orders_vendor_slot_idx on public.orders(vendor_id, slot_start);
create index orders_open_idx on public.orders(slot_start) where status in ('placed', 'price_changed', 'confirmed');
create unique index orders_client_uniq on public.orders(buyer_id, client_id) where client_id is not null;

create table public.order_items (
  order_id uuid not null references public.orders(id) on delete cascade,
  item_id uuid not null references public.items(id),
  name text not null,
  image_path text,
  unit public.price_unit not null,
  qty numeric(6,2) not null check (qty > 0),
  unit_price numeric(7,2) not null check (unit_price between 1 and 999),
  vendor_price numeric(7,2) check (vendor_price is null or vendor_price between 1 and 999),
  line_total numeric(9,2) not null check (line_total >= 0),
  sort int not null default 0,
  primary key (order_id, item_id)
);

alter table public.orders enable row level security;
alter table public.order_items enable row level security;
-- Reads go through the RPCs below; direct table reads are limited to the two parties and admins.
create policy orders_select on public.orders for select to authenticated
  using (buyer_id = auth.uid() or vendor_id = auth.uid() or public.is_admin());
create policy order_items_select on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id
                  and (o.buyer_id = auth.uid() or o.vendor_id = auth.uid() or public.is_admin())));
revoke all on public.orders, public.order_items from anon;
revoke insert, update, delete on public.orders, public.order_items from authenticated;
grant select on public.orders, public.order_items to authenticated;

create trigger orders_touch before update on public.orders for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- helpers
-- 6-character order number, e.g. K7Q2M9 (shown as #K7Q2M9).
create or replace function private.new_order_number() returns text
language plpgsql volatile set search_path = '' as $$
declare
  v_alpha constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  v text;
begin
  loop
    v := '';
    for i in 1..6 loop
      v := v || substr(v_alpha, 1 + floor(random() * length(v_alpha))::int, 1);
    end loop;
    exit when not exists (select 1 from public.orders where number = v);
  end loop;
  return v;
end $$;

-- Valid quantity for a unit: kg in 250 g steps (0.25–20), everything else whole counts 1–50.
create or replace function public.order_qty_ok(p_unit public.price_unit, p_qty numeric) returns boolean
language sql immutable set search_path = '' as $$
  select case when p_qty is null then false
              when p_unit = 'kg' then p_qty between 0.25 and 20 and (p_qty * 4) = trunc(p_qty * 4)
              else p_qty between 1 and 50 and p_qty = trunc(p_qty) end
$$;

-- Status as the buyer and vendor should see it (expiry is also written by a job; reads never wait for it).
create or replace function public.order_effective_status(p_status public.order_status, p_slot_start timestamptz) returns text
language sql stable set search_path = '' as $$
  select case when p_status in ('placed', 'price_changed') and p_slot_start <= now() then 'expired' else p_status::text end
$$;

create or replace function public.order_lines_json(p_order_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'item_id', oi.item_id, 'name', oi.name, 'image_path', oi.image_path, 'unit', oi.unit, 'qty', oi.qty,
      'unit_price', oi.unit_price, 'vendor_price', oi.vendor_price, 'line_total', oi.line_total) order by oi.sort, oi.name), '[]'::jsonb)
    from public.order_items oi where oi.order_id = p_order_id
$$;

-- ---------------------------------------------------------------- buyer: place an order
create or replace function public.place_order(p_vendor_id uuid, p_society_id uuid, p_stop_id uuid, p_date date,
  p_fulfilment text, p_items jsonb, p_note text default null, p_client_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_role('buyer');
  v_seen jsonb := public.action_seen(p_client_id);
  v_slot jsonb;
  v_menu jsonb;
  v_addr record;
  v_order uuid;
  v_number text;
  v_total numeric := 0;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  e jsonb;
  m jsonb;
  v_qty numeric;
  v_sort int := 0;
begin
  if v_seen is not null then return v_seen; end if;
  if p_client_id is not null then
    select jsonb_build_object('order_id', o.id, 'number', o.number, 'status', o.status) into v_seen
      from public.orders o where o.buyer_id = v_uid and o.client_id = p_client_id;
    if v_seen is not null then return v_seen; end if;
  end if;
  if p_fulfilment not in ('pickup', 'door') then raise exception 'invalid_fulfilment'; end if;
  if v_note is not null and char_length(v_note) > 140 then raise exception 'note_too_long'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'invalid_items'; end if;
  if jsonb_array_length(p_items) > 30 then raise exception 'too_many_lines'; end if;
  if (select count(distinct x->>'item_id') from jsonb_array_elements(p_items) x) <> jsonb_array_length(p_items) then
    raise exception 'invalid_items';
  end if;

  select s into v_slot from jsonb_array_elements(public.order_slots(p_vendor_id, p_society_id)) s
   where (s->>'stop_id')::uuid = p_stop_id and (s->>'date')::date = p_date;
  if v_slot is null then raise exception 'slot_closed'; end if;

  select b.label, b.tower, b.flat_no into v_addr from public.buyer_societies b where b.buyer_id = v_uid and b.society_id = p_society_id;
  if not found then raise exception 'society_not_saved'; end if;
  if p_fulfilment = 'door' then
    if not exists (select 1 from public.vendors v where v.user_id = p_vendor_id and v.delivery_available) then raise exception 'door_unavailable'; end if;
    if v_addr.flat_no is null then raise exception 'address_incomplete'; end if;
  end if;

  if (select count(*) from public.orders o where o.buyer_id = v_uid and o.status in ('placed', 'price_changed', 'confirmed')
        and o.slot_start > now()) >= 5 then
    raise exception 'too_many_open_orders';
  end if;

  v_menu := public.shop_menu(p_vendor_id);
  if v_menu is null then raise exception 'item_unavailable'; end if;

  v_number := private.new_order_number();
  insert into public.orders (number, buyer_id, vendor_id, society_id, stop_id, gate_name, slot_date, slot_start, slot_end, cutoff_at,
                             fulfilment, address_label, address_tower, address_flat, buyer_note, total, client_id)
  values (v_number, v_uid, p_vendor_id, p_society_id, p_stop_id, v_slot->>'gate_name', p_date, (v_slot->>'slot_start')::timestamptz,
          (v_slot->>'slot_end')::timestamptz, (v_slot->>'cutoff_at')::timestamptz, p_fulfilment::public.order_fulfilment,
          v_addr.label, v_addr.tower, v_addr.flat_no, v_note, 0, p_client_id)
  returning id into v_order;

  for e in select * from jsonb_array_elements(p_items) loop
    select x into m from jsonb_array_elements(v_menu->'items') x where x->>'item_id' = e->>'item_id';
    if m is null then raise exception 'item_unavailable'; end if;
    if (m->>'sold_out')::boolean and p_date = public.ist_today() then raise exception 'item_unavailable'; end if;
    begin
      v_qty := (e->>'qty')::numeric;
    exception when others then
      raise exception 'invalid_qty';
    end;
    if not public.order_qty_ok((m->>'unit')::public.price_unit, v_qty) then raise exception 'invalid_qty'; end if;
    v_sort := v_sort + 1;
    insert into public.order_items (order_id, item_id, name, image_path, unit, qty, unit_price, line_total, sort)
    values (v_order, (m->>'item_id')::uuid, m->>'name', m->>'image_path', (m->>'unit')::public.price_unit, v_qty,
            (m->>'price')::numeric, round((m->>'price')::numeric * v_qty), v_sort);
    v_total := v_total + round((m->>'price')::numeric * v_qty);
  end loop;
  update public.orders set total = v_total where id = v_order;

  return public.action_record(p_client_id, 'place_order',
    jsonb_build_object('order_id', v_order, 'number', v_number, 'status', 'placed'));
end $$;

-- ---------------------------------------------------------------- buyer: cancel, answer a new price, dispute
create or replace function public.cancel_order(p_order_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_role('buyer');
  o record;
begin
  select * into o from public.orders where id = p_order_id and buyer_id = v_uid for update;
  if o.id is null then raise exception 'order_not_found'; end if;
  if not ((o.status in ('placed', 'price_changed') and o.slot_start > now())
          or (o.status = 'confirmed' and o.cutoff_at > now())) then
    raise exception 'order_closed';
  end if;
  update public.orders set status = 'cancelled', last_actor = 'buyer', closed_at = now() where id = p_order_id;
end $$;

create or replace function public.respond_to_price(p_order_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_role('buyer');
  o record;
begin
  select * into o from public.orders where id = p_order_id and buyer_id = v_uid for update;
  if o.id is null then raise exception 'order_not_found'; end if;
  if o.status <> 'price_changed' or o.slot_start <= now() then raise exception 'order_closed'; end if;
  if p_accept then
    update public.orders set status = 'confirmed', last_actor = 'buyer', confirmed_at = now() where id = p_order_id;
  else
    update public.orders set status = 'cancelled', last_actor = 'buyer', closed_at = now() where id = p_order_id;
  end if;
end $$;

create or replace function public.report_order_not_received(p_order_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_role('buyer');
  o record;
begin
  select * into o from public.orders where id = p_order_id and buyer_id = v_uid for update;
  if o.id is null then raise exception 'order_not_found'; end if;
  if o.status <> 'delivered' or o.buyer_disputed_at is not null or o.delivered_at < now() - interval '24 hours' then
    raise exception 'dispute_closed';
  end if;
  update public.orders set buyer_disputed_at = now() where id = p_order_id;
  insert into public.reports (reporter_id, vendor_id, reason, text)
  values (v_uid, o.vendor_id, 'other',
          format('Order #%s marked delivered but not received (visit %s, total ₹%s).', o.number,
                 to_char(o.slot_start at time zone 'Asia/Kolkata', 'DD Mon HH12:MI AM'), o.total::int));
end $$;

-- ---------------------------------------------------------------- vendor: accept / reject / change price
create or replace function public.answer_order(p_order_id uuid, p_action text, p_note text default null, p_prices jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.vendor_active_id();
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  o record;
  e jsonb;
  v_price numeric;
  v_raised boolean := false;
  v_total numeric;
  v_status public.order_status;
begin
  if p_action not in ('accept', 'reject', 'reprice') then raise exception 'invalid_action'; end if;
  if v_note is not null and char_length(v_note) > 140 then raise exception 'note_too_long'; end if;
  select * into o from public.orders where id = p_order_id and vendor_id = v_uid for update;
  if o.id is null then raise exception 'order_not_found'; end if;
  if o.slot_start <= now() then raise exception 'order_closed'; end if;

  if p_action = 'reject' then
    if v_note is null then raise exception 'note_required'; end if;
    if o.status not in ('placed', 'price_changed', 'confirmed') then raise exception 'order_closed'; end if;
    update public.orders set status = 'rejected', vendor_note = v_note, last_actor = 'vendor', answered_at = now(), closed_at = now()
     where id = p_order_id;
    return jsonb_build_object('status', 'rejected');
  end if;

  if o.status <> 'placed' then raise exception 'order_closed'; end if;

  if p_action = 'accept' then
    update public.orders set status = 'confirmed', vendor_note = v_note, last_actor = 'vendor', answered_at = now(), confirmed_at = now()
     where id = p_order_id;
    return jsonb_build_object('status', 'confirmed');
  end if;

  -- reprice
  if p_prices is null or jsonb_typeof(p_prices) <> 'array' or jsonb_array_length(p_prices) = 0 then raise exception 'invalid_price'; end if;
  for e in select * from jsonb_array_elements(p_prices) loop
    begin
      v_price := (e->>'price')::numeric;
    exception when others then
      raise exception 'invalid_price';
    end;
    if v_price is null or v_price < 1 or v_price > 999 then raise exception 'invalid_price'; end if;
    update public.order_items set vendor_price = case when v_price = unit_price then null else v_price end,
                                  line_total = round(v_price * qty)
     where order_id = p_order_id and item_id = (e->>'item_id')::uuid;
    if not found then raise exception 'invalid_price'; end if;
  end loop;
  select coalesce(sum(line_total), 0), bool_or(coalesce(vendor_price, unit_price) > unit_price)
    into v_total, v_raised from public.order_items where order_id = p_order_id;
  v_status := case when v_raised then 'price_changed'::public.order_status else 'confirmed'::public.order_status end;
  update public.orders set status = v_status, total = v_total, vendor_note = v_note, last_actor = 'vendor', answered_at = now(),
         confirmed_at = case when v_status = 'confirmed' then now() else null end
   where id = p_order_id;
  return jsonb_build_object('status', v_status);
end $$;

-- ---------------------------------------------------------------- vendor: delivered / not delivered / reset
create or replace function public.mark_order_delivery(p_order_ids uuid[], p_outcome text, p_reason public.request_miss_reason default null,
  p_final_amount numeric default null) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.vendor_active_id();
  v_count int;
begin
  if p_outcome not in ('delivered', 'not_delivered', 'reset') then raise exception 'invalid_status'; end if;
  if p_outcome = 'not_delivered' and p_reason is null then raise exception 'reason_required'; end if;
  if p_final_amount is not null and (p_outcome <> 'delivered' or cardinality(p_order_ids) <> 1 or p_final_amount < 0 or p_final_amount > 99999) then
    raise exception 'invalid_price';
  end if;
  if p_order_ids is null or cardinality(p_order_ids) = 0 or cardinality(p_order_ids) > 200 then raise exception 'order_not_found'; end if;
  update public.orders o
     set status = case p_outcome when 'delivered' then 'delivered'::public.order_status
                                 when 'not_delivered' then 'not_delivered'::public.order_status
                                 else 'confirmed'::public.order_status end,
         delivered_at = case when p_outcome = 'reset' then null else now() end,
         closed_at = case when p_outcome = 'reset' then null else now() end,
         missed_reason = case when p_outcome = 'not_delivered' then p_reason else null end,
         final_amount = case when p_outcome = 'delivered' then p_final_amount else null end,
         last_actor = 'vendor'
   where o.id = any(p_order_ids) and o.vendor_id = v_uid
     and o.status in ('confirmed', 'delivered', 'not_delivered')
     and now() >= o.slot_start - interval '1 hour'
     and now() < public.delivery_deadline(o.slot_start);
  get diagnostics v_count = row_count;
  if v_count = 0 then
    if exists (select 1 from public.orders where id = any(p_order_ids) and vendor_id = v_uid and status in ('confirmed', 'delivered', 'not_delivered')) then
      raise exception 'delivery_window_closed';
    end if;
    raise exception 'order_not_found';
  end if;
  return v_count;
end $$;

-- ---------------------------------------------------------------- read models
create or replace function public.order_summary_json(o public.orders) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', o.id, 'number', o.number, 'status', public.order_effective_status(o.status, o.slot_start),
    'vendor_id', o.vendor_id, 'vendor_name', v.display_name, 'vendor_photo_path', v.photo_path,
    'society_id', o.society_id, 'society_name', s.name, 'gate_name', o.gate_name,
    'fulfilment', o.fulfilment, 'slot_date', o.slot_date, 'slot_start', o.slot_start, 'slot_end', o.slot_end, 'cutoff_at', o.cutoff_at,
    'total', o.total, 'final_amount', o.final_amount, 'vendor_note', o.vendor_note, 'buyer_note', o.buyer_note,
    'created_at', o.created_at, 'delivered_at', o.delivered_at, 'missed_reason', o.missed_reason,
    'buyer_disputed_at', o.buyer_disputed_at, 'last_actor', o.last_actor,
    'lines', public.order_lines_json(o.id))
  from public.vendors v, public.societies s
  where v.user_id = o.vendor_id and s.id = o.society_id
$$;

create or replace function public.my_orders() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public.order_summary_json(o) order by o.slot_start desc, o.created_at desc), '[]'::jsonb)
    from public.orders o
   where o.buyer_id = auth.uid() and o.slot_start >= now() - interval '60 days'
$$;

create or replace function public.order_detail(p_order_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  o public.orders;
begin
  select * into o from public.orders where id = p_order_id
     and (buyer_id = auth.uid() or vendor_id = auth.uid() or public.is_admin());
  if o.id is null then raise exception 'order_not_found'; end if;
  return public.order_summary_json(o) || jsonb_build_object(
    'address', jsonb_build_object('label', o.address_label, 'tower', o.address_tower, 'flat_no', o.address_flat),
    'answered_at', o.answered_at, 'confirmed_at', o.confirmed_at, 'closed_at', o.closed_at,
    'buyer_name', (select case when p.deleted_at is not null or p.name is null then 'Former user' else trim(p.name) end
                     from public.profiles p where p.user_id = o.buyer_id),
    'vendor_delivery_available', (select v.delivery_available from public.vendors v where v.user_id = o.vendor_id));
end $$;

create or replace function public.vendor_orders(p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_role('vendor');
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', o.id, 'number', o.number, 'status', public.order_effective_status(o.status, o.slot_start),
        'buyer_name', case when p.deleted_at is not null or p.name is null then 'Former user' else trim(p.name) end,
        'buyer_ref', md5(o.buyer_id::text || ':' || o.vendor_id::text),
        'society_id', o.society_id, 'society_name', s.name, 'stop_id', o.stop_id, 'gate_name', o.gate_name,
        'fulfilment', o.fulfilment, 'address', jsonb_build_object('label', o.address_label, 'tower', o.address_tower, 'flat_no', o.address_flat),
        'slot_date', o.slot_date, 'slot_start', o.slot_start, 'slot_end', o.slot_end, 'cutoff_at', o.cutoff_at,
        'buyer_note', o.buyer_note, 'vendor_note', o.vendor_note, 'total', o.total, 'final_amount', o.final_amount,
        'created_at', o.created_at, 'answered_at', o.answered_at, 'delivered_at', o.delivered_at, 'missed_reason', o.missed_reason,
        'last_actor', o.last_actor, 'lines', public.order_lines_json(o.id))
      order by o.slot_start, o.created_at)
      from public.orders o
      join public.profiles p on p.user_id = o.buyer_id
      join public.societies s on s.id = o.society_id
     where o.vendor_id = v_uid
       and o.slot_date between coalesce(p_from, public.ist_today() - 1) and coalesce(p_to, public.ist_today() + 3)), '[]'::jsonb);
end $$;

create or replace function public.admin_orders(p_from date default null, p_to date default null, p_status text default null,
  p_vendor uuid default null, p_society uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return coalesce((
    select jsonb_agg(public.order_summary_json(o) || jsonb_build_object(
        'buyer_name', case when p.deleted_at is not null or p.name is null then 'Former user' else trim(p.name) end)
      order by o.slot_start desc, o.created_at desc)
      from (select * from public.orders o
             where o.slot_date between coalesce(p_from, public.ist_today() - 7) and coalesce(p_to, public.ist_today() + 3)
               and (p_status is null or public.order_effective_status(o.status, o.slot_start) = p_status)
               and (p_vendor is null or o.vendor_id = p_vendor)
               and (p_society is null or o.society_id = p_society)
             order by o.slot_start desc limit 500) o
      join public.profiles p on p.user_id = o.buyer_id), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------- automatic closing (spec §5.6) and expiry
-- Vendor skips a visit (or taps "Not coming today"): open orders for that visit are rejected.
create or replace function private.on_stop_skip_orders() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.orders set status = 'rejected', last_actor = 'system', closed_at = now(),
         vendor_note = 'Not coming for this visit. Sorry!'
   where stop_id = new.stop_id and slot_date = new.date and status in ('placed', 'price_changed', 'confirmed');
  return null;
end $$;
create trigger stop_skips_orders after insert on public.stop_skips for each row execute function private.on_stop_skip_orders();

-- Vendor suspended, rejected or deleted: every open future order is rejected.
create or replace function private.on_vendor_status_orders() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status <> 'verified' and old.status = 'verified' then
    update public.orders set status = 'rejected', last_actor = 'system', closed_at = now(),
           vendor_note = 'This seller is not taking orders right now.'
     where vendor_id = new.user_id and status in ('placed', 'price_changed', 'confirmed') and slot_start > now();
  end if;
  return null;
end $$;
create trigger vendors_status_orders after update of status on public.vendors for each row execute function private.on_vendor_status_orders();

-- Buyer deletes the account: their open orders are cancelled (the vendor is told).
create or replace function private.on_profile_deleted_orders() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    update public.orders set status = 'cancelled', last_actor = 'buyer', closed_at = now()
     where buyer_id = new.user_id and status in ('placed', 'price_changed', 'confirmed') and slot_start > now();
  end if;
  return null;
end $$;
create trigger profiles_deleted_orders after update of deleted_at on public.profiles for each row execute function private.on_profile_deleted_orders();

-- Unanswered orders expire when the visit starts (every 10 minutes; reads derive it immediately).
create or replace function private.expire_orders() returns int
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  update public.orders set status = 'expired', last_actor = 'system', closed_at = now()
   where status in ('placed', 'price_changed') and slot_start <= now();
  get diagnostics n = row_count;
  return n;
end $$;
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('orders-expire', '*/10 * * * *', 'select private.expire_orders()');
  end if;
end $$;

-- ---------------------------------------------------------------- grants (SEC-08)
revoke execute on function public.place_order(uuid, uuid, uuid, date, text, jsonb, text, uuid), public.cancel_order(uuid),
  public.respond_to_price(uuid, boolean), public.report_order_not_received(uuid), public.answer_order(uuid, text, text, jsonb),
  public.mark_order_delivery(uuid[], text, public.request_miss_reason, numeric), public.my_orders(), public.order_detail(uuid),
  public.vendor_orders(date, date), public.admin_orders(date, date, text, uuid, uuid), public.order_lines_json(uuid),
  public.order_summary_json(public.orders), public.order_qty_ok(public.price_unit, numeric),
  public.order_effective_status(public.order_status, timestamptz) from public, anon;
grant execute on function public.place_order(uuid, uuid, uuid, date, text, jsonb, text, uuid), public.cancel_order(uuid),
  public.respond_to_price(uuid, boolean), public.report_order_not_received(uuid), public.answer_order(uuid, text, text, jsonb),
  public.mark_order_delivery(uuid[], text, public.request_miss_reason, numeric), public.my_orders(), public.order_detail(uuid),
  public.vendor_orders(date, date), public.admin_orders(date, date, text, uuid, uuid), public.order_qty_ok(public.price_unit, numeric),
  public.order_effective_status(public.order_status, timestamptz) to authenticated;
revoke execute on function private.new_order_number(), private.on_stop_skip_orders(), private.on_vendor_status_orders(),
  private.on_profile_deleted_orders(), private.expire_orders() from public, anon, authenticated;
