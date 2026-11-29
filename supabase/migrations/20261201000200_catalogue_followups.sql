-- Vendor catalogue follow-ups (owner answers, 2026-11-29):
--   1. Pheri's list is vegetables and fruits only: "Moong sprouts" and "Mixed sprouts" leave it. They are archived
--      (old menus and orders keep them) and taken off every vendor's list. Sprouts are vendors' own products.
--   2. Admins may see a buyer's full phone number (disputes): admin_buyer returns it.
--   3. "Not taking orders today" blocks today's visits only; buyers can still order for a later visit.

-- ---------------------------------------------------------------- 1. sprouts leave Pheri's list
update public.items set archived_at = now()
 where not is_custom and archived_at is null and lower(name) in ('moong sprouts', 'mixed sprouts');
delete from public.vendor_items vi using public.items i
 where i.id = vi.item_id and not i.is_custom and i.archived_at is not null;

-- ---------------------------------------------------------------- 2. full buyer phone for admins
create or replace function public.admin_buyer(p_buyer_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return (select jsonb_build_object(
      'buyer', jsonb_build_object('id', p.user_id,
        'name', case when p.deleted_at is not null then 'Former user' else coalesce(nullif(trim(p.name), ''), 'No name yet') end,
        'deleted_at', p.deleted_at, 'created_at', p.created_at,
        'phone_masked', private.mask_phone(public.user_phone(p.user_id)),
        -- Owner, 2026-11-29: the team may call a buyer to settle a dispute. Admins only (require_admin above).
        'phone', case when p.deleted_at is null then public.user_phone(p.user_id) end),
      'addresses', coalesce((select jsonb_agg(jsonb_build_object('society_id', b.society_id, 'society_name', s.name, 'area', s.area,
                      'label', b.label, 'tower', b.tower, 'flat_no', b.flat_no, 'is_primary', b.is_primary) order by b.is_primary desc, s.name)
                    from public.buyer_societies b join public.societies s on s.id = b.society_id where b.buyer_id = p.user_id), '[]'::jsonb),
      'following', coalesce((select jsonb_agg(jsonb_build_object('vendor_id', f.vendor_id, 'vendor_name', v.display_name,
                      'society_name', s.name, 'since', f.created_at) order by f.created_at desc)
                    from public.follows f join public.vendors v on v.user_id = f.vendor_id join public.societies s on s.id = f.society_id
                   where f.buyer_id = p.user_id), '[]'::jsonb),
      'orders', coalesce((select jsonb_agg(public.order_summary_json(o) order by o.slot_start desc, o.created_at desc)
                    from (select * from public.orders where buyer_id = p.user_id order by slot_start desc limit 200) o), '[]'::jsonb),
      'reports', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'vendor_id', r.vendor_id, 'vendor_name', v.display_name,
                      'reason', r.reason, 'text', r.text, 'status', r.status, 'resolution_note', r.resolution_note, 'created_at', r.created_at)
                    order by r.created_at desc)
                    from public.reports r join public.vendors v on v.user_id = r.vendor_id where r.reporter_id = p.user_id), '[]'::jsonb),
      'reviews', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'vendor_id', r.vendor_id, 'vendor_name', v.display_name,
                      'stars', r.stars, 'text', r.text, 'status', r.status, 'hidden_reason', r.hidden_reason, 'created_at', r.created_at)
                    order by r.created_at desc)
                    from public.reviews r join public.vendors v on v.user_id = r.vendor_id where r.buyer_id = p.user_id), '[]'::jsonb))
    from public.profiles p
    where p.user_id = p_buyer_id and p.role = 'buyer');
end $$;

-- ---------------------------------------------------------------- 3. pause blocks today's visits only
create or replace function private.orders_paused_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.slot_date = public.ist_today() and public.vendor_orders_paused(new.vendor_id) then raise exception 'orders_paused'; end if;
  return new;
end $$;

-- Checkout slots leave out today's visits while the vendor is not taking orders today (same rules otherwise).
create or replace function public.order_slots(p_vendor_id uuid, p_society_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'stop_id', x.stop_id, 'date', x.d, 'window_start', x.window_start, 'window_end', x.window_end,
      'gate_name', x.gate_name, 'slot_start', x.slot_start, 'slot_end', x.slot_end, 'cutoff_at', x.cutoff_at)
      order by x.slot_start), '[]'::jsonb)
  from (
    select s.id as stop_id, d.d, s.window_start, s.window_end, g.name as gate_name,
           (d.d + s.window_start) at time zone 'Asia/Kolkata' as slot_start,
           (d.d + s.window_end) at time zone 'Asia/Kolkata' as slot_end,
           public.request_cutoff(d.d, s.window_start) as cutoff_at
      from public.stops s
      join public.gates g on g.id = s.gate_id and g.society_id = p_society_id
      join public.vendors v on v.user_id = s.vendor_id and v.status = 'verified'
      cross join lateral (select (public.ist_today() + k) as d from generate_series(0, 2) k) d
     where s.vendor_id = p_vendor_id and s.active
       and extract(isodow from d.d)::smallint = any(s.days_of_week)
       and not exists (select 1 from public.stop_skips k where k.stop_id = s.id and k.date = d.d)
       and public.request_cutoff(d.d, s.window_start) > now()
       and not (d.d = public.ist_today() and v.orders_paused_on is not distinct from public.ist_today())
     order by 6
     limit 3
  ) x
$$;

revoke execute on function public.admin_buyer(uuid), public.order_slots(uuid, uuid) from public, anon;
grant execute on function public.admin_buyer(uuid), public.order_slots(uuid, uuid) to authenticated;
