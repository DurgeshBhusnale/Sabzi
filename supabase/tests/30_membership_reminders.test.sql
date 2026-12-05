-- Membership reminders (2026-12-05): 3 days before, 1 day before, and when it ends; each at most once.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);
\set priya '''20000000-0000-4000-8000-000000000001'''
\set arjun '''20000000-0000-4000-8000-000000000002'''
\set ramesh '''10000000-0000-4000-8000-000000000001'''
\set sunita '''10000000-0000-4000-8000-000000000002'''

insert into memberships (id, user_id, role, starts_at, ends_at, source) values
  ('a0000000-0000-4000-8000-000000000001', :priya, 'buyer', now() - interval '28 days', now() + interval '2 days', 'payment'),
  ('a0000000-0000-4000-8000-000000000002', :ramesh, 'vendor', now() - interval '29 days', now() + interval '20 hours', 'admin_grant'),
  ('a0000000-0000-4000-8000-000000000003', :sunita, 'vendor', now() - interval '30 days', now() - interval '2 hours', 'payment'),
  -- Arjun renewed early: the first one is followed by a stacked one, so no reminder for it.
  ('a0000000-0000-4000-8000-000000000004', :arjun, 'buyer', now() - interval '28 days', now() + interval '2 days', 'payment'),
  ('a0000000-0000-4000-8000-000000000005', :arjun, 'buyer', now() + interval '2 days', now() + interval '32 days', 'payment');

select private.enqueue_membership_reminders();
select is((select kind from membership_reminders where membership_id = 'a0000000-0000-4000-8000-000000000001'), 'd3', 'ends in 2 days → 3-day reminder');
select is((select kind from membership_reminders where membership_id = 'a0000000-0000-4000-8000-000000000002'), 'd1', 'ends in 20 hours → 1-day reminder');
select is((select kind from membership_reminders where membership_id = 'a0000000-0000-4000-8000-000000000003'), 'expired', 'ended 2 hours ago → ended');
select is((select count(*)::int from membership_reminders where membership_id in ('a0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000005')), 0,
  'no reminder when a later membership covers the gap');
select is((select count(*)::int from membership_reminders), 3, 'three reminders');

select private.enqueue_membership_reminders();
select is((select count(*)::int from membership_reminders), 3, 'running again sends nothing new');

select is(notify_context('membership', 'a0000000-0000-4000-8000-000000000002')->'membership'->>'reminder', 'd1', 'context carries the reminder');
select is(notify_context('membership', 'a0000000-0000-4000-8000-000000000002')->'recipients'->0->>'user_id', :ramesh, 'sent to the member');
select ok('membership_expiring' = any(enum_range(null::notif_type)::text[]), 'notif_type has membership_expiring');

select * from finish();
rollback;
