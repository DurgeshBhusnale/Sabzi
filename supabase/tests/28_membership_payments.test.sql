-- Membership payments (2026-12-05): begin, idempotent activation, stacking, price change, mismatch, failures, refunds,
-- webhook event dedupe, permissions, expiry of abandoned payments.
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
create function tests.as_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $$;
create table tests.ids (k text primary key, v uuid);
grant usage on schema tests to anon, authenticated, service_role;
grant execute on all functions in schema tests to anon, authenticated, service_role;
grant all on tests.ids to authenticated, service_role;

-- Begin a payment as the logged-in user and attach a Razorpay order id (as postgres).
create function tests.begin_as(p_uid uuid, p_order text) returns uuid language plpgsql as $$
declare v uuid;
begin
  perform tests.login(p_uid);
  v := (public.begin_membership_payment()->>'payment_id')::uuid;
  perform tests.logout();
  perform public.attach_razorpay_order(v, p_order);
  return v;
end $$;

select plan(36);
\set priya '''20000000-0000-4000-8000-000000000001'''
\set arjun '''20000000-0000-4000-8000-000000000002'''
\set ramesh '''10000000-0000-4000-8000-000000000001'''

-- ---------------------------------------------------------------- begin: refusals
select tests.login(:priya);
select throws_ok($$ select begin_membership_payment() $$, 'P0001', 'payments_disabled', 'payments off: no checkout');
select tests.logout();
update app_settings set value = 'true' where key = 'payments_enabled';
select tests.login(:priya);
select is((begin_membership_payment()->>'amount_paise')::int, 9900, 'amount comes from the plan');
select is((select count(*)::int from (select begin_membership_payment() from generate_series(1, 4)) x), 4, 'up to 5 checkouts an hour');
select throws_ok($$ select begin_membership_payment() $$, 'P0001', 'rate_limited', 'the 6th within an hour is refused');
select tests.logout();
delete from payments;

update vendors set status = 'pending' where user_id = :ramesh;
select tests.login(:ramesh);
select throws_ok($$ select begin_membership_payment() $$, 'P0001', 'vendor_not_verified', 'unverified vendors cannot pay');
select tests.logout();
update vendors set status = 'verified' where user_id = :ramesh;

insert into memberships (user_id, role, starts_at, ends_at, source) values (:priya, 'buyer', now(), now() + interval '61 days', 'admin_grant');
select tests.login(:priya);
select throws_ok($$ select begin_membership_payment() $$, 'P0001', 'membership_cap', 'no more than 3 periods ahead');
select tests.logout();
delete from memberships;

-- ---------------------------------------------------------------- activate, idempotent
insert into tests.ids values ('p1', tests.begin_as(:priya, 'order_TEST0000000001'));
select tests.as_service();
select is(activate_payment('order_TEST0000000001', 'pay_TEST00000000001', 9900), 'activated', 'webhook or confirm activates');
select tests.logout();
select is((select count(*)::int from memberships where user_id = :priya), 1, 'one membership');
select is((select ends_at - starts_at from memberships where user_id = :priya), interval '30 days', '30 days long');
select tests.as_service();
select is(activate_payment('order_TEST0000000001', 'pay_TEST00000000001', 9900), 'already', 'the second call is a no-op');
select tests.logout();
select is((select count(*)::int from memberships where user_id = :priya), 1, 'still exactly one membership');
select is((select status::text from payments where id = (select v from tests.ids where k = 'p1')), 'paid', 'payment marked paid');

-- ---------------------------------------------------------------- stacking
insert into tests.ids values ('p2', tests.begin_as(:priya, 'order_TEST0000000002'));
select tests.as_service();
select is(activate_payment('order_TEST0000000002', 'pay_TEST00000000002', 9900), 'activated', 'renewing early');
select tests.logout();
select is((select starts_at from memberships where payment_id = (select v from tests.ids where k = 'p2')),
          (select ends_at from memberships where payment_id = (select v from tests.ids where k = 'p1')), 'starts when the current one ends');

-- ---------------------------------------------------------------- price change while checking out
delete from memberships; delete from payments;
insert into tests.ids values ('p3', tests.begin_as(:priya, 'order_TEST0000000003'));
update membership_plans set price_paise = 19900, duration_days = 60 where role = 'buyer';
select tests.as_service();
select is(activate_payment('order_TEST0000000003', 'pay_TEST00000000003', 9900), 'activated', 'the stored amount is what counts');
select tests.logout();
select is((select ends_at - starts_at from memberships where payment_id = (select v from tests.ids where k = 'p3')),
          interval '30 days', 'and the length bought at the time');
update membership_plans set price_paise = 9900, duration_days = 30 where role = 'buyer';

-- ---------------------------------------------------------------- mismatch, unknown, failed
insert into tests.ids values ('p4', tests.begin_as(:arjun, 'order_TEST0000000004'));
select tests.as_service();
select is(activate_payment('order_TEST0000000004', 'pay_TEST00000000004', 100), 'mismatch', 'a different amount does not activate');
select is(activate_payment('order_UNKNOWN0000001', 'pay_TEST00000000005', 9900), 'unknown_order', 'unknown order');
select tests.logout();
select is((select status::text from payments where id = (select v from tests.ids where k = 'p4')), 'mismatch', 'marked mismatch');
select is((select count(*)::int from memberships where user_id = :arjun), 0, 'no membership for a mismatch');
select tests.as_service();
select mark_payment_failed('order_TEST0000000003', 'late failure');
select tests.logout();
select is((select status::text from payments where id = (select v from tests.ids where k = 'p3')), 'paid', 'a failure never downgrades a paid payment');
insert into tests.ids values ('p5', tests.begin_as(:arjun, 'order_TEST0000000005'));
select tests.as_service();
select mark_payment_failed('order_TEST0000000005', 'Payment declined by bank');
select tests.logout();
select is((select status::text from payments where id = (select v from tests.ids where k = 'p5')), 'failed', 'a failed attempt is recorded');

-- ---------------------------------------------------------------- refunds
select tests.as_service();
select mark_payment_refunded('pay_TEST00000000003', 5000);
select tests.logout();
select is((select status::text || ':' || refunded_paise from payments where id = (select v from tests.ids where k = 'p3')), 'paid:5000', 'partial refund is only recorded');
select tests.as_service();
select mark_payment_refunded('pay_TEST00000000003', 4900);
select tests.logout();
select is((select status::text from payments where id = (select v from tests.ids where k = 'p3')), 'refunded', 'full refund');
select ok((select cancelled_at is not null from memberships where payment_id = (select v from tests.ids where k = 'p3')), 'cancels the membership it bought');

-- ---------------------------------------------------------------- webhook events
select tests.as_service();
select is(record_payment_event('evt_1', 'payment.captured', '{}'), true, 'first delivery is new');
select is(record_payment_event('evt_1', 'payment.captured', '{}'), false, 'a repeat is a duplicate');
select forget_payment_event('evt_1');
select is(record_payment_event('evt_1', 'payment.captured', '{}'), true, 'a forgotten event (processing failed) can be processed again');

-- ---------------------------------------------------------------- permissions and my_payments
select tests.login(:priya);
select throws_ok($$ select activate_payment('order_TEST0000000003', 'pay_x', 9900) $$, '42501', null, 'users cannot activate');
select throws_ok($$ select record_payment_event('evt_2', 'x', '{}') $$, '42501', null, 'users cannot record events');
select throws_ok($$ select forget_payment_event('evt_1') $$, '42501', null, 'users cannot forget events');
select throws_ok($$ select * from payment_events $$, '42501', null, 'users cannot read events');
select is(jsonb_array_length(my_payments()), 1, 'my_payments lists my paid and refunded payments only');

-- ---------------------------------------------------------------- abandoned checkouts expire
select tests.logout();
insert into payments (user_id, role, plan_id, amount_paise, duration_days, created_at)
  values (:priya, 'buyer', (select id from membership_plans where role = 'buyer'), 9900, 30, now() - interval '25 hours');
select private.expire_payments();
select is((select status::text from payments where created_at < now() - interval '24 hours'), 'expired', 'created rows older than 24 h expire');

-- Two activations for one user (webhook for payment A, confirm for payment B) must not both start at the same end date.
-- A real concurrent test needs two sessions; this pins the per-user lock both writers take.
select ok(pg_get_functiondef('public.activate_payment(text,text,int)'::regprocedure) like '%pg_advisory_xact_lock(private.membership_lock_key(%',
  'activation takes the per-user membership lock before computing the start');
select ok(pg_get_functiondef('public.admin_grant_membership(uuid,int,text)'::regprocedure) like '%pg_advisory_xact_lock(private.membership_lock_key(%',
  'admin grants take the same lock');

select * from finish();
rollback;
