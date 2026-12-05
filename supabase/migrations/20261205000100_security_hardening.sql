-- Security fixes from docs/audit/SECURITY_FIX_LIST.md (2026-12-05):
--   ABUSE-01  record_qr_scan: anon callers could insert unlimited rows
--   ABUSE-02  reports: direct table inserts, no per-user limit, photo path not pinned to the reporter
--   ABUSE-03  storage: no cap on how many files a user uploads
--   CONF-02   send-sms-hook replay store (webhook_first_seen)
--   UPLOAD-01 storage-sweep: list recent uploads for the magic-byte check, run every 10 minutes

-- ================================================================ ABUSE-01: QR scans
-- One counted scan per caller (IP) + vendor + source per 30 minutes, and at most 5000 per vendor per day.
create table if not exists private.qr_scan_throttle (
  key text primary key,
  last_at timestamptz not null
);
create index if not exists qr_scan_throttle_last_idx on private.qr_scan_throttle(last_at);
revoke all on private.qr_scan_throttle from public, anon, authenticated;

-- Caller's IP as PostgREST passes it (first hop of x-forwarded-for); 'unknown' for direct SQL.
create or replace function private.request_ip() returns text
language sql stable set search_path = '' as $$
  select coalesce(nullif(trim(split_part(
    coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json->>'x-forwarded-for', ',', 1)), ''), 'unknown')
$$;

create or replace function public.record_qr_scan(p_code text, p_source text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_vendor uuid;
  v_key text;
begin
  if p_source not in ('web', 'app') then return; end if;
  if p_code is null or char_length(p_code) > 16 then return; end if;
  select user_id into v_vendor from public.vendors where code = upper(trim(p_code)) and status = 'verified';
  if v_vendor is null then return; end if;

  v_key := md5(private.request_ip() || '|' || coalesce(auth.uid()::text, '') || '|' || v_vendor::text || '|' || p_source);
  if exists (select 1 from private.qr_scan_throttle where key = v_key and last_at > now() - interval '30 minutes') then
    return;
  end if;
  if (select count(*) from public.qr_scans where vendor_id = v_vendor and created_at > now() - interval '1 day') >= 5000 then
    return;
  end if;
  insert into private.qr_scan_throttle (key, last_at) values (v_key, now())
    on conflict (key) do update set last_at = excluded.last_at;
  delete from private.qr_scan_throttle where last_at < now() - interval '1 day';
  insert into public.qr_scans (vendor_id, source) values (v_vendor, p_source);
end $$;
revoke execute on function public.record_qr_scan(text, text) from public;
grant execute on function public.record_qr_scan(text, text) to anon, authenticated;
revoke execute on function private.request_ip() from public, anon, authenticated;

-- ================================================================ ABUSE-02: reports
-- Reports are filed only through report_vendor / report_order_not_received (both security definer).
drop policy if exists reports_insert on public.reports;
revoke insert on public.reports from anon, authenticated;

-- Limits: 3 open reports per reporter per vendor, 10 reports per reporter per day.
create or replace function private.guard_report_limits() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.reports
       where reporter_id = new.reporter_id and vendor_id = new.vendor_id and status = 'open') >= 3
     or (select count(*) from public.reports
       where reporter_id = new.reporter_id and created_at > now() - interval '1 day') >= 10 then
    raise exception 'too_many_reports';
  end if;
  return new;
end $$;
drop trigger if exists reports_limits on public.reports;
create trigger reports_limits before insert on public.reports for each row execute function private.guard_report_limits();
revoke execute on function private.guard_report_limits() from public, anon, authenticated;

-- The photo must be in the reporter's own folder of report-photos.
create or replace function public.report_vendor(p_vendor_id uuid, p_reason public.report_reason,
  p_text text default null, p_photo_path text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_role('buyer');
  v_id uuid;
begin
  if not exists (select 1 from public.vendors where user_id = p_vendor_id) then raise exception 'vendor_not_found'; end if;
  if p_photo_path is not null and (p_photo_path not like v_uid::text || '/%' or p_photo_path like '%..%') then
    raise exception 'invalid_photo';
  end if;
  insert into public.reports (reporter_id, vendor_id, reason, text, photo_path)
  values (v_uid, p_vendor_id, p_reason, nullif(trim(p_text), ''), p_photo_path) returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.report_vendor(uuid, public.report_reason, text, text) from public, anon;
grant execute on function public.report_vendor(uuid, public.report_reason, text, text) to authenticated;

-- ================================================================ ABUSE-03: storage upload cap
-- Per user and bucket: 30 new files per 24 hours, 1000 in total. Admins are exempt (catalogue images).
-- Restrictive, so it applies on top of every permissive insert policy on storage.objects.
create or replace function public.storage_upload_allowed(p_bucket text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin() or (
    select count(*) filter (where o.created_at > now() - interval '24 hours') < 30 and count(*) < 1000
      from storage.objects o
     where o.bucket_id = p_bucket and o.name like auth.uid()::text || '/%'
  )
$$;
revoke execute on function public.storage_upload_allowed(text) from public, anon;
grant execute on function public.storage_upload_allowed(text) to authenticated;

drop policy if exists "uploads: per-user cap" on storage.objects;
create policy "uploads: per-user cap" on storage.objects as restrictive for insert to authenticated
  with check (public.storage_upload_allowed(bucket_id));

-- ================================================================ CONF-02: webhook replay store
create table if not exists private.webhook_seen (
  id text primary key,
  seen_at timestamptz not null default now()
);
revoke all on private.webhook_seen from public, anon, authenticated;

-- True the first time an id is seen (ids older than 10 minutes are forgotten; the signature window is 5).
create or replace function public.webhook_first_seen(p_id text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_n int;
begin
  if p_id is null or p_id = '' or char_length(p_id) > 200 then return false; end if;
  delete from private.webhook_seen where seen_at < now() - interval '10 minutes';
  insert into private.webhook_seen (id) values (p_id) on conflict (id) do nothing;
  get diagnostics v_n = row_count;
  return v_n > 0;
end $$;
revoke execute on function public.webhook_first_seen(text) from public, anon, authenticated;
grant execute on function public.webhook_first_seen(text) to service_role;

-- ================================================================ UPLOAD-01: storage sweep
-- The storage-sweep edge function reads the first bytes of each recent upload and deletes files whose
-- content isn't an allowed image/PDF (Storage trusts the uploader's Content-Type).
create or replace function public.storage_recent_uploads(p_since timestamptz) returns table (bucket_id text, name text)
language sql stable security definer set search_path = '' as $$
  select o.bucket_id, o.name from storage.objects o
   where o.created_at > greatest(p_since, now() - interval '1 day')
     and o.bucket_id in ('vendor-photos', 'stock-photos', 'item-images', 'pmc-docs', 'report-photos')
   order by o.created_at
   limit 1000
$$;
revoke execute on function public.storage_recent_uploads(timestamptz) from public, anon, authenticated;
grant execute on function public.storage_recent_uploads(timestamptz) to service_role;

-- Calls storage-sweep next to the notify function (same project, same shared secret).
create or replace function private.enqueue_storage_sweep() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_notify text := (select value from private.settings where key = 'notify_url');
  v_secret text := (select value from private.settings where key = 'notify_secret');
begin
  if v_notify is null or v_notify !~ '/notify$' then return; end if;
  perform net.http_post(
    url := regexp_replace(v_notify, '/notify$', '/storage-sweep'),
    body := jsonb_build_object('since_minutes', 30),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', coalesce(v_secret, '')),
    timeout_milliseconds := 60000
  );
exception when others then
  raise warning 'enqueue_storage_sweep failed: %', sqlerrm;
end $$;
revoke execute on function private.enqueue_storage_sweep() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('storage-sweep', '*/10 * * * *', 'select private.enqueue_storage_sweep()');
  end if;
end $$;
