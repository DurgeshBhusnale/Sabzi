-- Vendor web portal (2026-11-29): monthly sales report for one vendor.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

create schema tests;
create function tests.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
-- One order with one line, written directly (the report reads what happened, not how).
create function tests.ord(p_vendor uuid, p_buyer uuid, p_day date, p_status order_status, p_total numeric, p_final numeric,
  p_item uuid, p_name text, p_qty numeric, p_line numeric, p_missed request_miss_reason default null, p_society uuid default '40000000-0000-4000-8000-000000000001')
returns void language plpgsql as $$
declare v uuid;
begin
  insert into orders (number, buyer_id, vendor_id, society_id, gate_name, slot_date, slot_start, slot_end, cutoff_at, fulfilment, status, total, final_amount, missed_reason)
  values (upper(substr(md5(random()::text), 1, 6)), p_buyer, p_vendor, p_society, 'Gate 1', p_day,
          (p_day + time '18:00') at time zone 'Asia/Kolkata', (p_day + time '20:00') at time zone 'Asia/Kolkata',
          (p_day + time '13:00') at time zone 'Asia/Kolkata', 'pickup', p_status, p_total, p_final, p_missed)
  returning id into v;
  insert into order_items (order_id, item_id, name, unit, qty, unit_price, line_total) values (v, p_item, p_name, 'kg', p_qty, 40, p_line);
end $$;
grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

select plan(16);
\set imran '''10000000-0000-4000-8000-000000000003'''
\set ramesh '''10000000-0000-4000-8000-000000000001'''
\set priya '''20000000-0000-4000-8000-000000000001'''
\set arjun '''20000000-0000-4000-8000-000000000002'''
\set owner '''30000000-0000-4000-8000-000000000001'''
\set gp '''40000000-0000-4000-8000-000000000001'''
\set sh '''40000000-0000-4000-8000-000000000002'''
\set tomato '''70000000-0000-4000-8000-000000000001'''
\set onion '''70000000-0000-4000-8000-000000000002'''

-- Imran, November 2026 (visit dates) and October 2026.
select tests.ord(:imran, :priya, '2026-11-03', 'delivered', 100, 90, :tomato, 'Tomato', 2.5, 100);
select tests.ord(:imran, :arjun, '2026-11-03', 'delivered', 60, null, :onion, 'Onion', 2, 60, null, :sh);
select tests.ord(:imran, :priya, '2026-11-10', 'rejected', 40, null, :tomato, 'Tomato', 1, 40);
select tests.ord(:imran, :arjun, '2026-11-10', 'not_delivered', 30, null, :onion, 'Onion', 1, 30, 'buyer_not_there');
select tests.ord(:imran, :priya, '2026-11-30', 'confirmed', 20, null, :tomato, 'Tomato', 0.5, 20);
select tests.ord(:imran, :priya, '2026-10-20', 'delivered', 50, null, :tomato, 'Tomato', 1.25, 50);
-- Another vendor in the same month: never counted for Imran.
select tests.ord(:ramesh, :priya, '2026-11-03', 'delivered', 999, null, :tomato, 'Tomato', 20, 999);

select tests.login(:imran);
select is((vendor_month_report('2026-11-17')->>'month'), '2026-11-01', 'any day picks its month');
select is((vendor_month_report('2026-11-17')->>'prev_month'), '2026-10-01', 'and the month before');
select is((vendor_month_report('2026-11-01')->'current'->>'sales')::numeric, 150::numeric, 'sales = delivered orders at the final amount (90 + 60)');
select is((vendor_month_report('2026-11-01')->'current'->>'delivered')::int, 2, 'two delivered');
select is((vendor_month_report('2026-11-01')->'current'->>'accepted')::int, 4, 'accepted = confirmed + delivered + not delivered');
select is((vendor_month_report('2026-11-01')->'current'->>'rejected')::int, 1, 'one rejected');
select is((vendor_month_report('2026-11-01')->'current'->>'placed')::int, 5, 'five orders in the month');
select is((vendor_month_report('2026-11-01')->'current'->>'avg_order')::numeric, 75::numeric, 'average delivered order');
select is((vendor_month_report('2026-11-01')->'previous'->>'sales')::numeric, 50::numeric, 'previous month sales');
select is(jsonb_array_length(vendor_month_report('2026-11-01')->'days'), 1, 'one visit day with sales');
select is((select (e->>'sales')::numeric from jsonb_array_elements(vendor_month_report('2026-11-01')->'societies') e where e->>'society_id' = :sh::text), 60::numeric, 'sales by society');
select is((select (e->>'qty')::numeric from jsonb_array_elements(vendor_month_report('2026-11-01')->'items') e where e->>'name' = 'Tomato'), 2.5::numeric, 'items count delivered lines only');
select is((vendor_month_report('2026-11-01')->'not_delivered'->>'buyer_not_there')::int, 1, 'not-delivered reasons');
select is((vendor_month_report('2025-01-01')->'current'->>'sales')::numeric, 0::numeric, 'an empty month is zeros');

select tests.login(:priya);
select throws_ok($$ select vendor_month_report('2026-11-01') $$, 'P0001', 'wrong_role', 'buyers cannot read a report');
select tests.login(:owner);
select throws_ok($$ select vendor_month_report('2026-11-01') $$, 'P0001', 'wrong_role', 'admins have no vendor report of their own');

select * from finish();
rollback;
