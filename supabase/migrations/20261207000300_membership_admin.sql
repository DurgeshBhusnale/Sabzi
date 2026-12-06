-- Membership admin (spec §9). Owner only (2-step session), like Settings.

-- Admins also see plans that are off sale (Settings → Membership).
create policy membership_plans_admin_read on public.membership_plans for select to authenticated using (public.is_admin());

create or replace function public.admin_set_membership_settings(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_ok boolean;
begin
  perform public.require_admin(true);
  -- Same limits as membershipSettingsSchema in packages/shared/src/membership.ts.
  begin
    v_ok := jsonb_typeof(p->'payments_enabled') = 'boolean'
      and jsonb_typeof(p->'membership_required'->'buyer') = 'boolean'
      and jsonb_typeof(p->'membership_required'->'vendor') = 'boolean'
      and (p->'grace_days'->>'buyer')::int between 0 and 30 and (p->'grace_days'->>'vendor')::int between 0 and 30
      and (p->'trial_days'->>'buyer')::int between 0 and 365 and (p->'trial_days'->>'vendor')::int between 0 and 365
      and (p->'grace_days'->>'buyer')::numeric = (p->'grace_days'->>'buyer')::int
      and (p->'grace_days'->>'vendor')::numeric = (p->'grace_days'->>'vendor')::int
      and (p->'trial_days'->>'buyer')::numeric = (p->'trial_days'->>'buyer')::int
      and (p->'trial_days'->>'vendor')::numeric = (p->'trial_days'->>'vendor')::int
      and (jsonb_typeof(p->'free_until') = 'null'
           or (jsonb_typeof(p->'free_until') = 'string' and (p->>'free_until') ~ '^\d{4}-\d{2}-\d{2}$'
               and (p->>'free_until')::date is not null));
  exception when others then
    v_ok := false;
  end;
  if not coalesce(v_ok, false) then raise exception 'invalid_settings'; end if;
  insert into public.app_settings (key, value, is_public) values
    ('payments_enabled', p->'payments_enabled', true),
    ('membership_required', jsonb_build_object('buyer', p->'membership_required'->'buyer', 'vendor', p->'membership_required'->'vendor'), true),
    ('grace_days', jsonb_build_object('buyer', (p->'grace_days'->>'buyer')::int, 'vendor', (p->'grace_days'->>'vendor')::int), true),
    ('trial_days', jsonb_build_object('buyer', (p->'trial_days'->>'buyer')::int, 'vendor', (p->'trial_days'->>'vendor')::int), true),
    ('free_until', p->'free_until', true)
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;

create or replace function public.admin_set_plan(p_role public.member_role, p_name text, p_price_paise int, p_duration_days int,
  p_perks text[], p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_perks text[] := coalesce((select array_agg(trim(x)) from unnest(p_perks) x where trim(x) <> ''), '{}');
begin
  perform public.require_admin(true);
  if char_length(trim(coalesce(p_name, ''))) not between 1 and 40 or p_price_paise is null or p_price_paise not between 100 and 999900
     or p_duration_days is null or p_duration_days not between 1 and 366 or cardinality(v_perks) > 8
     or exists (select 1 from unnest(v_perks) x where char_length(x) > 80) then
    raise exception 'invalid_plan';
  end if;
  update public.membership_plans
     set name = trim(p_name), price_paise = p_price_paise, duration_days = p_duration_days, perks = v_perks,
         active = coalesce(p_active, true)
   where role = p_role;
end $$;

/** active | grace | trial | free | expired | never — the admin view of one user's membership. */
create or replace function private.member_status(p_user uuid, p_role public.member_role) returns text
language sql stable security definer set search_path = '' as $$
  select case private.membership_active(p_user, p_role)
    when 'paid' then 'active' when 'grace' then 'grace' when 'trial' then 'trial' when 'free_until' then 'free'
    else case when exists (select 1 from public.memberships m where m.user_id = p_user and m.role = p_role)
              then 'expired' else 'never' end end
$$;

create or replace function public.admin_members(p_role public.member_role default null, p_status text default null,
  p_search text default null, p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin(true);
  return coalesce((
    select jsonb_agg(row_to_json(x)::jsonb order by x.name)
      from (
        select u.user_id, u.name, u.role, u.status, private.latest_membership_end(u.user_id, u.role) as ends_at,
               private.membership_active(u.user_id, u.role) as source
          from (
            select p.user_id, coalesce(v.display_name, p.name, '—') as name, p.role::text::public.member_role as role,
                   private.member_status(p.user_id, p.role::text::public.member_role) as status
              from public.profiles p
              left join public.vendors v on v.user_id = p.user_id
             where p.role in ('buyer', 'vendor') and p.deleted_at is null
               and (p_role is null or p.role::text = p_role::text)
               and (p_search is null or coalesce(v.display_name, p.name, '') ilike '%' || p_search || '%')
          ) u
         where p_status is null or u.status = p_status
         order by u.name
         limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0)
      ) x), '[]'::jsonb);
end $$;

create or replace function public.admin_user_membership(p_user_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_role public.member_role;
begin
  perform public.require_admin(true);
  select p.role::text::public.member_role into v_role from public.profiles p where p.user_id = p_user_id and p.role in ('buyer', 'vendor');
  if v_role is null then raise exception 'not_found'; end if;
  return jsonb_build_object(
    'status', private.member_status(p_user_id, v_role),
    'ends_at', private.latest_membership_end(p_user_id, v_role),
    'memberships', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'starts_at', m.starts_at, 'ends_at', m.ends_at,
        'source', m.source, 'note', m.note, 'cancelled_at', m.cancelled_at, 'cancel_reason', m.cancel_reason) order by m.starts_at desc)
      from public.memberships m where m.user_id = p_user_id), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'amount_paise', p.amount_paise, 'status', p.status,
        'razorpay_payment_id', p.razorpay_payment_id, 'failure_reason', p.failure_reason, 'refunded_paise', p.refunded_paise,
        'created_at', p.created_at, 'paid_at', p.paid_at) order by p.created_at desc)
      from public.payments p where p.user_id = p_user_id), '[]'::jsonb));
end $$;

create or replace function public.admin_grant_membership(p_user_id uuid, p_days int, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := public.require_admin(true);
  v_role public.member_role;
  v_start timestamptz;
  v_id uuid;
begin
  if char_length(trim(coalesce(p_note, ''))) = 0 then raise exception 'note_required'; end if;
  if p_days is null or p_days not between 1 and 366 then raise exception 'invalid_days'; end if;
  select p.role::text::public.member_role into v_role from public.profiles p
   where p.user_id = p_user_id and p.role in ('buyer', 'vendor') and p.deleted_at is null;
  if v_role is null then raise exception 'not_found'; end if;
  perform pg_advisory_xact_lock(private.membership_lock_key(p_user_id, v_role));
  v_start := greatest(now(), coalesce(private.latest_membership_end(p_user_id, v_role), now()));
  insert into public.memberships (user_id, role, plan_id, starts_at, ends_at, source, granted_by, note)
  values (p_user_id, v_role, (select id from public.membership_plans where role = v_role), v_start,
          v_start + make_interval(days => p_days), 'admin_grant', v_admin, left(trim(p_note), 200))
  returning id into v_id;
  -- Free days are worth money: keep an audit trail (security checklist 2.6).
  perform private.log_action(p_user_id, 'membership_granted',
    jsonb_build_object('membership_id', v_id, 'days', p_days, 'note', left(trim(p_note), 200)));
  return v_id;
end $$;

create or replace function public.admin_cancel_membership(p_membership_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
begin
  perform public.require_admin(true);
  if char_length(trim(coalesce(p_reason, ''))) = 0 then raise exception 'reason_required'; end if;
  update public.memberships set cancelled_at = now(), cancel_reason = left(trim(p_reason), 200)
   where id = p_membership_id and cancelled_at is null
   returning user_id into v_user;
  if not found then raise exception 'not_found'; end if;
  perform private.log_action(v_user, 'membership_cancelled',
    jsonb_build_object('membership_id', p_membership_id, 'reason', left(trim(p_reason), 200)));
end $$;

create or replace function public.admin_payments(p_status public.payment_status default null, p_limit int default 50,
  p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin(true);
  return coalesce((
    select jsonb_agg(row_to_json(x)::jsonb order by x.created_at desc)
      from (
        select p.id, p.user_id, coalesce(v.display_name, pr.name, '—') as name, p.role, p.amount_paise, p.refunded_paise,
               p.status, p.razorpay_order_id, p.razorpay_payment_id, p.failure_reason, p.created_at, p.paid_at
          from public.payments p
          left join public.profiles pr on pr.user_id = p.user_id
          left join public.vendors v on v.user_id = p.user_id
         where p_status is null or p.status = p_status
         order by p.created_at desc
         limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0)
      ) x), '[]'::jsonb);
end $$;

create or replace function public.admin_membership_summary() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_month_start timestamptz := date_trunc('month', public.ist_now())::timestamp at time zone 'Asia/Kolkata';
begin
  perform public.require_admin(true);
  return jsonb_build_object(
    'active_buyers', (select count(*) from public.profiles p where p.role = 'buyer' and p.deleted_at is null
                        and private.membership_active(p.user_id, 'buyer') = 'paid'),
    'active_vendors', (select count(*) from public.profiles p where p.role = 'vendor' and p.deleted_at is null
                         and private.membership_active(p.user_id, 'vendor') = 'paid'),
    'revenue_month_paise', coalesce((select sum(p.amount_paise - p.refunded_paise) from public.payments p
                                      where p.status in ('paid', 'refunded') and p.paid_at >= v_month_start), 0));
end $$;

revoke execute on function public.admin_set_membership_settings(jsonb),
  public.admin_set_plan(public.member_role, text, int, int, text[], boolean),
  public.admin_members(public.member_role, text, text, int, int), public.admin_user_membership(uuid),
  public.admin_grant_membership(uuid, int, text), public.admin_cancel_membership(uuid, text),
  public.admin_payments(public.payment_status, int, int), public.admin_membership_summary() from public, anon;
grant execute on function public.admin_set_membership_settings(jsonb),
  public.admin_set_plan(public.member_role, text, int, int, text[], boolean),
  public.admin_members(public.member_role, text, text, int, int), public.admin_user_membership(uuid),
  public.admin_grant_membership(uuid, int, text), public.admin_cancel_membership(uuid, text),
  public.admin_payments(public.payment_status, int, int), public.admin_membership_summary() to authenticated;
revoke execute on function private.member_status(uuid, public.member_role) from public, anon, authenticated;
