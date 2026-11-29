-- Vendor web portal (docs/superpowers/specs/2026-11-29-vendor-web-portal-design.md §5 Reports):
-- one vendor's monthly sales report. A month is by visit date (slot_date, IST). Sales count delivered orders at
-- final_amount, else total. Items count delivered orders' lines (line_total).

create or replace function private.vendor_month_totals(p_vendor uuid, p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
      'sales', coalesce(sum(coalesce(o.final_amount, o.total)) filter (where o.status = 'delivered'), 0),
      'delivered', count(*) filter (where o.status = 'delivered'),
      'accepted', count(*) filter (where o.status in ('confirmed', 'delivered', 'not_delivered')),
      'rejected', count(*) filter (where o.status = 'rejected'),
      'placed', count(*),
      'avg_order', coalesce(round(avg(coalesce(o.final_amount, o.total)) filter (where o.status = 'delivered')), 0))
    from public.orders o
   where o.vendor_id = p_vendor and o.slot_date between p_from and p_to
$$;

create or replace function public.vendor_month_report(p_month date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_role('vendor');
  v_from date := date_trunc('month', coalesce(p_month, public.ist_today()))::date;
  v_to date := (date_trunc('month', coalesce(p_month, public.ist_today())) + interval '1 month - 1 day')::date;
  v_pfrom date := (date_trunc('month', coalesce(p_month, public.ist_today())) - interval '1 month')::date;
  v_pto date := (date_trunc('month', coalesce(p_month, public.ist_today())) - interval '1 day')::date;
begin
  return jsonb_build_object(
    'month', v_from,
    'prev_month', v_pfrom,
    'current', private.vendor_month_totals(v_uid, v_from, v_to),
    'previous', private.vendor_month_totals(v_uid, v_pfrom, v_pto),
    'days', coalesce((select jsonb_agg(jsonb_build_object('date', d.slot_date, 'sales', d.sales, 'orders', d.orders) order by d.slot_date)
        from (select o.slot_date, sum(coalesce(o.final_amount, o.total)) as sales, count(*) as orders
                from public.orders o
               where o.vendor_id = v_uid and o.status = 'delivered' and o.slot_date between v_from and v_to
               group by o.slot_date) d), '[]'::jsonb),
    'societies', coalesce((select jsonb_agg(jsonb_build_object('society_id', x.society_id, 'name', x.name, 'sales', x.sales, 'orders', x.orders) order by x.sales desc)
        from (select o.society_id, s.name, sum(coalesce(o.final_amount, o.total)) as sales, count(*) as orders
                from public.orders o join public.societies s on s.id = o.society_id
               where o.vendor_id = v_uid and o.status = 'delivered' and o.slot_date between v_from and v_to
               group by o.society_id, s.name) x), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object('item_id', i.item_id, 'name', i.name, 'unit', i.unit, 'qty', i.qty,
                         'orders', i.orders, 'sales', i.sales, 'prev_sales', i.prev_sales) order by i.sales desc, i.name)
        from (select oi.item_id, max(oi.name) as name, max(oi.unit::text) as unit,
                     sum(oi.qty) filter (where o.slot_date >= v_from) as qty,
                     count(distinct o.id) filter (where o.slot_date >= v_from) as orders,
                     coalesce(sum(oi.line_total) filter (where o.slot_date >= v_from), 0) as sales,
                     coalesce(sum(oi.line_total) filter (where o.slot_date < v_from), 0) as prev_sales
                from public.orders o join public.order_items oi on oi.order_id = o.id
               where o.vendor_id = v_uid and o.status = 'delivered' and o.slot_date between v_pfrom and v_to
               group by oi.item_id
              having count(*) filter (where o.slot_date >= v_from) > 0) i), '[]'::jsonb),
    'not_delivered', (select jsonb_build_object(
        'buyer_not_there', count(*) filter (where o.missed_reason = 'buyer_not_there'),
        'vendor_unavailable', count(*) filter (where o.missed_reason = 'vendor_unavailable'),
        'other', count(*) filter (where o.missed_reason = 'other' or o.missed_reason is null))
        from public.orders o where o.vendor_id = v_uid and o.status = 'not_delivered' and o.slot_date between v_from and v_to),
    'rejected', (select count(*) from public.orders o where o.vendor_id = v_uid and o.status = 'rejected' and o.slot_date between v_from and v_to));
end $$;

revoke execute on function private.vendor_month_totals(uuid, date, date) from public, anon, authenticated;
revoke execute on function public.vendor_month_report(date) from public, anon;
grant execute on function public.vendor_month_report(date) to authenticated;
