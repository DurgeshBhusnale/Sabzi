-- Buyer shop revamp, lane 3 (vendor + admin), spec §7:
--   * vendors attach a photo to a custom item (item-images bucket, own folder only) with category + description;
--   * admin Items list shows category and description;
--   * pilot dashboard counts orders placed / accepted / delivered.

-- ---------------------------------------------------------------- vendor custom item photos
-- Paths are "<vendor user_id>/<file>". Admin rights on the bucket stay as before.
create policy "item images: vendor own folder write" on storage.objects for insert to authenticated
  with check (bucket_id = 'item-images' and (storage.foldername(name))[1] = auth.uid()::text and public.auth_role() = 'vendor');
create policy "item images: vendor own folder update" on storage.objects for update to authenticated
  using (bucket_id = 'item-images' and (storage.foldername(name))[1] = auth.uid()::text and public.auth_role() = 'vendor')
  with check (bucket_id = 'item-images' and (storage.foldername(name))[1] = auth.uid()::text and public.auth_role() = 'vendor');

-- A vendor's custom item may only point at a picture in the vendor's own folder, and only at an active category.
drop policy items_vendor_custom_insert on public.items;
create policy items_vendor_custom_insert on public.items for insert to authenticated
  with check (
    (public.auth_role() = 'vendor' and is_custom and not approved and created_by = auth.uid()
      and (image_path is null or image_path like auth.uid()::text || '/%')
      and exists (select 1 from public.item_categories c where c.id = category_id and c.active))
    or public.is_admin()
  );

-- ---------------------------------------------------------------- admin Items (A-08) with category and description
create or replace function public.admin_items() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', i.id, 'name', i.name, 'default_unit', i.default_unit, 'image_path', i.image_path, 'approved', i.approved,
      'is_custom', i.is_custom, 'created_by_name', (select v.display_name from public.vendors v where v.user_id = i.created_by),
      'used_by', (select count(*) from public.vendor_items vi where vi.item_id = i.id),
      'category_id', i.category_id, 'category_name', c.name, 'description', i.description
    ) order by i.approved, i.name), '[]'::jsonb)
    from public.items i left join public.item_categories c on c.id = i.category_id);
end $$;

-- ---------------------------------------------------------------- pilot dashboard: orders
-- Orders created in the IST date range (by the society's area). "Accepted" = the vendor (or the buyer, after a
-- price change) confirmed it at some point, whatever happened later.
create or replace function public.metrics_orders(p_area public.pilot_area default null, p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_to date := coalesce(p_to, public.ist_today());
  v_from date := coalesce(p_from, v_to - 27);
begin
  perform public.require_admin();
  return (select jsonb_build_object(
      'from', v_from, 'to', v_to,
      'placed', count(*),
      'accepted', count(*) filter (where o.confirmed_at is not null or o.status in ('confirmed', 'delivered', 'not_delivered')),
      'delivered', count(*) filter (where o.status = 'delivered'),
      'rejected', count(*) filter (where o.status = 'rejected'),
      'buyers', count(distinct o.buyer_id))
    from public.orders o join public.societies s on s.id = o.society_id
   where (o.created_at at time zone 'Asia/Kolkata')::date between v_from and v_to
     and (p_area is null or s.area = p_area));
end $$;

revoke execute on function public.metrics_orders(public.pilot_area, date, date), public.admin_items() from public, anon;
grant execute on function public.metrics_orders(public.pilot_area, date, date), public.admin_items() to authenticated;
