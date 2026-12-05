-- Owner bug list (2026-12-05): delivery window opens 30 min before the visit, 24 h undo, buyer note needs a reply,
-- terms acceptance, "email already has an account".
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
create function tests.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $$;
create table tests.ids (k text primary key, v uuid);
grant usage on schema tests to anon, authenticated;
grant execute on all functions in schema tests to anon, authenticated;
grant all on tests.ids to authenticated;

select plan(33);
\set priya '''20000000-0000-4000-8000-000000000001'''
\set ramesh '''10000000-0000-4000-8000-000000000001'''
\set gp '''40000000-0000-4000-8000-000000000001'''

-- A confirmed order whose visit starts in 40 minutes.
with x as (
  insert into orders (number, buyer_id, vendor_id, society_id, slot_date, slot_start, slot_end, cutoff_at, fulfilment, status, total, confirmed_at)
  values ('FIXAA1', :priya, :ramesh, :gp, ist_today(), now() + interval '40 minutes', now() + interval '2 hours', now() - interval '1 hour',
          'pickup', 'confirmed', 80, now())
  returning id)
insert into tests.ids select 'o1', id from x;
with x as (
  insert into orders (number, buyer_id, vendor_id, society_id, slot_date, slot_start, slot_end, cutoff_at, fulfilment, status, total, confirmed_at)
  values ('FIXAA2', :priya, :ramesh, :gp, ist_today(), now() + interval '20 minutes', now() + interval '2 hours', now() - interval '1 hour',
          'pickup', 'confirmed', 60, now())
  returning id)
insert into tests.ids select 'o2', id from x;

-- ---------------------------------------------------------------- 30-minute window
select tests.login(:ramesh);
select throws_ok(format($$ select mark_order_delivery(array[%L]::uuid[], 'delivered') $$, (select v from tests.ids where k = 'o1')),
  'P0001', 'delivery_window_closed', '40 minutes before the visit: too early');
select is(mark_order_delivery(array[(select v from tests.ids where k = 'o2')], 'delivered'), 1, '20 minutes before the visit: can mark');
select ok((select (o->>'undo_until')::timestamptz > now() + interval '23 hours' from jsonb_array_elements(vendor_orders()) o
            where (o->>'id')::uuid = (select v from tests.ids where k = 'o2')), 'vendor_orders tells when the undo closes');
select ok((select o->>'mark_until' is not null from jsonb_array_elements(vendor_orders()) o
            where (o->>'id')::uuid = (select v from tests.ids where k = 'o1')), 'and when marking closes');

-- ---------------------------------------------------------------- final amount on a delivered order keeps the delivery time
select tests.logout();
update orders set delivered_at = now() - interval '2 hours' where id = (select v from tests.ids where k = 'o2');
select tests.login(:ramesh);
select is(mark_order_delivery(array[(select v from tests.ids where k = 'o2')], 'delivered', null, 55), 1, 'final amount added later');
select ok((select delivered_at < now() - interval '1 hour' and final_amount = 55 from orders where id = (select v from tests.ids where k = 'o2')),
  'delivery time is kept');
select throws_ok(format($$ select mark_order_delivery(array[%L]::uuid[], 'not_delivered', 'other') $$, (select v from tests.ids where k = 'o2')),
  'P0001', 'delivery_window_closed', 'switching a mark needs an undo first');

-- ---------------------------------------------------------------- 24-hour undo
select is(mark_order_delivery(array[(select v from tests.ids where k = 'o2')], 'reset'), 1, 'vendor undoes "delivered"');
select ok((select status = 'confirmed' and delivered_at is null and final_amount is null and mark_until > now() + interval '23 hours'
             from orders where id = (select v from tests.ids where k = 'o2')), 'back to confirmed, can be marked for 24 h');
select is(mark_order_delivery(array[(select v from tests.ids where k = 'o2')], 'not_delivered', 'buyer_not_there'), 1, 'marked not delivered');
select is(mark_order_delivery(array[(select v from tests.ids where k = 'o2')], 'reset'), 1, '"not delivered" can be undone too');
select ok((select mark_until < now() + interval '24 hours' + interval '1 minute' from orders where id = (select v from tests.ids where k = 'o2')),
  'a second undo does not extend the window');

-- Mark / undo can't keep an order open: once the window from the first undo is over, no more undos.
select is(mark_order_delivery(array[(select v from tests.ids where k = 'o2')], 'delivered'), 1, 'marked again');
select tests.logout();
update orders set mark_until = now() - interval '1 minute' where id = (select v from tests.ids where k = 'o2');
select tests.login(:ramesh);
select throws_ok(format($$ select mark_order_delivery(array[%L]::uuid[], 'reset') $$, (select v from tests.ids where k = 'o2')),
  'P0001', 'delivery_window_closed', 'no undo after the undo window has closed');

select tests.logout();
update orders set status = 'delivered', delivered_at = now() - interval '25 hours', mark_until = null where id = (select v from tests.ids where k = 'o2');
select tests.login(:ramesh);
select throws_ok(format($$ select mark_order_delivery(array[%L]::uuid[], 'reset') $$, (select v from tests.ids where k = 'o2')),
  'P0001', 'delivery_window_closed', 'no undo after 24 hours');

-- An order from three days ago, undone yesterday evening: still listed and still markable.
select tests.logout();
update orders set status = 'confirmed', delivered_at = null, slot_date = ist_today() - 3,
                  slot_start = now() - interval '3 days', slot_end = now() - interval '3 days' + interval '1 hour',
                  mark_until = now() + interval '5 hours'
 where id = (select v from tests.ids where k = 'o2');
select tests.login(:ramesh);
select ok(exists (select 1 from jsonb_array_elements(vendor_orders()) o where (o->>'id')::uuid = (select v from tests.ids where k = 'o2')),
  'an undone order outside the usual dates is still in the list');
select is(mark_order_delivery(array[(select v from tests.ids where k = 'o2')], 'delivered'), 1, 'and can be marked again');

-- ---------------------------------------------------------------- buyer note needs a reply
select tests.logout();
with x as (
  insert into orders (number, buyer_id, vendor_id, society_id, slot_date, slot_start, slot_end, cutoff_at, fulfilment, status, total, buyer_note)
  values ('FIXAA3', :priya, :ramesh, :gp, ist_today() + 1, now() + interval '1 day', now() + interval '1 day 2 hours', now() + interval '20 hours',
          'pickup', 'placed', 80, 'Is the spinach fresh?')
  returning id)
insert into tests.ids select 'o3', id from x;
with x as (
  insert into orders (number, buyer_id, vendor_id, society_id, slot_date, slot_start, slot_end, cutoff_at, fulfilment, status, total)
  values ('FIXAA4', :priya, :ramesh, :gp, ist_today() + 1, now() + interval '1 day', now() + interval '1 day 2 hours', now() + interval '20 hours',
          'pickup', 'placed', 80)
  returning id)
insert into tests.ids select 'o4', id from x;
with x as (
  insert into orders (number, buyer_id, vendor_id, society_id, slot_date, slot_start, slot_end, cutoff_at, fulfilment, status, total, buyer_note)
  values ('FIXAA5', :priya, :ramesh, :gp, ist_today() + 1, now() + interval '1 day', now() + interval '1 day 2 hours', now() + interval '20 hours',
          'pickup', 'placed', 80, E' 
	')
  returning id)
insert into tests.ids select 'o5', id from x;
select tests.login(:ramesh);
select throws_ok(format($$ select answer_order(%L, 'accept') $$, (select v from tests.ids where k = 'o3')), 'P0001', 'reply_required', 'accept needs a reply to the buyer''s note');
select is(answer_order((select v from tests.ids where k = 'o3'), 'accept', 'Yes, fresh this morning')->>'status', 'confirmed', 'accepted with a reply');
select is(answer_order((select v from tests.ids where k = 'o4'), 'accept')->>'status', 'confirmed', 'no buyer note: the reply stays optional');
select is(answer_order((select v from tests.ids where k = 'o5'), 'accept')->>'status', 'confirmed', 'a note of only line breaks counts as none (as in the app)');

-- ---------------------------------------------------------------- terms
select tests.login(:priya);
select lives_ok($$ select accept_terms(1) $$, 'buyer records the terms');
select is((select terms_version from profiles where user_id = :priya), 1, 'version stored');
select throws_ok($$ select accept_terms(0) $$, 'P0001', 'invalid_input', 'bad version refused');
select tests.as_anon();
select throws_ok($$ select accept_terms(1) $$, '42501', null, 'not callable signed out');

-- ---------------------------------------------------------------- email account check
select tests.logout();
update auth.users set email = 'priya@example.com', email_confirmed_at = now() where id = :priya;
update auth.users set email = 'ramesh@example.com', email_confirmed_at = null where id = :ramesh;
select tests.as_anon();
select is(email_account_exists(' Priya@Example.com '), true, 'an existing email is found (case and spaces ignored)');
select is(email_account_exists('nobody@example.com'), false, 'a new email is not');
select is(email_account_exists('ramesh@example.com'), false, 'an email never verified does not count (unfinished sign-up)');
select throws_ok($$ select email_account_exists(repeat('a', 250) || '@x.com') $$, 'P0001', 'invalid_email', 'over-long email refused');
select lives_ok($$ select email_account_exists('n' || g || '@example.com') from generate_series(1, 17) g $$, 'up to 20 checks an hour');
select throws_ok($$ select email_account_exists('one-more@example.com') $$, 'P0001', 'too_many_requests', 'then the caller is throttled (enumeration)');

-- Behind Cloudflare the IP is cf-connecting-ip; a made-up X-Forwarded-For on each call doesn't reset the count.
select lives_ok($$ do $d$ begin
  for g in 1..20 loop
    perform set_config('request.headers', json_build_object('cf-connecting-ip', '5.5.5.5', 'x-forwarded-for', '10.0.0.' || g)::text, true);
    perform email_account_exists('x' || g || '@example.com');
  end loop; end $d$ $$, '20 checks from one Cloudflare IP');
select throws_ok($$ select set_config('request.headers', '{"cf-connecting-ip":"5.5.5.5","x-forwarded-for":"10.9.9.9"}', true), email_account_exists('y@example.com') $$,
  'P0001', 'too_many_requests', 'a spoofed X-Forwarded-For does not get round the cap');

select * from finish();
rollback;
