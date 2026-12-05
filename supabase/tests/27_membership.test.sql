-- Membership (2026-12-05): settings, plans, membership_status, and the two gates (placing an order, publishing a menu).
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
create function tests.slot(p_vendor uuid, p_society uuid) returns jsonb language sql security definer set search_path = '' as $$
  select public.order_slots(p_vendor, p_society)->0
$$;
-- A pickup order for Priya with Ramesh at Green Park.
create function tests.place() returns jsonb language sql as $$
  select public.place_order('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001',
    (tests.slot('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001')->>'stop_id')::uuid,
    (tests.slot('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001')->>'date')::date,
    'pickup', '[{"item_id":"70000000-0000-4000-8000-000000000001","qty":1}]'::jsonb, null, gen_random_uuid())
$$;
create function tests.gate(p_buyer boolean, p_vendor boolean) returns void language sql security definer set search_path = '' as $$
  update public.app_settings set value = jsonb_build_object('buyer', p_buyer, 'vendor', p_vendor) where key = 'membership_required'
$$;
create function tests.setting(p_key text, p_value jsonb) returns void language sql security definer set search_path = '' as $$
  update public.app_settings set value = p_value where key = p_key
$$;
create function tests.grant(p_user uuid, p_role public.member_role, p_start timestamptz, p_end timestamptz) returns uuid
language sql security definer set search_path = '' as $$
  insert into public.memberships (user_id, role, starts_at, ends_at, source) values (p_user, p_role, p_start, p_end, 'payment') returning id
$$;
create function tests.clear(p_user uuid) returns void language sql security definer set search_path = '' as $$
  delete from public.memberships where user_id = p_user
$$;
grant usage on schema tests to anon, authenticated;
grant execute on all functions in schema tests to anon, authenticated;

select plan(26);
\set priya '''20000000-0000-4000-8000-000000000001'''
\set ramesh '''10000000-0000-4000-8000-000000000001'''
\set menu '''[{"item_id":"70000000-0000-4000-8000-000000000001","price":40,"unit":"kg"}]'''

-- ---------------------------------------------------------------- seeded settings and plans
select is((select value from app_settings where key = 'membership_required'), '{"buyer": false, "vendor": false}'::jsonb, 'gates are off by default');
select is((select value from app_settings where key = 'payments_enabled'), 'false'::jsonb, 'online payment is off by default');
select is((select count(*)::int from membership_plans where price_paise = 9900 and duration_days = 30), 2, 'placeholder plans: ₹99 / 30 days for both roles');

-- ---------------------------------------------------------------- defaults change nothing
select tests.login(:priya);
select is((membership_status()->>'required')::boolean, false, 'not required by default');
select is((membership_status()->>'active')::boolean, false, 'Priya is not a member');
select is(membership_status()->>'source', 'none', 'source none');
select lives_ok($$ select tests.place() $$, 'gate off: ordering works as before');

-- ---------------------------------------------------------------- gates on
select tests.gate(true, true);
select throws_ok($$ select tests.place() $$, 'P0001', 'membership_required', 'gate on: a non-member cannot order');
select tests.login(:ramesh);
select throws_ok(format($$ select publish_menu(ist_today() + 1, %L::jsonb, null) $$, :menu), 'P0001', 'membership_required',
  'gate on: a non-member vendor cannot publish');
select is((membership_status()->>'vendor_verified')::boolean, true, 'vendor status says verified');

-- ---------------------------------------------------------------- paid, cancelled
select tests.grant(:priya, 'buyer', now() - interval '1 day', now() + interval '29 days');
select tests.login(:priya);
select is(membership_status()->>'source', 'paid', 'a current payment row counts');
select lives_ok($$ select tests.place() $$, 'a member can order');
select tests.logout();
update memberships set cancelled_at = now(), cancel_reason = 'test' where user_id = :priya;
select tests.login(:priya);
select throws_ok($$ select tests.place() $$, 'P0001', 'membership_required', 'a cancelled membership does not count');

-- ---------------------------------------------------------------- free until, trial
select tests.setting('free_until', to_jsonb(ist_today()::text));
select is(membership_status()->>'source', 'free_until', 'free until today (IST) counts');
select tests.setting('free_until', 'null');
select tests.setting('trial_days', '{"buyer": 400, "vendor": 0}');
select is(membership_status()->>'source', 'trial', 'trial counted from account creation');
select tests.setting('trial_days', '{"buyer": 0, "vendor": 0}');

-- ---------------------------------------------------------------- grace
select tests.grant(:ramesh, 'vendor', now() - interval '31 days', now() - interval '1 day');
select tests.login(:ramesh);
select is(membership_status()->>'source', 'grace', 'vendor 1 day after the end is in grace (2 days)');
select lives_ok(format($$ select publish_menu(ist_today() + 1, %L::jsonb, null) $$, :menu), 'a vendor in grace can publish');
select tests.clear(:ramesh);
select tests.grant(:ramesh, 'vendor', now() - interval '33 days', now() - interval '3 days');
select throws_ok(format($$ select publish_menu(ist_today() + 1, %L::jsonb, null) $$, :menu), 'P0001', 'membership_required',
  'after grace the vendor is blocked');
select tests.logout();
delete from daily_menus where vendor_id = :ramesh and date = ist_today();
select tests.login(:ramesh);
select lives_ok(format($$ select set_stock_photo(%L) $$, :ramesh || '/today.jpg'),
  'a lapsed vendor can still take today''s stock photo (only publishing is gated)');
select tests.grant(:priya, 'buyer', now() - interval '30 days', now() - interval '1 hour');
select tests.login(:priya);
select is((membership_status()->>'active')::boolean, false, 'buyers have no grace');

-- ---------------------------------------------------------------- today's live menu can still be edited
select tests.logout();
insert into daily_menus (vendor_id, date, published_at) values (:ramesh, ist_today(), now())
  on conflict (vendor_id, date) do update set published_at = coalesce(daily_menus.published_at, now());
select tests.login(:ramesh);
select lives_ok(format($$ select publish_menu(ist_today(), %L::jsonb, null) $$, :menu), 'today''s published menu can still be edited');

-- ---------------------------------------------------------------- row level security
select tests.grant(:ramesh, 'vendor', now(), now() + interval '30 days');
select tests.login(:priya);
select is((select count(*)::int from memberships where user_id <> :priya), 0, 'Priya sees only her memberships');
select ok((select count(*) from memberships) > 0, 'Priya sees her own memberships');
select throws_ok(format($$ insert into memberships (user_id, role, starts_at, ends_at, source) values (%L, 'buyer', now(), now() + interval '1 year', 'payment') $$, :priya),
  '42501', null, 'clients cannot write memberships');
select tests.logout();
update membership_plans set active = false where role = 'vendor';
select tests.login(:priya);
select is((select count(*)::int from membership_plans), 1, 'inactive plans are hidden');
select tests.as_anon();
select throws_ok($$ select * from membership_plans $$, '42501', null, 'anon cannot read plans');
select tests.logout();

select * from finish();
rollback;
