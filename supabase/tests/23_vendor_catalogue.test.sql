-- Vendor catalogue (2026-11-29): own products vs daily items, review status, hides, admin edits,
-- "not taking orders today", admin notes and history, admin buyer pages.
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
create function tests.slot(p_vendor uuid, p_society uuid) returns jsonb language sql security definer set search_path = '' as $$
  select public.order_slots(p_vendor, p_society)->0
$$;
-- Names on a vendor's shop menu.
create function tests.shop_names(p_vendor uuid) returns text[] language sql as $$
  select coalesce(array_agg(e->>'name' order by e->>'name'), '{}') from jsonb_array_elements(public.shop_menu(p_vendor)->'items') e
$$;
create function tests.my(p_name text) returns jsonb language sql as $$
  select e from jsonb_array_elements(public.my_items()) e where e->>'name' = p_name
$$;
create table tests.ids (k text primary key, v uuid);
grant usage on schema tests to anon, authenticated;
grant execute on all functions in schema tests to anon, authenticated;
grant all on tests.ids to authenticated;

select plan(71);
\set owner '''30000000-0000-4000-8000-000000000001'''
\set priya '''20000000-0000-4000-8000-000000000001'''
\set meera '''20000000-0000-4000-8000-000000000003'''
\set ramesh '''10000000-0000-4000-8000-000000000001'''
\set sunita '''10000000-0000-4000-8000-000000000002'''
\set tv '''40000000-0000-4000-8000-000000000003'''
\set sprouts '''a0000000-0000-4000-8000-000000000005'''
\set tomato '''70000000-0000-4000-8000-000000000001'''
\set onion '''70000000-0000-4000-8000-000000000002'''
\set kantola '''70000000-0000-4000-8000-000000000099'''
\set mix '''70000000-0000-4000-8000-0000000000a1'''
\set matki '''70000000-0000-4000-8000-0000000000a2'''
\set chana '''70000000-0000-4000-8000-0000000000a3'''
\set chaat '''70000000-0000-4000-8000-0000000000a4'''

-- ---------------------------------------------------------------- bug fix: buyers see approved items only
-- An old app could put a pending own product on the daily menu.
insert into menu_items (menu_id, item_id, price, unit, sort) values ('80000000-0000-4000-8000-000000000001', :kantola, 60, 'kg', 99);
select tests.login(:priya);
select ok(not ('Kantola (spiny gourd)' = any(tests.shop_names(:ramesh))), 'a pending own product on the menu never reaches the shop');

-- ---------------------------------------------------------------- sprouts left Pheri's list (owner, 2026-11-29)
select is((select count(*)::int from items where not is_custom and archived_at is null and lower(name) in ('moong sprouts', 'mixed sprouts')), 0,
  'Moong and Mixed sprouts are no longer on Pheri''s list');
select is((select count(*)::int from vendor_items vi join items i on i.id = vi.item_id where i.archived_at is not null and not i.is_custom), 0,
  'and no vendor lists them');

-- ---------------------------------------------------------------- own products in the shop
select tests.login(:meera);
select ok('Sunita''s sprouts mix' = any(tests.shop_names(:sunita)), 'an approved, priced own product is on sale without a daily menu entry');
select is((select e->>'kind' from jsonb_array_elements(shop_menu(:sunita)->'items') e where e->>'item_id' = :mix::text), 'own', 'it is marked as an own product');
select is((select (e->>'price')::numeric from jsonb_array_elements(shop_menu(:sunita)->'items') e where e->>'item_id' = :mix::text), 45::numeric, 'at its standing price');
select is((select e->>'unit' from jsonb_array_elements(shop_menu(:sunita)->'items') e where e->>'item_id' = :mix::text), 'pack', 'in its own unit');
select ok(not ('Matki sprouts' = any(tests.shop_names(:sunita))), 'a paused own product is not on sale');
select ok(not ('Chana sprouts' = any(tests.shop_names(:sunita))), 'a pending own product is not on sale');
select ok(not ('Sprouts chaat' = any(tests.shop_names(:sunita))), 'a rejected own product is not on sale');
select is((select e->>'kind' from jsonb_array_elements(shop_menu(:sunita)->'items') e where e->>'name' = 'Banana'), 'daily', 'menu items are daily items');

-- ---------------------------------------------------------------- hers only
select tests.login(:ramesh);
select throws_ok(format($$ insert into vendor_items (vendor_id, item_id) values (%L, %L) $$, :ramesh, :mix), '42501', null,
  'a vendor cannot list another vendor''s own product');

-- ---------------------------------------------------------------- my items
select tests.login(:sunita);
select is((select count(*)::int from jsonb_array_elements(my_items()) e where e->>'kind' = 'own'), 4, 'Sunita sees her 4 own products');
select is(tests.my('Sprouts chaat')->>'review_reason', 'Ready-to-eat food needs an FSSAI licence. Please call us.', 'with the reason it was not approved');
select is((tests.my('Sunita''s sprouts mix')->>'live')::boolean, true, 'live flag for an approved product');
select is((tests.my('Matki sprouts')->>'live')::boolean, false, 'not live while paused');

-- ---------------------------------------------------------------- add a product
select lives_ok(format($$ insert into tests.ids values ('ragi', (add_my_product('Ragi sprouts', %L, 'g250', 35, 'Sprouted finger millet.')->>'item_id')::uuid) $$, :sprouts),
  'vendor adds an own product with a standing price');
select is((select review_status::text from items where id = (select v from tests.ids where k = 'ragi')), 'pending', 'it waits for the team');
select ok(not ('Ragi sprouts' = any(tests.shop_names(:sunita))), 'and is not on sale yet');
select throws_ok(format($$ select add_my_product('Ragi two', %L, 'g250', 0) $$, :sprouts), 'P0001', 'invalid_price', 'a product needs a price');
select throws_ok(format($$ select add_my_product('ragi sprouts', %L, 'g250', 20) $$, :sprouts), 'P0001', 'item_name_taken', 'names are unique among her own products');
select tests.login(:ramesh);
select lives_ok(format($$ select add_my_product('Ragi sprouts', %L, 'g250', 30) $$, :sprouts), 'another vendor may use the same name for his own product');

-- ---------------------------------------------------------------- review
select throws_ok(format($$ select approve_item(%L) $$, (select v from tests.ids where k = 'ragi')), 'P0001', 'admin_only', 'a vendor cannot approve');
select tests.login(:owner);
select lives_ok(format($$ select approve_item(%L) $$, (select v from tests.ids where k = 'ragi')), 'admin approves the product');
select is((select is_custom from items where id = (select v from tests.ids where k = 'ragi')), true, 'it stays her own product (hers only)');
select throws_ok(format($$ select reject_item(%L, '  ') $$, :kantola), 'P0001', 'reason_required', 'rejecting needs a reason');
select lives_ok(format($$ select reject_item(%L, 'Please add a clear photo.') $$, :kantola), 'admin rejects with a reason');
select is((select count(*)::int from admin_actions where subject_id = :ramesh and action = 'item_rejected'), 1, 'the rejection is in the vendor''s history');
select tests.login(:meera);
select ok('Ragi sprouts' = any(tests.shop_names(:sunita)), 'approved product is on sale');

-- ---------------------------------------------------------------- edit
select tests.login(:sunita);
select lives_ok(format($$ select update_my_product(%L, 'Sunita''s sprouts mix', %L, 'pack', 50, 'Moong, matki and chana, sprouted at home this morning. 250 g pack.') $$, :mix, :sprouts),
  'price change on an approved product');
select is((select review_status::text from items where id = :mix), 'approved', 'a price change needs no approval');
select is((tests.my('Sunita''s sprouts mix')->>'price')::numeric, 50::numeric, 'new standing price saved');
select lives_ok(format($$ select update_my_product(%L, 'Matki sprouts (fresh)', %L, 'g250', 25, 'Moth bean sprouts for usal.') $$, :matki, :sprouts), 'rename a product');
select is((select review_status::text from items where id = :matki), 'pending', 'a new name goes back to the team');
select lives_ok(format($$ select update_my_product(%L, 'Sprouts chaat', %L, 'box', 60, 'Ready to eat with onion, tomato and lemon.') $$, :chaat, :sprouts), 'resubmit a rejected product');
select is((select review_status::text from items where id = :chaat), 'pending', 'a rejected product goes back for review on any edit');

-- ---------------------------------------------------------------- daily items keep prices and own products
select tests.login(:ramesh);
select lives_ok(format($$ select set_usual_items(array[%L, %L, %L]::uuid[]) $$, :tomato, :onion, :mix), 'Ramesh trims his daily items');
select is((select count(*)::int from jsonb_array_elements(my_items()) e where e->>'kind' = 'daily'), 2, 'two daily items left (another vendor''s product ignored)');
select is((tests.my('Tomato')->>'price')::numeric, 40::numeric, 'the default price survives');
select is((select count(*)::int from jsonb_array_elements(my_items()) e where e->>'kind' = 'own'), 2, 'his own products are untouched');

-- ---------------------------------------------------------------- not taking orders today (today's visits only)
select tests.login(:sunita);
select lives_ok($$ select set_orders_paused(true) $$, 'vendor stops taking orders today');
select tests.login(:meera);
select is((shop_vendor(:sunita, :tv)->>'orders_paused')::boolean, true, 'buyers see he is not taking orders today');
select ok(not exists (select 1 from jsonb_array_elements(order_slots(:sunita, :tv)) x where (x->>'date')::date = ist_today()),
  'checkout offers no visit today while paused');
select lives_ok(format($$ insert into tests.ids values ('o1', (place_order(%L, %L, %L, %L, 'pickup', %L)->>'order_id')::uuid) $$, :sunita, :tv,
  tests.slot(:sunita, :tv)->>'stop_id', tests.slot(:sunita, :tv)->>'date', jsonb_build_array(jsonb_build_object('item_id', :mix, 'qty', 2))),
  'a buyer can still order an own product for a later visit');
select is((select total from orders where id = (select v from tests.ids where k = 'o1')), 100::numeric, 'at its standing price (2 × ₹50)');
select tests.logout();
select throws_ok($$ insert into orders (number, buyer_id, vendor_id, society_id, stop_id, gate_name, slot_date, slot_start, slot_end, cutoff_at, fulfilment, total)
  select 'ZZZZZZ', buyer_id, vendor_id, society_id, stop_id, gate_name, ist_today(), slot_start, slot_end, cutoff_at, fulfilment, total
    from orders where id = (select v from tests.ids where k = 'o1') $$, 'P0001', 'orders_paused', 'no order for today''s visit can be written while paused');
select tests.login(:sunita);
select lives_ok($$ select set_orders_paused(false) $$, 'vendor takes orders again');
select is((shop_vendor(:sunita, :tv)->>'orders_paused')::boolean, false, 'buyers see he takes orders again');

-- ---------------------------------------------------------------- remove
select tests.login(:sunita);
select is(remove_my_item(:mix), 'archived', 'a product on an order is archived, not deleted');
select is(remove_my_item((select v from tests.ids where k = 'ragi')), 'deleted', 'an unused product is deleted');

-- ---------------------------------------------------------------- admin: hide, edit for the vendor
select tests.login(:owner);
select throws_ok(format($$ select admin_hide_vendor_item(%L, %L, '') $$, :ramesh, :tomato), 'P0001', 'reason_required', 'hiding needs a reason');
select lives_ok(format($$ select admin_hide_vendor_item(%L, %L, 'Wrong picture') $$, :ramesh, :tomato), 'admin hides one item');
select tests.login(:priya);
select ok(not ('Tomato' = any(tests.shop_names(:ramesh))), 'hidden item is gone from his shop');
select is((select count(*)::int from vendor_item_hides), 0, 'buyers cannot read hides');
select tests.login(:ramesh);
select is(tests.my('Tomato')->>'hidden_reason', 'Wrong picture', 'the vendor sees why');
select tests.login(:owner);
select lives_ok(format($$ select admin_unhide_vendor_item(%L, %L) $$, :ramesh, :tomato), 'admin shows it again');
select lives_ok(format($$ select admin_set_menu_price(%L, %L, 45) $$, :ramesh, :tomato), 'admin changes today''s menu price for him');
select is((select (e->>'price')::numeric from jsonb_array_elements(shop_menu(:ramesh)->'items') e where e->>'item_id' = :tomato::text), 45::numeric, 'buyers see the new price');
select throws_ok(format($$ select admin_add_vendor_item(%L, %L) $$, :ramesh, :chana), 'P0001', 'invalid_item', 'admin cannot give one vendor another''s own product');

-- ---------------------------------------------------------------- notes and history
select lives_ok(format($$ select admin_add_note(%L, 'Prefers calls after 2 PM.') $$, :ramesh), 'admin adds a note');
select is(jsonb_array_length(admin_history(:ramesh)->'notes'), 1, 'note shows on his page');
select ok((select count(*) from admin_actions where subject_id = :ramesh and action in ('item_hidden', 'item_unhidden', 'admin_menu_price')) = 3, 'hide, unhide and price edit are in the history');
select lives_ok(format($$ select set_vendor_status(%L, 'suspended', 'Test') $$, :ramesh), 'admin suspends');
select is((select detail->>'to' from admin_actions where subject_id = :ramesh and action = 'vendor_status' order by created_at desc limit 1), 'suspended', 'status change is logged');
select tests.login(:ramesh);
select is((select count(*)::int from admin_notes), 0, 'vendors cannot read admin notes');
select throws_ok(format($$ select admin_history(%L) $$, :ramesh), 'P0001', 'admin_only', 'or the history');

-- ---------------------------------------------------------------- admin buyers
select tests.logout();
create table tests.phone as select public.user_phone('20000000-0000-4000-8000-000000000001') as p;
grant select on tests.phone to authenticated;
select tests.login(:owner);
select ok((select e->>'phone_masked' like '+91 ••••• •%' from jsonb_array_elements(admin_buyers()) e where (e->>'id')::uuid = :priya), 'buyer list shows a masked phone');
select ok(admin_buyers()::text not like '%' || (select right(p, 10) from tests.phone) || '%', 'the buyer list never shows a full phone number');
select ok(jsonb_array_length(admin_buyer(:priya)->'addresses') >= 1 and admin_buyer(:priya)->'buyer'->>'phone' = (select p from tests.phone),
  'buyer page has addresses and the full phone number for disputes (admins only)');
select is(jsonb_array_length(admin_buyer(:meera)->'orders'), 1, 'buyer page lists her orders');
select tests.login(:priya);
select throws_ok($$ select admin_buyers() $$, 'P0001', 'admin_only', 'buyers cannot list buyers');

select * from finish();
rollback;
