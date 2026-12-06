-- Buyer shop revamp (2026-11-29): order notification triggers and contexts.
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
create function tests.kinds() returns text[] language sql security definer set search_path = '' as $$
  select coalesce(array_agg((convert_from(body, 'utf8')::jsonb)->>'kind' order by id), '{}') from net.http_request_queue
$$;
create table tests.ids (k text primary key, v uuid);
grant usage on schema tests to anon, authenticated;
grant execute on all functions in schema tests to anon, authenticated;
grant all on tests.ids to authenticated;

select plan(14);
\set priya '''20000000-0000-4000-8000-000000000001'''
\set ramesh '''10000000-0000-4000-8000-000000000001'''

insert into private.settings values ('notify_url', 'http://localhost:9/functions/v1/notify'), ('notify_secret', 'test')
on conflict (key) do update set value = excluded.value;
delete from net.http_request_queue;
delete from private.order_pings;

select tests.login(:priya);
insert into tests.ids values ('o1', (place_order(:ramesh, '40000000-0000-4000-8000-000000000001', (tests.slot()->>'stop_id')::uuid,
  (tests.slot()->>'date')::date, 'pickup', '[{"item_id":"70000000-0000-4000-8000-000000000001","qty":1}]')->>'order_id')::uuid);
insert into tests.ids values ('o2', (place_order(:ramesh, '40000000-0000-4000-8000-000000000001', (tests.slot()->>'stop_id')::uuid,
  (tests.slot()->>'date')::date, 'pickup', '[{"item_id":"70000000-0000-4000-8000-000000000002","qty":1}]')->>'order_id')::uuid);
select is(tests.kinds(), array['vendor_order_new', 'vendor_order_new'], 'each new order notifies the vendor (vendor revamp 2026-12-06; was a 30 min ping)');

select tests.logout();
select is((notify_context('vendor_orders', :ramesh)->>'order_count')::int, 2, 'ping context counts waiting orders');
delete from net.http_request_queue;

select tests.login(:ramesh);
select answer_order((select v from tests.ids where k = 'o1'), 'accept');
select is(tests.kinds(), array['order'], 'accept tells the buyer');
select answer_order((select v from tests.ids where k = 'o2'), 'reprice', null, '[{"item_id":"70000000-0000-4000-8000-000000000002","price":40}]');
select is(tests.kinds(), array['order', 'order'], 'new price tells the buyer');

select tests.login(:priya);
select respond_to_price((select v from tests.ids where k = 'o2'), true);
select is((tests.kinds())[3], 'vendor_order_price_accepted', 'buyer accepting the price tells the vendor');
select cancel_order((select v from tests.ids where k = 'o2'));
select is((tests.kinds())[4], 'vendor_order_cancelled', 'buyer cancelling tells the vendor');

select tests.logout();
select is(notify_context('order', (select v from tests.ids where k = 'o1'))->'order'->>'status', 'confirmed', 'order context has the status');
select is(notify_context('order', (select v from tests.ids where k = 'o1'))->'recipients'->0->>'user_id', :priya, 'order context: the buyer');
select is(notify_context('vendor_order_cancelled', (select v from tests.ids where k = 'o2'))->'order'->>'event', 'cancelled', 'vendor context event');
select is(notify_context('vendor_order_cancelled', (select v from tests.ids where k = 'o2'))->'order'->>'buyer_name', 'Priya Kulkarni', 'vendor context buyer name');
select ok(notify_context('vendor_order_cancelled', (select v from tests.ids where k = 'o2'))::text not like '%99999%', 'no phone numbers in contexts');

-- arrival with your order: Priya's confirmed order is for the next visit; arrive at that visit's gate on its date.
update orders set slot_date = ist_today() where id = (select v from tests.ids where k = 'o1');
insert into stop_events (id, vendor_id, gate_id, type) values ('c0000000-0000-4000-8000-000000000001', :ramesh, '50000000-0000-4000-8000-000000000001', 'arrived');
select ok((select bool_or((r->>'order_buyer')::boolean and r->>'user_id' = :priya)
             from jsonb_array_elements(notify_context('stop_event', 'c0000000-0000-4000-8000-000000000001')->'recipients') r),
          'arrival context includes the buyer with a confirmed order');
select is((select r->>'fulfilment' from jsonb_array_elements(notify_context('stop_event', 'c0000000-0000-4000-8000-000000000001')->'recipients') r
            where (r->>'order_buyer')::boolean), 'pickup', 'with the fulfilment');

-- a delivery mark that is undone does not re-notify "accepted"
delete from net.http_request_queue;
update orders set status = 'delivered', last_actor = 'vendor' where id = (select v from tests.ids where k = 'o1');
update orders set status = 'confirmed', last_actor = 'vendor' where id = (select v from tests.ids where k = 'o1');
select is(tests.kinds(), array['order'], 'delivered notifies, the undo does not');

select * from finish();
rollback;
