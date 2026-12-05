-- Security fixes 2026-12-05 (docs/audit/SECURITY_FIX_LIST.md): ABUSE-01, ABUSE-02, ABUSE-03, CONF-02, UPLOAD-01.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

create schema tests;
create function tests.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function tests.anon(p_ip text default '203.0.113.7') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('request.headers', json_build_object('x-forwarded-for', p_ip || ', 10.0.0.1')::text, true);
  perform set_config('role', 'anon', true);
end $$;
create function tests.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.headers', '', true);
end $$;
grant usage on schema tests to anon, authenticated;
grant execute on all functions in schema tests to anon, authenticated;

select plan(22);

-- ---------------------------------------------------------------- ABUSE-01 QR scans
select tests.logout();
delete from qr_scans;
select tests.anon('203.0.113.7');
select record_qr_scan('RMSH4K7P', 'web') from generate_series(1, 50);
select tests.logout();
select is((select count(*)::int from qr_scans), 1, 'ABUSE-01: 50 scans from one IP in a burst count once');

select tests.anon('198.51.100.9');
select record_qr_scan('RMSH4K7P', 'web');
select record_qr_scan('rmsh4k7p ', 'app');
select tests.logout();
select is((select count(*)::int from qr_scans), 3, 'ABUSE-01: another IP and the other source each count');

select tests.anon();
select record_qr_scan(repeat('A', 5000), 'web');
select record_qr_scan('GNSH9B5W', 'web');
select tests.logout();
select is((select count(*)::int from qr_scans), 3, 'ABUSE-01: oversized codes and unverified vendors record nothing');

insert into qr_scans (vendor_id, source, created_at)
  select '10000000-0000-4000-8000-000000000001', 'web', now() - interval '1 hour' from generate_series(1, 5000);
select tests.anon('192.0.2.55');
select record_qr_scan('RMSH4K7P', 'web');
select tests.logout();
select is((select count(*)::int from qr_scans), 5003, 'ABUSE-01: a vendor stops counting at 5000 scans a day');
select ok(has_function_privilege('anon', 'public.record_qr_scan(text, text)', 'execute'), 'ABUSE-01: the web QR page can still record scans');

-- ---------------------------------------------------------------- ABUSE-02 reports
select tests.login('20000000-0000-4000-8000-000000000001'); -- Priya (buyer)
select throws_ok(
  $$ insert into reports (reporter_id, vendor_id, reason) values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'rude') $$,
  '42501', null, 'ABUSE-02: reports can no longer be inserted straight into the table');
select lives_ok($$ select report_vendor('10000000-0000-4000-8000-000000000001', 'rude', 'Shouted at me') $$, 'ABUSE-02: report_vendor still works');
select lives_ok($$ select report_vendor('10000000-0000-4000-8000-000000000001', 'bad_quality') $$, 'ABUSE-02: second open report is fine');
select lives_ok($$ select report_vendor('10000000-0000-4000-8000-000000000001', 'wrong_weight') $$, 'ABUSE-02: third open report is fine');
select throws_ok($$ select report_vendor('10000000-0000-4000-8000-000000000001', 'other') $$,
  'P0001', 'too_many_reports', 'ABUSE-02: a fourth open report on the same vendor is refused');
select throws_ok(
  $$ select report_vendor('10000000-0000-4000-8000-000000000002', 'rude', null, '20000000-0000-4000-8000-000000000002/report-1.jpg') $$,
  'P0001', 'invalid_photo', 'ABUSE-02: the photo must be in the reporter''s own folder');
select throws_ok(
  $$ select report_vendor('10000000-0000-4000-8000-000000000002', 'rude', null, '20000000-0000-4000-8000-000000000001/../x/y.jpg') $$,
  'P0001', 'invalid_photo', 'ABUSE-02: no path traversal in the photo path');
select lives_ok(
  $$ select report_vendor('10000000-0000-4000-8000-000000000002', 'rude', null, '20000000-0000-4000-8000-000000000001/report-1.jpg') $$,
  'ABUSE-02: own photo is accepted');
select tests.logout();
insert into reports (reporter_id, vendor_id, reason, status)
  select '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003', 'other', 'dismissed' from generate_series(1, 6);
select tests.login('20000000-0000-4000-8000-000000000001');
select throws_ok($$ select report_vendor('10000000-0000-4000-8000-000000000003', 'rude') $$,
  'P0001', 'too_many_reports', 'ABUSE-02: at most 10 reports a day per reporter');
select tests.logout();

-- ---------------------------------------------------------------- ABUSE-03 storage cap
select tests.login('10000000-0000-4000-8000-000000000001'); -- Ramesh (vendor)
select lives_ok($$
  insert into storage.objects (bucket_id, name)
  select 'stock-photos', '10000000-0000-4000-8000-000000000001/cap-' || g || '.jpg' from generate_series(1, 30) g
$$, 'ABUSE-03: 30 uploads in a day are allowed');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('stock-photos', '10000000-0000-4000-8000-000000000001/cap-31.jpg') $$,
  '42501', null, 'ABUSE-03: the 31st upload in 24 hours is refused');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('vendor-photos', '10000000-0000-4000-8000-000000000001/profile-1.jpg') $$,
  'ABUSE-03: the cap is per bucket');
select tests.logout();
select tests.login('30000000-0000-4000-8000-000000000001'); -- owner admin
select lives_ok($$
  insert into storage.objects (bucket_id, name)
  select 'item-images', 'categories/admin-' || g || '.jpg' from generate_series(1, 35) g
$$, 'ABUSE-03: admins are not capped (catalogue images)');
select tests.logout();

-- ---------------------------------------------------------------- CONF-02 webhook replay store
select ok(webhook_first_seen('msg_abc'), 'CONF-02: first sighting of a webhook id is accepted');
select ok(not webhook_first_seen('msg_abc'), 'CONF-02: a replay of the same id is refused');
select ok(not has_function_privilege('authenticated', 'public.webhook_first_seen(text)', 'execute')
       and not has_function_privilege('anon', 'public.webhook_first_seen(text)', 'execute'),
  'CONF-02: only the service role may use the replay store');

-- ---------------------------------------------------------------- UPLOAD-01 sweep listing
select ok(not has_function_privilege('authenticated', 'public.storage_recent_uploads(timestamptz)', 'execute')
       and has_function_privilege('service_role', 'public.storage_recent_uploads(timestamptz)', 'execute'),
  'UPLOAD-01: only the service role can list uploads for the sweep');

select * from finish();
rollback;
