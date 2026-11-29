-- Buyer shop revamp: item categories and descriptions (admin managed), fruit and sprout master items,
-- and the buyer address book (one address per society: label, tower/wing, flat).

-- ---------------------------------------------------------------- categories
create table public.item_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 30),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,30}$'),
  image_path text,
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.item_categories enable row level security;
create policy item_categories_select on public.item_categories for select to authenticated using (true);
create policy item_categories_admin_insert on public.item_categories for insert to authenticated with check (public.is_admin());
create policy item_categories_admin_update on public.item_categories for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy item_categories_admin_delete on public.item_categories for delete to authenticated using (public.is_admin());
revoke all on public.item_categories from anon;
grant select on public.item_categories to authenticated;
grant insert, update, delete on public.item_categories to authenticated;

insert into public.item_categories (id, name, slug, sort) values
  ('a0000000-0000-4000-8000-000000000001', 'Vegetables', 'vegetables', 1),
  ('a0000000-0000-4000-8000-000000000002', 'Leafy greens', 'leafy-greens', 2),
  ('a0000000-0000-4000-8000-000000000003', 'Fruits', 'fruits', 3),
  ('a0000000-0000-4000-8000-000000000004', 'Exotic', 'exotic', 4),
  ('a0000000-0000-4000-8000-000000000005', 'Sprouts & healthy', 'sprouts-healthy', 5),
  ('a0000000-0000-4000-8000-000000000006', 'Herbs & others', 'herbs-others', 6)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------- items: category + description
alter table public.items
  add column category_id uuid references public.item_categories(id) on delete restrict,
  add column description text check (description is null or char_length(description) <= 200);
create index items_category_idx on public.items(category_id);

-- Items created without a category (older app builds) fall into Vegetables; admin can change it.
create or replace function public.default_item_category() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.category_id is null then
    select id into new.category_id from public.item_categories where slug = 'vegetables';
  end if;
  return new;
end $$;
create trigger items_default_category before insert or update of category_id on public.items
for each row execute function public.default_item_category();

-- New master items: fruits and sprouts (names are unique among approved items).
insert into public.items (name, default_unit, category_id, description)
select v.name, v.unit::public.price_unit, c.id, v.description
  from (values
    ('Banana', 'piece', 'fruits', 'Ripe yellow bananas, sold by the piece or dozen.'),
    ('Apple', 'kg', 'fruits', 'Crisp, sweet apples.'),
    ('Papaya', 'piece', 'fruits', 'Ripe papaya, ready to cut.'),
    ('Pomegranate', 'kg', 'fruits', 'Juicy red pomegranates.'),
    ('Orange (santra)', 'kg', 'fruits', 'Sweet Nagpur oranges.'),
    ('Guava', 'kg', 'fruits', 'Fresh guavas.'),
    ('Watermelon', 'piece', 'fruits', 'Whole watermelon.'),
    ('Sweet lime (mosambi)', 'kg', 'fruits', 'Good for fresh juice.'),
    ('Grapes', 'g500', 'fruits', 'Seedless green grapes.'),
    ('Mango', 'kg', 'fruits', 'Seasonal mangoes.'),
    ('Moong sprouts', 'pack', 'sprouts-healthy', 'Fresh green moong sprouts, washed and ready to eat or cook.'),
    ('Matki sprouts', 'pack', 'sprouts-healthy', 'Sprouted moth beans for usal and salads.'),
    ('Mixed sprouts', 'pack', 'sprouts-healthy', 'Moong, matki and chana sprouts mixed.')
  ) as v(name, unit, slug, description)
  join public.item_categories c on c.slug = v.slug
 where not exists (select 1 from public.items i where lower(i.name) = lower(v.name) and i.approved);

-- Categorise items by name (master list; anything else stays Vegetables) and add short descriptions.
-- Only touches rows nobody has edited yet (description is null). Also called from seed.sql, which loads
-- the master list after migrations.
create or replace function private.categorize_items() returns void
language plpgsql security definer set search_path = '' as $fn$
begin
  update public.items i set category_id = c.id
  from public.item_categories c
 where c.slug = case
     when lower(i.name) similar to '%(methi|palak|amaranth|rajgira|dill|shepu|spring onion|lettuce)%' then 'leafy-greens'
     when lower(i.name) similar to '%(coriander|curry leaves|mint|pudina|ginger|garlic|lemon|green chilli)%' then 'herbs-others'
     when lower(i.name) similar to '%(broccoli|baby corn|mushroom|zucchini|red capsicum)%' then 'exotic'
     when lower(i.name) similar to '%(banana|apple|papaya|pomegranate|orange|guava|watermelon|mosambi|grapes|mango)%'
          and lower(i.name) not like '%raw banana%' then 'fruits'
     when lower(i.name) like '%sprouts%' then 'sprouts-healthy'
     else 'vegetables'
   end
   and i.category_id is distinct from c.id
   and i.description is null; -- only rows nobody has edited yet

-- Short descriptions for the most common items (item sheet). Admin can edit all of them.
update public.items i set description = v.description
  from (values
    ('Tomato', 'Firm, red tomatoes for daily cooking.'),
    ('Onion', 'Dry red onions from Nashik.'),
    ('Potato', 'All-purpose potatoes.'),
    ('Bhindi (okra)', 'Tender green bhindi.'),
    ('Methi (fenugreek)', 'Fresh methi bunch, leaves and stems.'),
    ('Palak (spinach)', 'Fresh palak bunch.'),
    ('Coriander', 'Fresh coriander bunch.'),
    ('Cauliflower', 'Whole cauliflower, white florets.'),
    ('Cabbage', 'Whole green cabbage.'),
    ('Green chilli', 'Spicy green chillies.'),
    ('Capsicum', 'Green capsicum (shimla mirch).'),
    ('Brinjal', 'Purple brinjal for bharta and curries.')
  ) as v(name, description)
 where i.name = v.name and i.description is null;
end $fn$;
revoke execute on function private.categorize_items() from public, anon, authenticated;
select private.categorize_items();

alter table public.items alter column category_id set not null,
  alter column category_id set default 'a0000000-0000-4000-8000-000000000001'; -- Vegetables

-- Categories for buyers and vendors (active only, ordered).
create or replace function public.item_categories_list() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'slug', c.slug, 'image_path', c.image_path, 'sort', c.sort)
                  order by c.sort, c.name), '[]'::jsonb)
    from public.item_categories c where c.active
$$;

-- ---------------------------------------------------------------- address book (buyer_societies)
alter table public.buyer_societies
  add column label text check (label is null or label in ('home', 'parents', 'other')),
  add column tower text check (tower is null or char_length(tower) between 1 and 20),
  add column flat_no text check (flat_no is null or char_length(flat_no) between 1 and 20),
  add column updated_at timestamptz not null default now();

create or replace function public.my_addresses() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'society_id', b.society_id, 'society_name', s.name, 'area', s.area, 'address', s.address,
      'label', b.label, 'tower', b.tower, 'flat_no', b.flat_no, 'is_primary', b.is_primary,
      'served', public.society_served(b.society_id)) order by b.is_primary desc, b.created_at), '[]'::jsonb)
    from public.buyer_societies b join public.societies s on s.id = b.society_id
   where b.buyer_id = auth.uid()
$$;

-- Create or update the address for a society (max 3 societies; the first becomes primary).
create or replace function public.save_address(p_society_id uuid, p_label text default null, p_tower text default null, p_flat_no text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_role('buyer');
  v_label text := nullif(trim(lower(coalesce(p_label, ''))), '');
  v_tower text := nullif(trim(coalesce(p_tower, '')), '');
  v_flat text := nullif(trim(coalesce(p_flat_no, '')), '');
begin
  if not exists (select 1 from public.societies where id = p_society_id and active) then raise exception 'society_not_found'; end if;
  if v_label is not null and v_label not in ('home', 'parents', 'other') then raise exception 'invalid_label'; end if;
  if (v_tower is not null and char_length(v_tower) > 20) or (v_flat is not null and char_length(v_flat) > 20) then
    raise exception 'invalid_address';
  end if;
  if exists (select 1 from public.buyer_societies where buyer_id = v_uid and society_id = p_society_id) then
    update public.buyer_societies set label = v_label, tower = v_tower, flat_no = v_flat, updated_at = now()
     where buyer_id = v_uid and society_id = p_society_id;
    return;
  end if;
  if (select count(*) from public.buyer_societies where buyer_id = v_uid) >= 3 then raise exception 'too_many_addresses'; end if;
  insert into public.buyer_societies (buyer_id, society_id, is_primary, label, tower, flat_no)
  values (v_uid, p_society_id, not exists (select 1 from public.buyer_societies where buyer_id = v_uid), v_label, v_tower, v_flat);
end $$;

-- Remove an address; if it was primary, the oldest remaining one becomes primary.
create or replace function public.remove_address(p_society_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_role('buyer');
  v_was_primary boolean;
begin
  delete from public.buyer_societies where buyer_id = v_uid and society_id = p_society_id returning is_primary into v_was_primary;
  if v_was_primary is null then raise exception 'society_not_saved'; end if;
  if v_was_primary then
    update public.buyer_societies set is_primary = true
     where buyer_id = v_uid and society_id = (select society_id from public.buyer_societies where buyer_id = v_uid order by created_at limit 1);
  end if;
end $$;

-- ---------------------------------------------------------------- grants (SEC-08)
revoke execute on function public.item_categories_list(), public.my_addresses(), public.save_address(uuid, text, text, text),
  public.remove_address(uuid), public.default_item_category() from public, anon;
grant execute on function public.item_categories_list(), public.my_addresses(), public.save_address(uuid, text, text, text),
  public.remove_address(uuid) to authenticated;
