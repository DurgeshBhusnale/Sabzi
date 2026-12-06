-- Membership payments through Razorpay (spec §4, §5, §6). The rules live here; the edge functions only talk to Razorpay.
-- Activation runs only as the service role, after the server has checked Razorpay's signature or API (never the app's word).

create type public.payment_status as enum ('created', 'paid', 'failed', 'refunded', 'mismatch', 'expired');

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(user_id) on delete set null,
  role public.member_role not null,
  plan_id uuid references public.membership_plans(id) on delete set null,
  amount_paise int not null check (amount_paise > 0),
  duration_days int not null check (duration_days between 1 and 366),
  currency text not null default 'INR' check (currency = 'INR'),
  razorpay_order_id text unique,
  razorpay_payment_id text unique,
  status public.payment_status not null default 'created',
  failure_reason text check (failure_reason is null or char_length(failure_reason) <= 300),
  refunded_paise int not null default 0 check (refunded_paise >= 0),
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index payments_user_idx on public.payments(user_id, created_at desc);
create index payments_status_idx on public.payments(status, created_at desc);

alter table public.memberships
  add constraint memberships_payment_fk foreign key (payment_id) references public.payments(id) on delete set null;

/** Razorpay webhook deliveries, keyed by x-razorpay-event-id, so a repeat is ignored. */
create table public.payment_events (
  event_id text primary key,
  type text not null,
  received_at timestamptz not null default now(),
  payload jsonb not null default '{}'::jsonb
);

alter table public.payments enable row level security;
alter table public.payment_events enable row level security;
revoke all on public.payments, public.payment_events from anon, authenticated;
grant select on public.payments to authenticated;
create policy payments_read_own on public.payments for select to authenticated using (user_id = (select auth.uid()));

-- ================================================================ user: start a checkout
create or replace function public.begin_membership_payment() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_role public.member_role;
  v_plan public.membership_plans;
  v_last timestamptz;
  v_id uuid;
begin
  select case p.role when 'buyer' then 'buyer'::public.member_role when 'vendor' then 'vendor'::public.member_role end
    into v_role from public.profiles p where p.user_id = v_uid and p.deleted_at is null;
  if v_role is null then raise exception 'wrong_role'; end if;
  if not coalesce((select (value #>> '{}')::boolean from public.app_settings where key = 'payments_enabled'), false) then
    raise exception 'payments_disabled';
  end if;
  select * into v_plan from public.membership_plans where role = v_role and active;
  if v_plan.id is null then raise exception 'plan_unavailable'; end if;
  if v_role = 'vendor' and not exists (select 1 from public.vendors v where v.user_id = v_uid and v.status = 'verified') then
    raise exception 'vendor_not_verified';
  end if;
  -- Stacking cap: ends_at may be at most 3 periods ahead, so refuse once it is already more than 2 ahead.
  v_last := private.latest_membership_end(v_uid, v_role);
  if v_last is not null and v_last > now() + make_interval(days => 2 * v_plan.duration_days) then
    raise exception 'membership_cap';
  end if;
  perform pg_advisory_xact_lock(hashtext('begin_membership_payment:' || v_uid::text));
  if (select count(*) from public.payments where user_id = v_uid and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'rate_limited';
  end if;
  insert into public.payments (user_id, role, plan_id, amount_paise, duration_days)
  values (v_uid, v_role, v_plan.id, v_plan.price_paise, v_plan.duration_days)
  returning id into v_id;
  return jsonb_build_object('payment_id', v_id, 'amount_paise', v_plan.price_paise, 'currency', 'INR', 'role', v_role);
end $$;

-- ================================================================ service role: Razorpay results
create or replace function public.attach_razorpay_order(p_payment_id uuid, p_order_id text) returns void
language sql security definer set search_path = '' as $$
  update public.payments set razorpay_order_id = p_order_id where id = p_payment_id and razorpay_order_id is null
$$;

/**
 * Turns a captured Razorpay payment into membership days. Idempotent on the order: the confirm call and the webhook
 * can both arrive. The amount must equal what we stored when the checkout started (not the plan's current price).
 */
/** Per-user, per-role key for pg_advisory_xact_lock around "start after the latest membership". */
create or replace function private.membership_lock_key(p_user uuid, p_role public.member_role) returns bigint
language sql immutable set search_path = '' as $$
  select hashtextextended('membership:' || p_user::text || ':' || p_role::text, 0)
$$;
revoke execute on function private.membership_lock_key(uuid, public.member_role) from public, anon, authenticated;

create or replace function public.activate_payment(p_order_id text, p_payment_id text, p_amount_paise int) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v public.payments;
  v_start timestamptz;
begin
  select * into v from public.payments where razorpay_order_id = p_order_id for update;
  if v.id is null then return 'unknown_order'; end if;
  if v.status in ('paid', 'refunded') then return 'already'; end if;
  if v.status = 'mismatch' then return 'mismatch'; end if;
  if p_amount_paise is distinct from v.amount_paise then
    update public.payments set status = 'mismatch', razorpay_payment_id = p_payment_id,
      failure_reason = format('amount %s, expected %s', p_amount_paise, v.amount_paise)
     where id = v.id;
    return 'mismatch';
  end if;
  update public.payments set status = 'paid', razorpay_payment_id = p_payment_id, paid_at = now(), failure_reason = null
   where id = v.id;
  if v.user_id is null then return 'activated'; end if; -- account deleted meanwhile: keep the record only
  -- Serialise with other activations and grants for this user, so two never start at the same end date.
  perform pg_advisory_xact_lock(private.membership_lock_key(v.user_id, v.role));
  v_start := greatest(now(), coalesce(private.latest_membership_end(v.user_id, v.role), now()));
  insert into public.memberships (user_id, role, plan_id, starts_at, ends_at, source, payment_id)
  values (v.user_id, v.role, v.plan_id, v_start, v_start + make_interval(days => v.duration_days), 'payment', v.id);
  return 'activated';
end $$;

create or replace function public.mark_payment_failed(p_order_id text, p_reason text) returns void
language sql security definer set search_path = '' as $$
  update public.payments set status = 'failed', failure_reason = left(p_reason, 300)
   where razorpay_order_id = p_order_id and status in ('created', 'failed', 'expired')
$$;

create or replace function public.mark_payment_refunded(p_payment_id text, p_refunded_paise int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.payments;
begin
  update public.payments set refunded_paise = refunded_paise + greatest(p_refunded_paise, 0)
   where razorpay_payment_id = p_payment_id and status in ('paid', 'refunded')
  returning * into v;
  if v.id is null then return; end if;
  if v.refunded_paise >= v.amount_paise and v.status = 'paid' then
    update public.payments set status = 'refunded' where id = v.id;
    update public.memberships set cancelled_at = now(), cancel_reason = 'refunded'
     where payment_id = v.id and cancelled_at is null;
  end if;
end $$;

create or replace function public.record_payment_event(p_event_id text, p_type text, p_payload jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.payment_events (event_id, type, payload) values (p_event_id, p_type, coalesce(p_payload, '{}'::jsonb));
  return true;
exception when unique_violation then
  return false;
end $$;

/** The webhook calls this when processing an event failed, so Razorpay's retry of the same event is processed. */
create or replace function public.forget_payment_event(p_event_id text) returns void
language sql security definer set search_path = '' as $$
  delete from public.payment_events where event_id = p_event_id
$$;

-- ================================================================ user: history and receipts
create or replace function public.my_payments() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'role', p.role, 'amount_paise', p.amount_paise, 'currency', p.currency, 'status', p.status,
      'refunded_paise', p.refunded_paise, 'paid_at', p.paid_at, 'razorpay_payment_id', p.razorpay_payment_id,
      'plan_name', pl.name, 'starts_at', m.starts_at, 'ends_at', m.ends_at)
    order by p.paid_at desc), '[]'::jsonb)
  from public.payments p
  left join public.membership_plans pl on pl.id = p.plan_id
  left join public.memberships m on m.payment_id = p.id
  where p.user_id = auth.uid() and p.status in ('paid', 'refunded')
$$;

-- ================================================================ housekeeping
create or replace function private.expire_payments() returns void
language sql security definer set search_path = '' as $$
  update public.payments set status = 'expired' where status = 'created' and created_at < now() - interval '24 hours'
$$;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('membership-payments-expire', '17 * * * *', 'select private.expire_payments()');
  end if;
end $$;

revoke execute on function public.begin_membership_payment(), public.my_payments() from public, anon;
grant execute on function public.begin_membership_payment(), public.my_payments() to authenticated;
revoke execute on function public.attach_razorpay_order(uuid, text), public.activate_payment(text, text, int),
  public.mark_payment_failed(text, text), public.mark_payment_refunded(text, int),
  public.record_payment_event(text, text, jsonb), public.forget_payment_event(text), private.expire_payments()
  from public, anon, authenticated;
grant execute on function public.attach_razorpay_order(uuid, text), public.activate_payment(text, text, int),
  public.mark_payment_failed(text, text), public.mark_payment_refunded(text, int),
  public.record_payment_event(text, text, jsonb), public.forget_payment_event(text) to service_role;
