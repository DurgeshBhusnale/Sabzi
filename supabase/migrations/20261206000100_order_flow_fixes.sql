-- Owner bug list, 2026-12-05.
--  1. Delivery marking opens 30 minutes before the visit (was 1 hour); still closes at the end of the next day.
--  2. Buyers see daily items only from TODAY's published menu (no fallback to an older one). Own products show
--     whether or not today's menu is out. Ordering uses the same read, so old menus can't be ordered from.
--  3. Terms acceptance is recorded on the profile (DPDP proof); the app remembers it on the device.
--  4. A buyer note asks for a reply: accept and change price then need a vendor note too (reject always did).
--  5. A marked order (delivered / not delivered) can be undone for 24 hours. The undone order goes back to
--     Confirmed and can be marked again for 24 hours from the first undo (or until the usual deadline, if later).
--     Later marks and undos stay inside that same window, so mark / undo can't keep an order open for ever.
-- 10. email_account_exists: "this email already has an account" on the Create account screen.

-- ---------------------------------------------------------------- 5. undo window
alter table public.orders add column mark_until timestamptz;
comment on column public.orders.mark_until is
  'Set when the vendor undoes a delivery mark: the order can be marked again until this time, even after the normal deadline.';

-- When the vendor can still mark a confirmed order: the normal deadline, or 24 h after an undo if that is later.
create or replace function public.order_mark_deadline(p_slot_start timestamptz, p_mark_until timestamptz) returns timestamptz
language sql stable set search_path = '' as $$
  select greatest(public.delivery_deadline(p_slot_start), coalesce(p_mark_until, '-infinity'::timestamptz))
$$;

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

  if p_outcome = 'reset' then
    -- Undo a mark within 24 hours of making it. The first undo opens a 24-hour window (mark_until); a later undo
    -- must fall inside that window and does not extend it.
    update public.orders o
       set status = 'confirmed', delivered_at = null, closed_at = null, missed_reason = null, final_amount = null,
           mark_until = coalesce(o.mark_until, now() + interval '24 hours'), last_actor = 'vendor'
     where o.id = any(p_order_ids) and o.vendor_id = v_uid
       and o.status in ('delivered', 'not_delivered')
       and o.delivered_at > now() - interval '24 hours'
       and (o.mark_until is null or now() < o.mark_until);
  else
    -- Mark a confirmed order (from 30 min before the visit), or change the final amount of a delivered one
    -- within 24 hours (keeps the time it was delivered).
    update public.orders o
       set status = p_outcome::public.order_status,
           delivered_at = case when o.status = 'delivered' and p_outcome = 'delivered' then o.delivered_at else now() end,
           closed_at = case when o.status = 'delivered' and p_outcome = 'delivered' then o.closed_at else now() end,
           missed_reason = case when p_outcome = 'not_delivered' then p_reason else null end,
           final_amount = case when p_outcome = 'delivered' then p_final_amount else null end,
           last_actor = 'vendor'
     where o.id = any(p_order_ids) and o.vendor_id = v_uid
       and ((o.status = 'confirmed'
             and now() >= o.slot_start - interval '30 minutes'
             and now() < public.order_mark_deadline(o.slot_start, o.mark_until))
         or (o.status = 'delivered' and p_outcome = 'delivered' and o.delivered_at > now() - interval '24 hours'));
  end if;
  get diagnostics v_count = row_count;
  if v_count = 0 then
    if exists (select 1 from public.orders where id = any(p_order_ids) and vendor_id = v_uid and status in ('confirmed', 'delivered', 'not_delivered')) then
      raise exception 'delivery_window_closed';
    end if;
    raise exception 'order_not_found';
  end if;
  return v_count;
end $$;

-- ---------------------------------------------------------------- 4. a buyer note needs a reply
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
  -- Same test as the app's replyRequired (JS trim): a note of only spaces, tabs or line breaks counts as none.
  if v_note is null and coalesce(btrim(o.buyer_note, E' 	
'), '') <> '' then raise exception 'reply_required'; end if;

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

-- ---------------------------------------------------------------- 1 + 5. vendor read model
-- Adds mark_until (when marking closes) and undo_until (when an undo closes), and keeps undone orders from
-- before the window visible so they can be marked again.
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
        'last_actor', o.last_actor, 'lines', public.order_lines_json(o.id),
        'mark_until', public.order_mark_deadline(o.slot_start, o.mark_until),
        'undo_until', case when o.status in ('delivered', 'not_delivered')
                           then least(o.delivered_at + interval '24 hours', coalesce(o.mark_until, 'infinity'::timestamptz)) end)
      order by o.slot_start, o.created_at)
      from public.orders o
      join public.profiles p on p.user_id = o.buyer_id
      join public.societies s on s.id = o.society_id
     where o.vendor_id = v_uid
       and (o.slot_date between coalesce(p_from, public.ist_today() - 1) and coalesce(p_to, public.ist_today() + 3)
            or (p_from is null and o.status = 'confirmed' and o.mark_until > now()))), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------- 2. today's menu only
-- Daily items: today's published menu only. Own products: approved, priced, not paused, shown even when today's
-- menu is not out. Hidden items never show. Null when there is nothing to show ("Menu not out yet").
create or replace function public.shop_menu(p_vendor uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  m public.daily_menus;
  v_today date := public.ist_today();
  v_daily jsonb := '[]'::jsonb;
  v_own jsonb;
begin
  if not (public.is_verified_vendor(p_vendor) or p_vendor = auth.uid() or public.is_admin()) then return null; end if;
  select dm.* into m from public.daily_menus dm
   where dm.vendor_id = p_vendor and dm.published_at is not null and dm.date = v_today;
  if m.id is not null then
    select coalesce(jsonb_agg(jsonb_build_object(
        'item_id', mi.item_id, 'name', i.name, 'image_path', i.image_path, 'category_id', i.category_id,
        'description', i.description, 'price', mi.price, 'unit', mi.unit, 'kind', 'daily',
        'sold_out', mi.is_sold_out, 'deal_price', mi.deal_price) order by mi.sort, i.name), '[]'::jsonb)
      into v_daily
      from public.menu_items mi join public.items i on i.id = mi.item_id
     where mi.menu_id = m.id and not i.is_custom and i.approved and i.archived_at is null
       and not exists (select 1 from public.vendor_item_hides h where h.vendor_id = p_vendor and h.item_id = i.id);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'item_id', i.id, 'name', i.name, 'image_path', i.image_path, 'category_id', i.category_id,
      'description', i.description, 'price', vi.price, 'unit', i.default_unit, 'kind', 'own',
      'sold_out', false, 'deal_price', null) order by vi.sort, i.name), '[]'::jsonb)
    into v_own
    from public.vendor_items vi join public.items i on i.id = vi.item_id
   where vi.vendor_id = p_vendor and i.is_custom and i.created_by = p_vendor and i.review_status = 'approved'
     and i.archived_at is null and not vi.paused and vi.price is not null
     and not exists (select 1 from public.vendor_item_hides h where h.vendor_id = p_vendor and h.item_id = i.id);
  if m.id is null and jsonb_array_length(v_own) = 0 then return null; end if;
  return jsonb_build_object(
    'menu_id', m.id,
    'date', m.date,
    'is_today', true,
    'published_at', m.published_at,
    'updated_at', m.updated_at,
    'stock_photo_path', m.stock_photo_path,
    'items', v_daily || v_own);
end $$;

-- ---------------------------------------------------------------- 3. terms acceptance
alter table public.profiles add column terms_version int, add column terms_accepted_at timestamptz;

-- Records that the signed-in user accepted this version of the Terms and Privacy Policy (newer versions only).
create or replace function public.accept_terms(p_version int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if p_version is null or p_version < 1 or p_version > 1000 then raise exception 'invalid_input'; end if;
  update public.profiles set terms_version = p_version, terms_accepted_at = now()
   where user_id = auth.uid() and (terms_version is null or terms_version < p_version);
end $$;
revoke execute on function public.accept_terms(int) from public, anon;
grant execute on function public.accept_terms(int) to authenticated;

-- ---------------------------------------------------------------- 10. "already have an account"
-- Any live account with this email (email code or Google). This tells an existing address from a new one (owner
-- asked for it; Supabase's own OTP sign-in already does), so it is capped against bulk harvesting: 20 checks per
-- caller IP per hour, and 2000 per hour in all (a backstop if an IP can't be trusted), then 'too_many_requests'.
-- The app treats a failed check as "unknown" and carries on, so the caps never block sign-in. Only verified
-- emails count, so an unfinished sign-up doesn't lock the address.
--
-- The caller IP: cf-connecting-ip is set by Cloudflare in front of Supabase and can't be supplied by the client.
-- X-Forwarded-For can (its first hop is whatever the client sent), so it is only the fallback (local dev).
create or replace function private.request_ip() returns text
language sql stable set search_path = '' as $$
  with h as (select coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json as j)
  select coalesce(nullif(trim(h.j->>'cf-connecting-ip'), ''),
                  nullif(trim(split_part(h.j->>'x-forwarded-for', ',', 1)), ''),
                  'unknown')
    from h
$$;
revoke execute on function private.request_ip() from public, anon, authenticated;

create table if not exists private.email_check_throttle (
  ip text primary key,
  window_start timestamptz not null,
  n int not null
);
revoke all on private.email_check_throttle from public, anon, authenticated;

create or replace function public.email_account_exists(p_email text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ip text := private.request_ip();
  v_n int;
begin
  if p_email is null or char_length(p_email) > 254 then raise exception 'invalid_email'; end if;
  insert into private.email_check_throttle as t (ip, window_start, n) values (v_ip, now(), 1)
  on conflict (ip) do update
     set n = case when t.window_start < now() - interval '1 hour' then 1 else t.n + 1 end,
         window_start = case when t.window_start < now() - interval '1 hour' then now() else t.window_start end
  returning n into v_n;
  if v_n > 20 then raise exception 'too_many_requests'; end if;
  insert into private.email_check_throttle as t (ip, window_start, n) values ('*all*', now(), 1)
  on conflict (ip) do update
     set n = case when t.window_start < now() - interval '1 hour' then 1 else t.n + 1 end,
         window_start = case when t.window_start < now() - interval '1 hour' then now() else t.window_start end
  returning n into v_n;
  if v_n > 2000 then raise exception 'too_many_requests'; end if;
  delete from private.email_check_throttle where window_start < now() - interval '1 day';
  return exists (select 1 from auth.users u join public.profiles p on p.user_id = u.id
                  where lower(u.email) = lower(trim(p_email)) and u.email_confirmed_at is not null
                    and p.deleted_at is null);
end $$;
revoke execute on function public.email_account_exists(text) from public;
grant execute on function public.email_account_exists(text) to anon, authenticated;

revoke execute on function public.order_mark_deadline(timestamptz, timestamptz) from public, anon;
grant execute on function public.order_mark_deadline(timestamptz, timestamptz) to authenticated;
