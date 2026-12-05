-- Buyer shop revamp (2026-11-29): Home, vendor store, search, order slots.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

create schema tests;
create function tests.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function tests.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;
grant usage on schema tests to anon, authenticated;
grant execute on all functions in schema tests to anon, authenticated;

select plan(19);
\set priya '''20000000-0000-4000-8000-000000000001'''
\set meera '''20000000-0000-4000-8000-000000000003'''
\set ramesh '''10000000-0000-4000-8000-000000000001'''
\set sunita '''10000000-0000-4000-8000-000000000002'''
\set imran '''10000000-0000-4000-8000-000000000003'''
\set ganesh '''10000000-0000-4000-8000-000000000004'''
\set gp '''40000000-0000-4000-8000-000000000001'''
\set tv '''40000000-0000-4000-8000-000000000003'''
\set nv '''40000000-0000-4000-8000-000000000004'''

-- ---------------------------------------------------------------- Home
select tests.login(:priya);
select is((select count(*)::int from jsonb_array_elements(shop_home(:gp)->'vendors')), 2, 'Green Park home: Ramesh and Imran');
select ok(exists (select 1 from jsonb_array_elements(shop_home(:gp)->'vendors') c where (c->>'vendor_id')::uuid = :ramesh::uuid
                  and jsonb_array_length(c->'menu'->'items') = 12), 'Ramesh card carries his 12 menu items');
select ok((select bool_and(e->>'category_id' is not null) from jsonb_array_elements(shop_menu(:ramesh)->'items') e), 'menu items carry their category');
select is(jsonb_array_length(shop_home(:gp)->'categories'), 6, 'home lists the categories');
select ok((select c->'next_visit' is not null from jsonb_array_elements(shop_home(:gp)->'vendors') c where (c->>'vendor_id')::uuid = :ramesh::uuid), 'next visit shown');
select is(jsonb_array_length(shop_home(:nv)->'vendors'), 0, 'an unverified vendor never shows (Ganesh at Nandanvan)');
select is((select (c->'menu'->>'is_today')::boolean from jsonb_array_elements(shop_home(:gp)->'vendors') c where (c->>'vendor_id')::uuid = :ramesh::uuid), true, 'today''s menu is used when published');
select ok((select (e->>'sold_out')::boolean from jsonb_array_elements(shop_menu(:ramesh)->'items') e where e->>'name' = 'Coriander'), 'sold out today is flagged');

-- deals are display-only and listed on Home
select tests.logout();
update menu_items set deal_price = 30, deal_at = now() where menu_id = '80000000-0000-4000-8000-000000000001' and item_id = '70000000-0000-4000-8000-000000000001';
select tests.login(:priya);
select is((select (d->>'deal_price')::numeric from jsonb_array_elements(shop_home(:gp)->'deals') d where d->>'name' = 'Tomato'), 30::numeric, 'deal listed with its price');

-- ---------------------------------------------------------------- no menu today: no old menu either (2026-12-05)
select tests.logout();
update daily_menus set published_at = null where id = '80000000-0000-4000-8000-000000000001';
select tests.login(:priya);
select ok(not exists (select 1 from jsonb_array_elements(coalesce(shop_menu(:ramesh)->'items', '[]')) e where e->>'kind' = 'daily'),
  'no menu today: yesterday''s menu is not shown');
select throws_ok(format($$ select place_order(%L, %L, %L, %L, 'pickup', '[{"item_id":"70000000-0000-4000-8000-000000000001","qty":1}]') $$,
  :ramesh, :gp, order_slots(:ramesh, :gp)->0->>'stop_id', order_slots(:ramesh, :gp)->0->>'date'), 'P0001', 'item_unavailable', 'and its items cannot be ordered');
select ok(shop_menu(:ramesh) is null or jsonb_array_length(shop_menu(:ramesh)->'items') > 0, 'nothing to show reads as no menu');

-- ---------------------------------------------------------------- vendor store
select is((shop_vendor(:ramesh, :gp)->>'serves_society')::boolean, true, 'Ramesh serves Green Park');
select is((shop_vendor(:sunita, :gp)->>'serves_society')::boolean, false, 'Sunita does not serve Green Park');
select is((shop_vendor(:ganesh, :nv)->>'available')::boolean, false, 'unverified vendor page is unavailable');
select ok(shop_vendor(:ramesh, :gp)::text not like '%9999900001%', 'no phone number in the store payload');

-- ---------------------------------------------------------------- search and categories
select tests.login(:meera);
select is((select count(*)::int from jsonb_array_elements(shop_search(:tv, 'sprouts')) e), 1, 'search "sprouts" finds Sunita''s live own product (sprouts left Pheri''s list)');
select is((select count(*)::int from jsonb_array_elements(shop_search(:tv, null, 'a0000000-0000-4000-8000-000000000003')) e), 2, 'fruits category: banana and papaya');
select is((select e->>'vendor_name' from jsonb_array_elements(shop_search(:tv, 'banana')) e limit 1), 'Sunita Fresh', 'results carry the vendor name');

select tests.logout();
select * from finish();
rollback;
