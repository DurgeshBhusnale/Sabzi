-- Membership admin (2026-12-05): owner-only settings, plans, members, grants, cancels, payments, summary.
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
grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

select plan(24);
\set owner '''30000000-0000-4000-8000-000000000001'''
\set field '''30000000-0000-4000-8000-000000000002'''
\set priya '''20000000-0000-4000-8000-000000000001'''
\set ramesh '''10000000-0000-4000-8000-000000000001'''
\set ok_settings '''{"payments_enabled": true, "membership_required": {"buyer": true, "vendor": false}, "grace_days": {"buyer": 0, "vendor": 3}, "trial_days": {"buyer": 7, "vendor": 0}, "free_until": "2027-01-31"}'''

-- ---------------------------------------------------------------- not for field staff or users
select tests.login(:field);
select throws_ok($$ select admin_members() $$, 'P0001', 'owner_only', 'field staff cannot list members');
select throws_ok($$ select admin_payments() $$, 'P0001', 'owner_only', 'field staff cannot list payments');
select throws_ok(format($$ select admin_grant_membership(%L, 30, 'x') $$, :priya), 'P0001', 'owner_only', 'field staff cannot grant');
select tests.login(:priya);
select throws_ok(format($$ select admin_set_membership_settings(%L::jsonb) $$, :ok_settings), 'P0001', 'owner_only', 'a buyer cannot change settings');
select throws_ok($$ select admin_membership_summary() $$, 'P0001', 'owner_only', 'a buyer cannot see revenue');

-- ---------------------------------------------------------------- settings and plans
select tests.login(:owner);
select throws_ok($$ select admin_set_membership_settings('{"payments_enabled": true, "membership_required": {"buyer": true, "vendor": false}, "grace_days": {"buyer": 0, "vendor": 99}, "trial_days": {"buyer": 0, "vendor": 0}, "free_until": null}'::jsonb) $$,
  'P0001', 'invalid_settings', 'grace over 30 days is refused');
select lives_ok(format($$ select admin_set_membership_settings(%L::jsonb) $$, :ok_settings), 'valid settings save');
select is((select value from app_settings where key = 'grace_days'), '{"buyer": 0, "vendor": 3}'::jsonb, 'grace stored');
select is((select value from app_settings where key = 'free_until'), '"2027-01-31"'::jsonb, 'free until stored');
select lives_ok($$ select admin_set_plan('vendor', 'Pheri Vendor', 14900, 30, array['Publish your menu'], true) $$, 'plan saved');
select is((select price_paise from membership_plans where role = 'vendor'), 14900, 'new vendor price');
select lives_ok($$ select admin_set_plan('buyer', 'Pheri Membership', 9900, 30, array['Order'], false) $$, 'owner takes the buyer plan off sale');
select is((select count(*)::int from membership_plans), 2, 'admins still see a plan that is off sale');
select throws_ok($$ select admin_set_plan('vendor', 'Pheri Vendor', 50, 30, array[]::text[], true) $$, 'P0001', 'invalid_plan', 'price under ₹1 refused');

-- ---------------------------------------------------------------- grant, cancel, members
select throws_ok(format($$ select admin_grant_membership(%L, 30, '') $$, :priya), 'P0001', 'note_required', 'a grant needs a note');
select lives_ok(format($$ select admin_grant_membership(%L, 30, 'pilot') $$, :priya), 'owner grants 30 days');
select lives_ok(format($$ select admin_grant_membership(%L, 30, 'pilot vendor') $$, :ramesh), 'owner grants a vendor');
select ok(exists (select 1 from jsonb_array_elements(admin_members(p_status => 'active')) e where e->>'user_id' = :ramesh),
  'Ramesh is listed as active');
select ok(not exists (select 1 from jsonb_array_elements(admin_members()) e where e ? 'phone'), 'member rows carry no phone');
select lives_ok(format($$ select admin_cancel_membership((admin_user_membership(%L)->'memberships'->0->>'id')::uuid, 'test') $$, :priya), 'owner cancels');
select ok(admin_user_membership(:priya)->'memberships'->0->>'cancelled_at' is not null, 'the membership is cancelled (free_until still covers her)');
select ok(exists (select 1 from admin_actions a where a.subject_id = :priya and a.action = 'membership_granted' and a.detail->>'days' = '30'
  and a.actor_id = :owner), 'a grant is logged in admin_actions with who and how many days');
select ok(exists (select 1 from admin_actions a where a.subject_id = :priya and a.action = 'membership_cancelled' and a.detail->>'reason' = 'test'),
  'a cancel is logged in admin_actions with the reason');

-- ---------------------------------------------------------------- revenue
select tests.logout();
insert into payments (user_id, role, plan_id, amount_paise, duration_days, status, paid_at, razorpay_order_id, razorpay_payment_id)
  values (:priya, 'buyer', (select id from membership_plans where role = 'buyer'), 9900, 30, 'paid', now(), 'order_ADMIN000000001', 'pay_ADMIN0000000001');
select tests.login(:owner);
select is((admin_membership_summary()->>'revenue_month_paise')::int, 9900, 'revenue this month');

select * from finish();
rollback;
