-- Lane 3 (2026-11-30): vendor custom item photo/category rules, admin categories and items, order metrics.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

create schema tests;
create function tests.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function tests.anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $$;
create function tests.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;
grant usage on schema tests to anon, authenticated;
grant execute on all functions in schema tests to anon, authenticated;

select plan(24);
\set owner '''30000000-0000-4000-8000-000000000001'''
\set priya '''20000000-0000-4000-8000-000000000001'''
\set arjun '''20000000-0000-4000-8000-000000000002'''
\set ramesh '''10000000-0000-4000-8000-000000000001'''
\set sunita '''10000000-0000-4000-8000-000000000002'''
\set gp '''40000000-0000-4000-8000-000000000001'''
\set tv '''40000000-0000-4000-8000-000000000003'''
\set veg '''a0000000-0000-4000-8000-000000000001'''
\set sprouts '''a0000000-0000-4000-8000-000000000005'''
\set herbs '''a0000000-0000-4000-8000-000000000006'''
\set tomato '''70000000-0000-4000-8000-000000000001'''

-- ---------------------------------------------------------------- vendor custom item (category, description, photo)
select tests.login(:ramesh);
select lives_ok(format($$ insert into items (name, default_unit, is_custom, approved, created_by, category_id, description, image_path)
  values ('Kokum', 'pack', true, false, %L, %L, 'Dried kokum for solkadhi.', %L) $$, :ramesh, :herbs, '10000000-0000-4000-8000-000000000001/custom-1.jpg'),
  'vendor adds a custom pack item with category, description and a photo in his folder');
select is((select category_id from items where name = 'Kokum'), :herbs::uuid, 'custom item keeps its category');
select throws_ok(format($$ insert into items (name, default_unit, is_custom, approved, created_by, category_id, image_path)
  values ('Kokum two', 'box', true, false, %L, %L, %L) $$, :ramesh, :herbs, '10000000-0000-4000-8000-000000000002/x.jpg'),
  '42501', null, 'photo path in another vendor''s folder is refused');
select throws_ok(format($$ insert into items (name, default_unit, is_custom, approved, created_by, category_id, description)
  values ('Kokum three', 'box', true, false, %L, %L, %L) $$, :ramesh, :herbs, repeat('x', 201)),
  '23514', null, 'description over 200 characters is refused');

-- storage: own folder only
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('item-images', '10000000-0000-4000-8000-000000000001/custom-1.jpg') $$,
  'vendor uploads a custom item photo into his folder');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('item-images', 'master/tomato.jpg') $$,
  '42501', null, 'vendor cannot write the master pictures');
select tests.login(:priya);
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('item-images', '20000000-0000-4000-8000-000000000001/x.jpg') $$,
  '42501', null, 'a buyer cannot upload item pictures');

-- inactive categories cannot be picked by vendors
select tests.login(:owner);
update item_categories set active = false where id = :sprouts;
select tests.login(:ramesh);
select throws_ok(format($$ insert into items (name, default_unit, is_custom, approved, created_by, category_id)
  values ('Chana sprouts', 'pack', true, false, %L, %L) $$, :ramesh, :sprouts), '42501', null, 'vendor cannot use an inactive category');

-- ---------------------------------------------------------------- admin categories (table writes under admin RLS)
select tests.login(:owner);
select lives_ok($$ insert into item_categories (name, slug, sort) values ('Dry fruits', 'dry-fruits', 7) $$, 'admin adds a category');
select lives_ok($$ update item_categories set name = 'Dry fruits & nuts', sort = 8, image_path = 'categories/dry.jpg' where slug = 'dry-fruits' $$, 'admin edits name, image and sort');
select is((select count(*)::int from item_categories where not active), 1, 'admin sees inactive categories too');
select ok(not exists (select 1 from jsonb_array_elements(item_categories_list()) c where c->>'slug' = 'sprouts-healthy'), 'deactivated category leaves the public list');
select throws_ok($$ insert into item_categories (name, slug) values ('Bad', 'Bad Slug') $$, '23514', null, 'slug format checked');
update item_categories set active = true where id = :sprouts;

select tests.login(:ramesh);
update item_categories set name = 'Hacked' where slug = 'vegetables';
select is((select name from item_categories where slug = 'vegetables'), 'Vegetables', 'a vendor cannot edit categories');
select throws_ok($$ insert into item_categories (name, slug) values ('Mine', 'mine') $$, '42501', null, 'a vendor cannot add categories');

-- ---------------------------------------------------------------- admin items list shows category and description
select tests.login(:owner);
select is((select x->>'category_name' from jsonb_array_elements(admin_items()) x where x->>'name' = 'Kokum'), 'Herbs & others', 'admin_items: category name');
select is((select x->>'description' from jsonb_array_elements(admin_items()) x where x->>'name' = 'Kokum'), 'Dried kokum for solkadhi.', 'admin_items: description');

-- ---------------------------------------------------------------- order metrics
select tests.logout();
insert into orders (number, buyer_id, vendor_id, society_id, slot_date, slot_start, slot_end, cutoff_at, fulfilment, status, total, confirmed_at) values
  ('MTRC21', :priya, :ramesh, :gp, ist_today(), now() + interval '1 day', now() + interval '1 day 1 hour', now() + interval '20 hours', 'pickup', 'placed', 40, null),
  ('MTRC22', :priya, :ramesh, :gp, ist_today(), now() + interval '1 day', now() + interval '1 day 1 hour', now() + interval '20 hours', 'pickup', 'confirmed', 60, now()),
  ('MTRC23', :arjun, :ramesh, :gp, ist_today(), now() - interval '2 hours', now() - interval '1 hour', now() - interval '6 hours', 'pickup', 'delivered', 80, now() - interval '5 hours'),
  ('MTRC24', :arjun, :ramesh, :gp, ist_today(), now() + interval '1 day', now() + interval '1 day 1 hour', now() + interval '20 hours', 'pickup', 'rejected', 20, null),
  ('MTRC25', :arjun, :sunita, :tv, ist_today(), now() + interval '1 day', now() + interval '1 day 1 hour', now() + interval '20 hours', 'pickup', 'confirmed', 30, now());

select tests.login(:owner);
select is(metrics_orders(null, ist_today(), ist_today()) - 'from' - 'to',
  jsonb_build_object('placed', 5, 'accepted', 3, 'delivered', 1, 'rejected', 1, 'buyers', 2), 'all areas: placed, accepted, delivered');
select is((metrics_orders('sus_pashan', ist_today(), ist_today())->>'placed')::int, 1, 'area filter (Tulsi Vihar is Sus–Pashan)');
select is((metrics_orders(null, ist_today() - 10, ist_today() - 5)->>'placed')::int, 0, 'date range filter');
select is((select count(*)::int from jsonb_array_elements(admin_orders(ist_today(), ist_today(), 'confirmed', :ramesh::uuid, null))), 1, 'admin_orders filters by status and vendor');
select ok(not exists (select 1 from jsonb_array_elements(admin_orders(ist_today(), ist_today())) o, jsonb_object_keys(o) k where k ilike '%phone%'),
  'admin orders carry the buyer name, never a phone number');

select tests.login(:ramesh);
select throws_ok($$ select metrics_orders() $$, 'P0001', null, 'a vendor cannot read order metrics');
select tests.anon();
select throws_ok($$ select metrics_orders() $$, '42501', null, 'anon cannot execute');

select * from finish();
rollback;
