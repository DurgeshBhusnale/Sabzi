-- Membership (spec docs/superpowers/specs/2026-12-05-membership-payments-design.md §4–5).
-- Buyers need a membership to place an order; vendors need one to publish a menu.
-- Everything is OFF by default: with membership_required = {buyer:false, vendor:false} nothing changes.

-- ================================================================ settings (public: the app reads them)
insert into public.app_settings (key, value, is_public) values
  ('payments_enabled', 'false', true),
  ('membership_required', '{"buyer": false, "vendor": false}', true),
  ('grace_days', '{"buyer": 0, "vendor": 2}', true),
  ('trial_days', '{"buyer": 0, "vendor": 0}', true),
  ('free_until', 'null', true)
on conflict (key) do nothing;

-- ================================================================ types and tables
create type public.member_role as enum ('buyer', 'vendor');
-- 'autopay' is reserved for Razorpay Subscriptions later (spec §10).
create type public.membership_source as enum ('payment', 'admin_grant', 'autopay');

create table public.membership_plans (
  id uuid primary key default gen_random_uuid(),
  role public.member_role not null unique,
  name text not null check (char_length(name) between 1 and 40),
  price_paise int not null check (price_paise between 100 and 999900),
  duration_days int not null check (duration_days between 1 and 366),
  perks text[] not null default '{}' check (cardinality(perks) <= 8),
  active boolean not null default true,
  razorpay_plan_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger membership_plans_touch before update on public.membership_plans for each row execute function public.touch_updated_at();

-- Placeholder prices (owner sets the real ones in admin).
insert into public.membership_plans (role, name, price_paise, duration_days, perks) values
  ('vendor', 'Pheri Vendor Membership', 9900, 30,
    array['Publish your daily menu', 'Take orders from your societies', 'Reports and reviews']),
  ('buyer', 'Pheri Membership', 9900, 30,
    array['Order from your society''s vendors', 'Pickup at the gate or door delivery', 'Pay the vendor in person']);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  role public.member_role not null,
  plan_id uuid references public.membership_plans(id) on delete set null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  source public.membership_source not null,
  payment_id uuid,
  granted_by uuid references public.profiles(user_id) on delete set null,
  note text check (note is null or char_length(note) <= 200),
  cancelled_at timestamptz,
  cancel_reason text check (cancel_reason is null or char_length(cancel_reason) <= 200),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index memberships_user_idx on public.memberships(user_id, role, ends_at desc);

-- ================================================================ row level security
alter table public.membership_plans enable row level security;
alter table public.memberships enable row level security;
revoke all on public.membership_plans, public.memberships from anon, authenticated;
grant select on public.membership_plans, public.memberships to authenticated;

create policy membership_plans_read on public.membership_plans for select to authenticated using (active);
create policy memberships_read_own on public.memberships for select to authenticated using (user_id = (select auth.uid()));

-- ================================================================ helpers
create or replace function private.setting_role_int(p_key text, p_role public.member_role) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce((select (value->>(p_role::text))::int from public.app_settings where key = p_key), 0)
$$;

/** End of a free_until IST date as a UTC instant, or null. */
create or replace function private.free_until_end() returns timestamptz
language sql stable security definer set search_path = '' as $$
  select ((s.value #>> '{}')::date + 1)::timestamp at time zone 'Asia/Kolkata'
    from public.app_settings s where s.key = 'free_until' and jsonb_typeof(s.value) = 'string'
$$;

/** The latest membership row that isn't cancelled (by ends_at). */
create or replace function private.latest_membership_end(p_user uuid, p_role public.member_role) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select max(m.ends_at) from public.memberships m
   where m.user_id = p_user and m.role = p_role and m.cancelled_at is null
$$;

/**
 * Why the user counts as a member right now: 'paid' (a current payment or admin grant), 'free_until', 'trial', 'grace',
 * or null when they don't.
 */
create or replace function private.membership_active(p_user uuid, p_role public.member_role) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_last timestamptz;
  v_free timestamptz := private.free_until_end();
  v_trial int := private.setting_role_int('trial_days', p_role);
  v_grace int := private.setting_role_int('grace_days', p_role);
begin
  if exists (select 1 from public.memberships m where m.user_id = p_user and m.role = p_role and m.cancelled_at is null
               and m.starts_at <= now() and now() < m.ends_at) then
    return 'paid';
  end if;
  if v_free is not null and now() < v_free then return 'free_until'; end if;
  if v_trial > 0 and exists (select 1 from public.profiles p where p.user_id = p_user
                               and now() < p.created_at + make_interval(days => v_trial)) then
    return 'trial';
  end if;
  v_last := private.latest_membership_end(p_user, p_role);
  if v_grace > 0 and v_last is not null and v_last <= now() and now() < v_last + make_interval(days => v_grace) then
    return 'grace';
  end if;
  return null;
end $$;

create or replace function private.membership_required(p_role public.member_role) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select (value->>(p_role::text))::boolean from public.app_settings where key = 'membership_required'), false)
$$;

-- ================================================================ API
/** For the signed-in buyer or vendor: shape MembershipStatus in packages/shared/src/membership.ts. */
create or replace function public.membership_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_role public.member_role;
  v_source text;
  v_last timestamptz;
  v_ends timestamptz;
  v_grace int;
begin
  select case p.role when 'buyer' then 'buyer'::public.member_role when 'vendor' then 'vendor'::public.member_role end
    into v_role from public.profiles p where p.user_id = v_uid;
  if v_role is null then raise exception 'wrong_role'; end if;
  v_source := private.membership_active(v_uid, v_role);
  v_last := private.latest_membership_end(v_uid, v_role);
  v_grace := private.setting_role_int('grace_days', v_role);
  v_ends := case v_source
    when 'paid' then v_last
    when 'grace' then v_last
    when 'free_until' then private.free_until_end()
    when 'trial' then (select p.created_at + make_interval(days => private.setting_role_int('trial_days', v_role))
                         from public.profiles p where p.user_id = v_uid)
    else v_last end;
  return jsonb_build_object(
    'role', v_role,
    'required', private.membership_required(v_role),
    'active', v_source is not null,
    'source', coalesce(v_source, 'none'),
    'ends_at', v_ends,
    'grace_until', case when v_last is not null and v_grace > 0 then v_last + make_interval(days => v_grace) end,
    'payments_enabled', coalesce((select (value #>> '{}')::boolean from public.app_settings where key = 'payments_enabled'), false),
    'vendor_verified', case when v_role = 'vendor'
                         then coalesce((select v.status = 'verified' from public.vendors v where v.user_id = v_uid), false) end,
    'plan', (select jsonb_build_object('id', pl.id, 'role', pl.role, 'name', pl.name, 'price_paise', pl.price_paise,
                                       'duration_days', pl.duration_days, 'perks', to_jsonb(pl.perks), 'active', pl.active)
               from public.membership_plans pl where pl.role = v_role and pl.active));
end $$;

/** Raises membership_required when the gate for this role is on and the caller isn't a member. */
create or replace function public.require_membership(p_role public.member_role) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.membership_required(p_role) and private.membership_active(auth.uid(), p_role) is null then
    raise exception 'membership_required';
  end if;
end $$;

-- ================================================================ gates
-- As triggers so place_order and publish_menu stay untouched. Only the user's own action is gated:
-- seed, admin and service-role writes (auth.uid() null or someone else) pass.
create or replace function private.orders_membership_gate() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and auth.uid() = new.buyer_id then
    perform public.require_membership('buyer');
  end if;
  return new;
end $$;
create trigger orders_membership_gate before insert on public.orders
  for each row execute function private.orders_membership_gate();

-- Today's live menu (IST) stays editable after a membership ends; a new day's menu needs one.
-- publish_menu uses INSERT … ON CONFLICT, so the BEFORE INSERT trigger also sees edits: check the existing row.
create or replace function private.menus_membership_gate() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or auth.uid() <> new.vendor_id then return new; end if;
  -- Only publishing is gated (spec §4): a row without published_at (today's stock photo) passes.
  if new.published_at is null then return new; end if;
  if new.date = public.ist_today() and exists (
       select 1 from public.daily_menus d where d.vendor_id = new.vendor_id and d.date = new.date and d.published_at is not null) then
    return new;
  end if;
  perform public.require_membership('vendor');
  return new;
end $$;
create trigger menus_membership_gate before insert or update of published_at on public.daily_menus
  for each row execute function private.menus_membership_gate();

revoke execute on function public.membership_status(), public.require_membership(public.member_role) from public, anon;
grant execute on function public.membership_status(), public.require_membership(public.member_role) to authenticated;
revoke execute on function private.membership_active(uuid, public.member_role), private.membership_required(public.member_role),
  private.setting_role_int(text, public.member_role), private.free_until_end(), private.latest_membership_end(uuid, public.member_role)
  from public, anon, authenticated;
