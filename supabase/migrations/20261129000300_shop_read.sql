-- Buyer shop revamp: read models for the product-first buyer app (spec §4.2–4.5, §5.2, §5.7).
-- All of them return public vendor data only (verified vendors, no phone numbers).

-- ---------------------------------------------------------------- the vendor's current shop menu
-- Today's published menu, else his most recent published one (prices "from Mon"). Sold-out and deal
-- flags only count on today's menu (sold out means sold out today; deals are display-only, today only).
create or replace function public.shop_menu(p_vendor uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'menu_id', m.id,
    'date', m.date,
    'is_today', m.date = public.ist_today(),
    'published_at', m.published_at,
    'updated_at', m.updated_at,
    'stock_photo_path', case when m.date = public.ist_today() then m.stock_photo_path end,
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'item_id', mi.item_id, 'name', i.name, 'image_path', i.image_path, 'category_id', i.category_id,
        'description', i.description, 'price', mi.price, 'unit', mi.unit,
        'sold_out', m.date = public.ist_today() and mi.is_sold_out,
        'deal_price', case when m.date = public.ist_today() then mi.deal_price end) order by mi.sort, i.name)
      from public.menu_items mi join public.items i on i.id = mi.item_id where mi.menu_id = m.id), '[]'::jsonb))
  from public.daily_menus m
  where m.vendor_id = p_vendor and m.published_at is not null and m.date <= public.ist_today()
    and (public.is_verified_vendor(p_vendor) or p_vendor = auth.uid() or public.is_admin())
  order by m.date desc
  limit 1
$$;

-- ---------------------------------------------------------------- next visit (display)
-- The vendor's next visit to a society within 7 days that has not ended yet (ignores order cutoffs).
create or replace function public.vendor_next_visit(p_vendor uuid, p_society_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('stop_id', x.stop_id, 'gate_name', x.gate_name, 'date', x.d,
                            'slot_start', x.slot_start, 'slot_end', x.slot_end)
    from (
      select s.id as stop_id, g.name as gate_name, d.d,
             (d.d + s.window_start) at time zone 'Asia/Kolkata' as slot_start,
             (d.d + s.window_end) at time zone 'Asia/Kolkata' as slot_end
        from public.stops s
        join public.gates g on g.id = s.gate_id and g.society_id = p_society_id
        cross join lateral (select public.ist_today() + k as d from generate_series(0, 6) k) d
       where s.vendor_id = p_vendor and s.active
         and extract(isodow from d.d)::smallint = any(s.days_of_week)
         and not exists (select 1 from public.stop_skips k where k.stop_id = s.id and k.date = d.d)
         and (d.d + s.window_end) at time zone 'Asia/Kolkata' > now()
       order by 4
       limit 1
    ) x
$$;

-- ---------------------------------------------------------------- order slots (checkout)
-- Same rules as request_slots (up to 3 visits, cutoff 10:30 PM the night before a morning visit, else 5 h
-- before). Kept as its own function so the request flow can be retired without touching orders.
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
     order by 6
     limit 3
  ) x
$$;

-- ---------------------------------------------------------------- vendors serving a society
create or replace function public.shop_vendors_for(p_society_id uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct s.vendor_id
    from public.stops s
    join public.gates g on g.id = s.gate_id and g.society_id = p_society_id
    join public.vendors v on v.user_id = s.vendor_id and v.status = 'verified'
   where s.active
$$;

-- One vendor card for Home (spec §4.2 item 8).
create or replace function public.shop_vendor_card(p_vendor uuid, p_society_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'vendor_id', v.id, 'display_name', v.display_name, 'photo_path', v.photo_path, 'vehicle', v.vehicle,
    'delivery_available', v.delivery_available, 'avg_rating', v.avg_rating, 'rating_count', v.rating_count,
    'today', (select to_jsonb(t) from public.v_vendor_today(p_society_id) t where t.vendor_id = v.id
               order by case t.status when 'at_gate' then 0 when 'leaving_soon' then 1 when 'expected' then 2 else 3 end, t.window_start
               limit 1),
    'next_visit', public.vendor_next_visit(v.id, p_society_id),
    'menu', public.shop_menu(v.id),
    'category_ids', coalesce((select jsonb_agg(distinct i.category_id)
                                from jsonb_array_elements(public.shop_menu(v.id)->'items') e
                                join public.items i on i.id = (e->>'item_id')::uuid), '[]'::jsonb))
  from public.v_vendor_public v where v.id = p_vendor
$$;

-- ---------------------------------------------------------------- Home
create or replace function public.shop_home(p_society_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_vendors jsonb;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select coalesce(jsonb_agg(c order by
           case c->'today'->>'status' when 'at_gate' then 0 when 'leaving_soon' then 1 else 2 end,
           coalesce(c->'next_visit'->>'slot_start', '9999'), c->>'display_name'), '[]'::jsonb)
    into v_vendors
    from (select public.shop_vendor_card(x, p_society_id) as c from public.shop_vendors_for(p_society_id) x) y
   where c is not null;
  return jsonb_build_object(
    'society_id', p_society_id,
    'categories', public.item_categories_list(),
    'live', coalesce((select jsonb_agg(jsonb_build_object('vendor_id', c->>'vendor_id', 'display_name', c->>'display_name',
                       'gate_name', c->'today'->>'gate_name', 'status', c->'today'->>'status', 'since', c->'today'->>'status_at')
                     order by c->'today'->>'status_at' desc)
                       from jsonb_array_elements(v_vendors) c
                      where c->'today'->>'status' in ('at_gate', 'leaving_soon')), '[]'::jsonb),
    'deals', coalesce((select jsonb_agg(e || jsonb_build_object('vendor_id', c->>'vendor_id', 'vendor_name', c->>'display_name',
                       'avg_rating', (c->>'avg_rating')::numeric, 'delivery_available', (c->>'delivery_available')::boolean))
                         from jsonb_array_elements(v_vendors) c
                         cross join lateral jsonb_array_elements(c->'menu'->'items') e
                        where (c->'menu'->>'is_today')::boolean and e->>'deal_price' is not null and not (e->>'sold_out')::boolean), '[]'::jsonb),
    'vendors', v_vendors);
end $$;

-- ---------------------------------------------------------------- vendor store page
create or replace function public.shop_vendor(p_vendor_id uuid, p_society_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_page jsonb := public.vendor_page(p_vendor_id, p_society_id);
begin
  if not coalesce((v_page->>'available')::boolean, false) then return v_page; end if;
  return v_page || jsonb_build_object(
    'shop_menu', public.shop_menu(p_vendor_id),
    'next_visit', case when p_society_id is not null then public.vendor_next_visit(p_vendor_id, p_society_id) end,
    'serves_society', p_society_id is not null and exists (select 1 from public.shop_vendors_for(p_society_id) x where x = p_vendor_id));
end $$;

-- ---------------------------------------------------------------- search and category pages
create or replace function public.shop_search(p_society_id uuid, p_q text default null, p_category_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := nullif(lower(trim(coalesce(p_q, ''))), '');
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if v_q is not null and char_length(v_q) > 40 then v_q := left(v_q, 40); end if;
  return coalesce((
    select jsonb_agg(x.item order by x.sold_out, x.name, x.price) from (
      select e || jsonb_build_object('vendor_id', v.id, 'vendor_name', v.display_name, 'avg_rating', v.avg_rating,
                                     'rating_count', v.rating_count, 'delivery_available', v.delivery_available) as item,
             (e->>'sold_out')::boolean as sold_out, e->>'name' as name, (e->>'price')::numeric as price
        from public.shop_vendors_for(p_society_id) sv
        join public.v_vendor_public v on v.id = sv
        cross join lateral jsonb_array_elements(coalesce(public.shop_menu(sv)->'items', '[]'::jsonb)) e
        left join public.item_categories c on c.id = (e->>'category_id')::uuid
       where (p_category_id is null or (e->>'category_id')::uuid = p_category_id)
         and (v_q is null or lower(e->>'name') like '%' || v_q || '%' or lower(c.name) like '%' || v_q || '%')
       limit 200
    ) x), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------- grants (SEC-08)
revoke execute on function public.shop_menu(uuid), public.vendor_next_visit(uuid, uuid), public.order_slots(uuid, uuid),
  public.shop_vendors_for(uuid), public.shop_vendor_card(uuid, uuid), public.shop_home(uuid), public.shop_vendor(uuid, uuid),
  public.shop_search(uuid, text, uuid) from public, anon;
grant execute on function public.shop_menu(uuid), public.vendor_next_visit(uuid, uuid), public.order_slots(uuid, uuid),
  public.shop_home(uuid), public.shop_vendor(uuid, uuid), public.shop_search(uuid, text, uuid) to authenticated;
