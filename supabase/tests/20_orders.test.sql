-- Buyer shop revamp (2026-11-29): orders — place, accept, reject, re-price, cancel, deliver, expire, auto-close.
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
-- The vendor's next open visit to a society (whatever the time of day the tests run).
create function tests.slot(p_vendor uuid, p_society uuid) returns jsonb language sql security definer set search_path = '' as $$
  select public.order_slots(p_vendor, p_society)->0
$$;
-- Place an order for Priya with Ramesh at Green Park.
create function tests.place(p_items jsonb, p_fulfilment text default 'pickup', p_client uuid default null) returns jsonb
language sql as $$
  select public.place_order('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001',
    (tests.slot('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001')->>'stop_id')::uuid,
    (tests.slot('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001')->>'date')::date,
    p_fulfilment, p_items, 'Ring the bell', p_client)
$$;
create table tests.ids (k text primary key, v uuid);
grant usage on schema tests to anon, authenticated;
grant execute on all functions in schema tests to anon, authenticated;
grant all on tests.ids to authenticated;

select plan(47);
\set priya '''20000000-0000-4000-8000-000000000001'''
\set arjun '''20000000-0000-4000-8000-000000000002'''
\set meera '''20000000-0000-4000-8000-000000000003'''
\set ramesh '''10000000-0000-4000-8000-000000000001'''
\set sunita '''10000000-0000-4000-8000-000000000002'''
\set gp '''40000000-0000-4000-8000-000000000001'''
\set sh '''40000000-0000-4000-8000-000000000002'''
\set tv '''40000000-0000-4000-8000-000000000003'''
\set tomato '''70000000-0000-4000-8000-000000000001'''
\set onion '''70000000-0000-4000-8000-000000000002'''
\set coriander '''70000000-0000-4000-8000-000000000007'''
\set chilli '''70000000-0000-4000-8000-000000000010'''
\set cabbage '''70000000-0000-4000-8000-000000000009'''

-- ---------------------------------------------------------------- place
select tests.login(:priya);
select ok(tests.slot(:ramesh, :gp) is not null, 'Ramesh has an open visit at Green Park');
select lives_ok($$ insert into tests.ids values ('o1', (tests.place('[{"item_id":"70000000-0000-4000-8000-000000000001","qty":1.5},{"item_id":"70000000-0000-4000-8000-000000000010","qty":2}]'::jsonb, 'door', 'b0000000-0000-4000-8000-000000000001')->>'order_id')::uuid) $$, 'place a door-delivery order');
select is((select status::text from orders where id = (select v from tests.ids where k = 'o1')), 'placed', 'order waits for the vendor');
select is((select total from orders where id = (select v from tests.ids where k = 'o1')), 100::numeric, 'total = 1.5 kg × ₹40 + 2 × ₹20');
select is((select address_flat from orders where id = (select v from tests.ids where k = 'o1')), '304', 'address snapshot copied');
select ok((select number ~ '^[2-9A-HJKMNP-Z]{6}$' from orders where id = (select v from tests.ids where k = 'o1')), 'six-character order number');
select is((tests.place('[{"item_id":"70000000-0000-4000-8000-000000000001","qty":1}]'::jsonb, 'door', 'b0000000-0000-4000-8000-000000000001')->>'order_id')::uuid,
          (select v from tests.ids where k = 'o1'), 'retry with the same client_id returns the same order');
select is((select count(*)::int from orders where buyer_id = :priya), 1, 'no duplicate order on retry');

select throws_ok($$ select tests.place('[{"item_id":"70000000-0000-4000-8000-000000000001","qty":0.3}]'::jsonb) $$, 'P0001', 'invalid_qty', 'kg needs 250 g steps');
select throws_ok($$ select tests.place('[{"item_id":"70000000-0000-4000-8000-000000000010","qty":1.5}]'::jsonb) $$, 'P0001', 'invalid_qty', 'count units need whole numbers');
select throws_ok($$ select tests.place('[{"item_id":"70000000-0000-4000-8000-000000000020","qty":1}]'::jsonb) $$, 'P0001', 'item_unavailable', 'item not on his menu');
select throws_ok($$ select tests.place('[]'::jsonb) $$, 'P0001', 'invalid_items', 'empty cart refused');
select throws_ok($$ select tests.place('[{"item_id":"70000000-0000-4000-8000-000000000001","qty":1},{"item_id":"70000000-0000-4000-8000-000000000001","qty":2}]'::jsonb) $$, 'P0001', 'invalid_items', 'duplicate lines refused');
select throws_ok(format($$ select place_order(%L, %L, %L, '2020-01-01', 'pickup', '[{"item_id":"70000000-0000-4000-8000-000000000001","qty":1}]') $$, :ramesh, :gp, '60000000-0000-4000-8000-000000000001'), 'P0001', 'slot_closed', 'past visit refused');
select ok((select (tests.slot(:ramesh, :gp)->>'date')::date > ist_today()), 'next open visit is a later day');
select lives_ok($$ insert into tests.ids values ('o2', (tests.place('[{"item_id":"70000000-0000-4000-8000-000000000007","qty":1}]'::jsonb)->>'order_id')::uuid) $$, 'coriander sold out today can be ordered for a later visit');

-- door delivery rules
select tests.login(:meera);
select throws_ok(format($$ select place_order(%L, %L, %L, %L, 'door', '[{"item_id":"70000000-0000-4000-8000-000000000001","qty":1}]') $$,
  :sunita, :tv, tests.slot(:sunita, :tv)->>'stop_id', tests.slot(:sunita, :tv)->>'date'), 'P0001', 'door_unavailable', 'Sunita does not deliver home');
select tests.login(:arjun);
select throws_ok(format($$ select place_order(%L, %L, %L, %L, 'door', '[{"item_id":"70000000-0000-4000-8000-000000000001","qty":1}]') $$,
  :ramesh, :sh, tests.slot(:ramesh, :sh)->>'stop_id', tests.slot(:ramesh, :sh)->>'date'), 'P0001', 'address_incomplete', 'door delivery needs a flat number');
select throws_ok(format($$ select place_order(%L, %L, %L, %L, 'pickup', '[{"item_id":"70000000-0000-4000-8000-000000000001","qty":1}]') $$,
  :ramesh, :gp, tests.slot(:ramesh, :gp)->>'stop_id', tests.slot(:ramesh, :gp)->>'date'), 'P0001', 'society_not_saved', 'buyer must have the society saved');

-- ---------------------------------------------------------------- privacy
select throws_ok(format($$ select order_detail(%L) $$, (select v from tests.ids where k = 'o1')), 'P0001', 'order_not_found', 'another buyer cannot read the order');
select is((select count(*)::int from orders), 0, 'another buyer sees no order rows');
select tests.login(:sunita);
select throws_ok(format($$ select answer_order(%L, 'accept') $$, (select v from tests.ids where k = 'o1')), 'P0001', 'order_not_found', 'another vendor cannot answer');

-- ---------------------------------------------------------------- vendor answers
select tests.login(:ramesh);
select is(jsonb_array_length(vendor_orders()), 2, 'vendor sees both orders');
select is((select o->>'buyer_name' from jsonb_array_elements(vendor_orders()) o where (o->>'id')::uuid = (select v from tests.ids where k = 'o1')), 'Priya Kulkarni', 'with the buyer name');
select ok(vendor_orders()::text not like '%9999900011%' and vendor_orders()::text not like '%phone%', 'never a phone number');
select throws_ok(format($$ select answer_order(%L, 'reject') $$, (select v from tests.ids where k = 'o2')), 'P0001', 'note_required', 'reject needs a note');
select is(answer_order((select v from tests.ids where k = 'o2'), 'reject', 'No coriander tomorrow')->>'status', 'rejected', 'vendor rejects with a note');
select is(answer_order((select v from tests.ids where k = 'o1'), 'reprice', 'Tomato went up', '[{"item_id":"70000000-0000-4000-8000-000000000001","price":44}]')->>'status',
          'price_changed', 'raising a price asks the buyer again');
select is((select total from orders where id = (select v from tests.ids where k = 'o1')), 106::numeric, 'new total 1.5 × ₹44 + ₹40');

select tests.login(:priya);
select is((select o->>'status' from jsonb_array_elements(my_orders()) o where (o->>'id')::uuid = (select v from tests.ids where k = 'o1')), 'price_changed', 'buyer sees the new price');
select lives_ok(format($$ select respond_to_price(%L, true) $$, (select v from tests.ids where k = 'o1')), 'buyer accepts the new price');
select is((select status::text from orders where id = (select v from tests.ids where k = 'o1')), 'confirmed', 'order confirmed');
select is((select o->>'vendor_note' from jsonb_array_elements(my_orders()) o where (o->>'id')::uuid = (select v from tests.ids where k = 'o2')), 'No coriander tomorrow', 'buyer sees the reject note');

-- price lowered: confirmed straight away
select lives_ok($$ insert into tests.ids values ('o3', (tests.place('[{"item_id":"70000000-0000-4000-8000-000000000009","qty":1}]'::jsonb)->>'order_id')::uuid) $$, 'third order');
select tests.login(:ramesh);
select throws_ok(format($$ select answer_order(%L, 'reprice', null, '[{"item_id":"70000000-0000-4000-8000-000000000009","price":25}]') $$, (select v from tests.ids where k = 'o3')),
  'P0001', 'reply_required', 'the buyer left a note: changing the price needs a reply');
select throws_ok(format($$ select answer_order(%L, 'accept', '  ') $$, (select v from tests.ids where k = 'o3')), 'P0001', 'reply_required', 'so does accepting (blank is not a reply)');
select is(answer_order((select v from tests.ids where k = 'o3'), 'reprice', 'Will ring the bell', '[{"item_id":"70000000-0000-4000-8000-000000000009","price":25}]')->>'status',
          'confirmed', 'lowering a price confirms straight away');

-- ---------------------------------------------------------------- delivery marking window
select throws_ok(format($$ select mark_order_delivery(array[%L]::uuid[], 'delivered') $$, (select v from tests.ids where k = 'o3')), 'P0001', 'delivery_window_closed', 'cannot mark delivered days before the visit');
select tests.logout();
update orders set slot_start = now() - interval '10 minutes', slot_end = now() + interval '30 minutes' where id = (select v from tests.ids where k = 'o3');
select tests.login(:ramesh);
select is(mark_order_delivery(array[(select v from tests.ids where k = 'o3')], 'delivered', null, 30), 1, 'vendor marks it delivered with the final amount');
select tests.login(:priya);
select lives_ok(format($$ select report_order_not_received(%L) $$, (select v from tests.ids where k = 'o3')), '"I didn''t get it" within 24 h');
select is((select count(*)::int from reports where reporter_id = :priya and text like 'Order #%'), 1, 'files a report for the admin');

-- ---------------------------------------------------------------- cancel and expiry
select lives_ok($$ insert into tests.ids values ('o4', (tests.place('[{"item_id":"70000000-0000-4000-8000-000000000002","qty":1}]'::jsonb)->>'order_id')::uuid) $$, 'fourth order');
select lives_ok(format($$ select cancel_order(%L) $$, (select v from tests.ids where k = 'o4')), 'buyer cancels a waiting order');
select tests.logout();
update orders set status = 'placed', slot_start = now() - interval '1 minute' where id = (select v from tests.ids where k = 'o4');
select tests.login(:priya);
select is((select o->>'status' from jsonb_array_elements(my_orders()) o where (o->>'id')::uuid = (select v from tests.ids where k = 'o4')), 'expired', 'unanswered order reads expired once the visit starts');
select tests.logout();
select ok(private.expire_orders() >= 1, 'expiry job writes it');

-- ---------------------------------------------------------------- auto-reject when the vendor skips the visit
select is((select status::text from orders where id = (select v from tests.ids where k = 'o1')), 'confirmed', 'o1 still confirmed');
insert into stop_skips (stop_id, date)
select stop_id, slot_date from orders where id = (select v from tests.ids where k = 'o1');
select is((select status::text || '/' || last_actor from orders where id = (select v from tests.ids where k = 'o1')), 'rejected/system', 'skipping the visit rejects its orders');

select * from finish();
rollback;
