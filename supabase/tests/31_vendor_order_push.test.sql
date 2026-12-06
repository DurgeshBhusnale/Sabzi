-- Vendor revamp 4/4 (2026-12-06): every new order notifies the vendor, with the order's own context.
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
create function tests.slot() returns jsonb language sql security definer set search_path = '' as $$
  select public.order_slots('10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001')->0
$$;
create function tests.calls() returns jsonb language sql security definer set search_path = '' as $$
  select coalesce(jsonb_agg(convert_from(body, 'utf8')::jsonb order by id), '[]') from net.http_request_queue
$$;
create table tests.ids (k text primary key, v uuid);
grant usage on schema tests to anon, authenticated;
grant execute on all functions in schema tests to anon, authenticated;
grant all on tests.ids to authenticated;

select plan(13);
\set priya '''20000000-0000-4000-8000-000000000001'''
\set ramesh '''10000000-0000-4000-8000-000000000001'''

insert into private.settings values ('notify_url', 'http://localhost:9/functions/v1/notify'), ('notify_secret', 'test')
on conflict (key) do update set value = excluded.value;
delete from net.http_request_queue;

select tests.login(:priya);
insert into tests.ids values ('o1', (place_order(:ramesh, '40000000-0000-4000-8000-000000000001', (tests.slot()->>'stop_id')::uuid,
  (tests.slot()->>'date')::date, 'pickup', '[{"item_id":"70000000-0000-4000-8000-000000000001","qty":1},{"item_id":"70000000-0000-4000-8000-000000000002","qty":2}]')->>'order_id')::uuid);
insert into tests.ids values ('o2', (place_order(:ramesh, '40000000-0000-4000-8000-000000000001', (tests.slot()->>'stop_id')::uuid,
  (tests.slot()->>'date')::date, 'pickup', '[{"item_id":"70000000-0000-4000-8000-000000000002","qty":1}]')->>'order_id')::uuid);
select tests.logout();

select is(jsonb_array_length(tests.calls()), 2, 'two orders, two notify calls (no throttle)');
select is(tests.calls()->0->>'kind', 'vendor_order_new', 'kind is vendor_order_new');
select is((tests.calls()->0->>'ref')::uuid, (select v from tests.ids where k = 'o1'), 'ref is the order id');
select is((tests.calls()->1->>'ref')::uuid, (select v from tests.ids where k = 'o2'), 'second call is for the second order');

select is(notify_context('vendor_order_new', (select v from tests.ids where k = 'o1'))->'recipients'->0->>'user_id', :ramesh, 'sent to the vendor');
select is(notify_context('vendor_order_new', (select v from tests.ids where k = 'o1'))->'order'->>'buyer_name', 'Priya', 'buyer first name only');
select is((notify_context('vendor_order_new', (select v from tests.ids where k = 'o1'))->'order'->>'line_count')::int, 2, 'line count');
select is(notify_context('vendor_order_new', (select v from tests.ids where k = 'o1'))->'order'->>'society_name', 'Green Park Residency', 'society name');
select is(notify_context('vendor_order_new', (select v from tests.ids where k = 'o1'))->'order'->>'status', 'placed', 'status placed');
select ok(notify_context('vendor_order_new', (select v from tests.ids where k = 'o1'))::text not like '%99999%', 'no phone numbers in the context');
select ok('vendor_new_order' = any(enum_range(null::notif_type)::text[]), 'notif_type has vendor_new_order');
-- Every NotifKind the notify function can insert (packages/shared/src/notifications.ts) must exist in the enum.
select is(array(select k from unnest(array['arrival','leaving_soon','deal','not_coming','vendor_new_rating','society_added','order_update',
  'vendor_order_update','vendor_new_orders','vendor_new_order','order_arrival','vendor_item_review','membership_expiring','membership_expired']) k
  where k <> all(enum_range(null::notif_type)::text[])), '{}'::text[], 'every notification kind can be stored');
select is(notify_context('vendor_order_new', '00000000-0000-4000-8000-000000000000'), null, 'unknown order: no context');

select * from finish();
rollback;
