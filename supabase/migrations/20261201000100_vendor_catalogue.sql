-- Vendor catalogue and admin vendor / buyer pages
-- (docs/superpowers/specs/2026-11-29-vendor-catalogue-admin-360-design.md).
--
-- Two kinds of item:
--   * daily items (master, is_custom = false): Pheri's vegetables and fruits, priced every day on the menu;
--     vendor_items.price is an optional default price that fills the menu editor;
--   * own products (is_custom = true, created_by = the vendor): only that vendor sells them, at the standing
--     price in vendor_items.price, while approved, not paused and not hidden. No daily menu needed.
-- Also: review status with a reason, admin hides, "not taking orders today", admin notes and action history.

-- ================================================================ items: review status
create type public.item_review_status as enum ('pending', 'approved', 'rejected');

alter table public.items
  add column review_status public.item_review_status,
  add column review_reason text check (review_reason is null or char_length(review_reason) <= 200),
  add column reviewed_at timestamptz,
  add column reviewed_by uuid references public.profiles(user_id) on delete set null,
  add column archived_at timestamptz,
  add column updated_at timestamptz not null default now();
update public.items set review_status = case when approved then 'approved'::public.item_review_status else 'pending' end;
alter table public.items alter column review_status set not null, alter column review_status set default 'approved';

-- `approved` stays (many reads use it) and always equals review_status = 'approved'.
-- A vendor's own insert is always pending, whatever the client sent.
create or replace function private.items_review_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.is_custom and not public.is_admin() then
      new.review_status := 'pending';
      new.review_reason := null;
      new.reviewed_at := null;
      new.reviewed_by := null;
    elsif not new.approved and new.review_status = 'approved' then
      new.review_status := 'pending';
    end if;
  elsif new.review_status is distinct from old.review_status then
    null;
  elsif new.approved is distinct from old.approved then
    new.review_status := case when new.approved then 'approved'::public.item_review_status else 'pending' end;
  end if;
  new.approved := new.review_status = 'approved';
  new.updated_at := now();
  return new;
end $$;
create trigger items_review_sync before insert or update on public.items
for each row execute function private.items_review_sync();

-- Names: unique on Pheri's list; an own product only has to be unique among that vendor's products.
drop index public.items_name_master_uniq;
create unique index items_name_master_uniq on public.items(lower(name)) where not is_custom;
create unique index items_name_own_uniq on public.items(created_by, lower(name)) where is_custom and archived_at is null;

-- ================================================================ vendor_items: prices and pause
alter table public.vendor_items
  add column price numeric(7,2) check (price is null or price between 1 and 999),
  add column paused boolean not null default false,
  add column updated_at timestamptz not null default now();
create trigger vendor_items_touch before update on public.vendor_items for each row execute function public.touch_updated_at();

-- A vendor may list Pheri's items and his own products only (never another vendor's own product).
drop policy vendor_items_insert on public.vendor_items;
create policy vendor_items_insert on public.vendor_items for insert to authenticated
  with check (vendor_id = auth.uid() and public.auth_role() = 'vendor'
    and exists (select 1 from public.items i where i.id = item_id and i.archived_at is null
                 and ((not i.is_custom and i.approved) or i.created_by = auth.uid())));

-- ================================================================ admin hides one item from a vendor's shop
create table public.vendor_item_hides (
  vendor_id uuid not null references public.vendors(user_id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  reason text not null check (char_length(trim(reason)) between 1 and 200),
  hidden_by uuid references public.profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (vendor_id, item_id)
);
alter table public.vendor_item_hides enable row level security;
create policy vendor_item_hides_select on public.vendor_item_hides for select to authenticated
  using (vendor_id = auth.uid() or public.is_admin());
revoke all on public.vendor_item_hides from anon;
revoke insert, update, delete on public.vendor_item_hides from authenticated;
grant select on public.vendor_item_hides to authenticated;

-- ================================================================ "Not taking orders today"
alter table public.vendors add column orders_paused_on date;

create or replace function public.vendor_orders_paused(p_vendor uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select v.orders_paused_on = public.ist_today() from public.vendors v where v.user_id = p_vendor), false)
$$;

-- Every new order goes through this, whichever RPC inserts it.
create or replace function private.orders_paused_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.vendor_orders_paused(new.vendor_id) then raise exception 'orders_paused'; end if;
  return new;
end $$;
create trigger orders_paused_guard before insert on public.orders for each row execute function private.orders_paused_guard();

create or replace function public.set_orders_paused(p_paused boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.vendor_active_id();
begin
  update public.vendors set orders_paused_on = case when p_paused then public.ist_today() end where user_id = v_uid;
  return jsonb_build_object('orders_paused', coalesce(p_paused, false), 'orders_paused_on', case when p_paused then public.ist_today() end);
end $$;

-- ================================================================ admin notes and action history
create table public.admin_notes (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.profiles(user_id) on delete cascade,
  author_id uuid references public.profiles(user_id) on delete set null,
  text text not null check (char_length(trim(text)) between 1 and 1000),
  created_at timestamptz not null default clock_timestamp()
);
create index admin_notes_subject_idx on public.admin_notes(subject_id, created_at desc);

create table public.admin_actions (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.profiles(user_id) on delete cascade,
  actor_id uuid references public.profiles(user_id) on delete set null,
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default clock_timestamp()
);
create index admin_actions_subject_idx on public.admin_actions(subject_id, created_at desc);

alter table public.admin_notes enable row level security;
alter table public.admin_actions enable row level security;
create policy admin_notes_select on public.admin_notes for select to authenticated using (public.is_admin());
create policy admin_actions_select on public.admin_actions for select to authenticated using (public.is_admin());
revoke all on public.admin_notes, public.admin_actions from anon;
revoke insert, update, delete on public.admin_notes, public.admin_actions from authenticated;
grant select on public.admin_notes, public.admin_actions to authenticated;

create or replace function private.log_action(p_subject uuid, p_action text, p_detail jsonb default '{}'::jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_subject is null then return; end if;
  insert into public.admin_actions (subject_id, actor_id, action, detail)
  values (p_subject, auth.uid(), p_action, coalesce(p_detail, '{}'::jsonb));
end $$;

-- Vendor status changes (verify, ask for info, reject, suspend, automatic re-verification).
create or replace function private.on_vendor_status_log() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.log_action(new.user_id, 'vendor_status',
    jsonb_build_object('from', old.status, 'to', new.status, 'reason', new.status_reason));
  return null;
end $$;
create trigger vendors_status_log after update of status on public.vendors
for each row when (old.status is distinct from new.status) execute function private.on_vendor_status_log();

-- Reports closed by an admin (keep, warn, suspend): on the vendor and on the buyer who reported.
create or replace function private.on_report_resolved_log() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  d jsonb := jsonb_build_object('report_id', new.id, 'reason', new.reason, 'status', new.status, 'note', new.resolution_note);
begin
  perform private.log_action(new.vendor_id, 'report_resolved', d);
  perform private.log_action(new.reporter_id, 'report_resolved', d);
  return null;
end $$;
create trigger reports_resolved_log after update of status on public.reports
for each row when (old.status is distinct from new.status and new.status <> 'open') execute function private.on_report_resolved_log();

-- Reviews hidden or shown again: on the vendor and on the reviewer.
create or replace function private.on_review_status_log() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  d jsonb := jsonb_build_object('review_id', new.id, 'stars', new.stars, 'reason', new.hidden_reason);
  a text := case when new.status = 'hidden' then 'review_hidden' else 'review_shown' end;
begin
  perform private.log_action(new.vendor_id, a, d);
  perform private.log_action(new.buyer_id, a, d);
  return null;
end $$;
create trigger reviews_status_log after update of status on public.reviews
for each row when (old.status is distinct from new.status) execute function private.on_review_status_log();

create or replace function public.admin_add_note(p_subject uuid, p_text text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := public.require_admin();
  v_text text := trim(coalesce(p_text, ''));
  v_id uuid;
begin
  if v_text = '' then raise exception 'note_required'; end if;
  if char_length(v_text) > 1000 then raise exception 'note_too_long'; end if;
  if not exists (select 1 from public.profiles where user_id = p_subject) then raise exception 'not_found'; end if;
  insert into public.admin_notes (subject_id, author_id, text) values (p_subject, v_admin, v_text) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

-- Notes and history for one vendor or buyer, newest first, with the admin's name.
create or replace function public.admin_history(p_subject uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return jsonb_build_object(
    'notes', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'text', n.text, 'created_at', n.created_at,
                         'author_name', coalesce(p.name, 'Former admin')) order by n.created_at desc)
                       from public.admin_notes n left join public.profiles p on p.user_id = n.author_id
                      where n.subject_id = p_subject), '[]'::jsonb),
    'actions', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'action', a.action, 'detail', a.detail, 'created_at', a.created_at,
                           'actor_name', p.name, 'actor_is_admin', coalesce(p.role = 'admin', false)) order by a.created_at desc)
                         from (select * from public.admin_actions where subject_id = p_subject order by created_at desc limit 200) a
                         left join public.profiles p on p.user_id = a.actor_id), '[]'::jsonb));
end $$;

-- ================================================================ the vendor's items (vendor and admin)
create or replace function private.vendor_items_json(p_vendor uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'item_id', i.id, 'name', i.name, 'kind', case when i.is_custom then 'own' else 'daily' end,
      'category_id', i.category_id, 'category_name', c.name, 'unit', i.default_unit, 'description', i.description,
      'image_path', i.image_path, 'price', vi.price, 'paused', vi.paused,
      'review_status', i.review_status, 'review_reason', i.review_reason,
      'hidden_reason', h.reason, 'hidden_at', h.created_at,
      'today_price', tm.price, 'sort', vi.sort,
      'live', case when h.item_id is not null then false
                   when i.is_custom then i.review_status = 'approved' and not vi.paused and vi.price is not null
                   else tm.price is not null end)
    order by i.is_custom, c.sort nulls last, vi.sort, i.name), '[]'::jsonb)
  from public.vendor_items vi
  join public.items i on i.id = vi.item_id
  left join public.item_categories c on c.id = i.category_id
  left join public.vendor_item_hides h on h.vendor_id = vi.vendor_id and h.item_id = vi.item_id
  left join lateral (select mi.price from public.daily_menus dm join public.menu_items mi on mi.menu_id = dm.id
                      where dm.vendor_id = vi.vendor_id and dm.date = public.ist_today() and dm.published_at is not null
                        and mi.item_id = vi.item_id) tm on true
  where vi.vendor_id = p_vendor and i.archived_at is null
$$;

create or replace function public.my_items() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_role('vendor');
begin
  return private.vendor_items_json(v_uid);
end $$;

-- V-02: Pheri's list of daily items for this vendor. Keeps default prices and never touches own products.
create or replace function public.set_usual_items(p_item_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.vendor_active_id();
  v_ids uuid[];
begin
  select coalesce(array_agg(x.id order by x.ord), '{}') into v_ids
    from (select distinct on (u.id) u.id, u.ord from unnest(coalesce(p_item_ids, '{}')) with ordinality u(id, ord) order by u.id, u.ord) x
    join public.items i on i.id = x.id and not i.is_custom;
  if exists (select 1 from unnest(v_ids) u(id) join public.items i on i.id = u.id where not i.approved or i.archived_at is not null) then
    raise exception 'invalid_item';
  end if;
  delete from public.vendor_items vi using public.items i
   where vi.vendor_id = v_uid and i.id = vi.item_id and not i.is_custom and not (vi.item_id = any(v_ids));
  insert into public.vendor_items (vendor_id, item_id, sort)
  select v_uid, u.id, u.ord from unnest(v_ids) with ordinality u(id, ord)
  on conflict (vendor_id, item_id) do update set sort = excluded.sort;
end $$;

create or replace function private.product_input_ok(p_vendor uuid, p_name text, p_category_id uuid, p_description text,
  p_image_path text, p_price numeric) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_name is null or char_length(p_name) not between 2 and 40 then raise exception 'invalid_name'; end if;
  if not exists (select 1 from public.item_categories c where c.id = p_category_id and c.active) then raise exception 'invalid_category'; end if;
  if p_description is not null and char_length(p_description) > 200 then raise exception 'description_too_long'; end if;
  if p_image_path is not null and p_image_path not like p_vendor::text || '/%' then raise exception 'invalid_image'; end if;
  if p_price is null or p_price < 1 or p_price > 999 then raise exception 'invalid_price'; end if;
end $$;

-- "Add a product": an own product with its standing price. Waits for the team's approval.
create or replace function public.add_my_product(p_name text, p_category_id uuid, p_unit public.price_unit, p_price numeric,
  p_description text default null, p_image_path text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.vendor_active_id();
  v_name text := trim(coalesce(p_name, ''));
  v_desc text := nullif(trim(coalesce(p_description, '')), '');
  v_id uuid;
begin
  perform private.product_input_ok(v_uid, v_name, p_category_id, v_desc, p_image_path, p_price);
  if p_unit is null then raise exception 'invalid_unit'; end if;
  if (select count(*) from public.items i where i.created_by = v_uid and i.is_custom and i.archived_at is null) >= 50 then
    raise exception 'too_many_products';
  end if;
  begin
    insert into public.items (name, default_unit, is_custom, approved, review_status, created_by, category_id, description, image_path)
    values (v_name, p_unit, true, false, 'pending', v_uid, p_category_id, v_desc, p_image_path)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'item_name_taken';
  end;
  insert into public.vendor_items (vendor_id, item_id, sort, price)
  values (v_uid, v_id, coalesce((select max(sort) from public.vendor_items where vendor_id = v_uid), 0) + 1, p_price);
  return (select e from jsonb_array_elements(private.vendor_items_json(v_uid)) e where (e->>'item_id')::uuid = v_id);
end $$;

-- Edit an own product. Name, photo or description changes go back to the team (hidden until approved);
-- price, unit and category do not. A rejected product goes back for review on any edit.
create or replace function public.update_my_product(p_item_id uuid, p_name text, p_category_id uuid, p_unit public.price_unit,
  p_price numeric, p_description text default null, p_image_path text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.vendor_active_id();
  v_name text := trim(coalesce(p_name, ''));
  v_desc text := nullif(trim(coalesce(p_description, '')), '');
  i record;
  v_review boolean;
begin
  select * into i from public.items where id = p_item_id and created_by = v_uid and is_custom and archived_at is null for update;
  if i.id is null then raise exception 'item_not_found'; end if;
  perform private.product_input_ok(v_uid, v_name, p_category_id, v_desc, p_image_path, p_price);
  if p_unit is null then raise exception 'invalid_unit'; end if;
  v_review := i.review_status = 'rejected'
    or v_name is distinct from i.name or v_desc is distinct from i.description or p_image_path is distinct from i.image_path;
  begin
    update public.items
       set name = v_name, category_id = p_category_id, default_unit = p_unit, description = v_desc, image_path = p_image_path,
           review_status = case when v_review then 'pending'::public.item_review_status else review_status end,
           review_reason = case when v_review then null else review_reason end
     where id = p_item_id;
  exception when unique_violation then
    raise exception 'item_name_taken';
  end;
  insert into public.vendor_items (vendor_id, item_id, sort, price)
  values (v_uid, p_item_id, coalesce((select max(sort) from public.vendor_items where vendor_id = v_uid), 0) + 1, p_price)
  on conflict (vendor_id, item_id) do update set price = excluded.price;
  return (select e from jsonb_array_elements(private.vendor_items_json(v_uid)) e where (e->>'item_id')::uuid = p_item_id);
end $$;

-- Remove an item from a vendor's list. An own product is deleted, or archived when old menus or orders use it.
create or replace function private.remove_vendor_item(p_vendor uuid, p_item_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  i record;
begin
  delete from public.vendor_items where vendor_id = p_vendor and item_id = p_item_id;
  select * into i from public.items where id = p_item_id;
  if i.id is null then raise exception 'item_not_found'; end if;
  if not (i.is_custom and i.created_by = p_vendor) then return 'removed'; end if;
  if exists (select 1 from public.menu_items where item_id = p_item_id) or exists (select 1 from public.order_items where item_id = p_item_id) then
    update public.items set archived_at = now() where id = p_item_id;
    return 'archived';
  end if;
  delete from public.items where id = p_item_id;
  return 'deleted';
end $$;

create or replace function public.remove_my_item(p_item_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_role('vendor');
begin
  if not exists (select 1 from public.vendor_items where vendor_id = v_uid and item_id = p_item_id)
     and not exists (select 1 from public.items where id = p_item_id and created_by = v_uid and is_custom and archived_at is null) then
    raise exception 'item_not_found';
  end if;
  return private.remove_vendor_item(v_uid, p_item_id);
end $$;

-- ================================================================ admin: review own products
create or replace function public.approve_item(p_item_id uuid, p_name text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := public.require_admin();
  i record;
begin
  select * into i from public.items where id = p_item_id for update;
  if i.id is null then raise exception 'item_not_found'; end if;
  begin
    -- An own product stays the vendor's own (owner, 2026-11-29: "hers only").
    update public.items set review_status = 'approved', review_reason = null, reviewed_at = now(), reviewed_by = v_admin,
           name = coalesce(nullif(trim(p_name), ''), name)
     where id = p_item_id;
  exception when unique_violation then
    raise exception 'item_name_taken';
  end;
  if i.is_custom and i.created_by is not null then
    perform private.log_action(i.created_by, 'item_approved', jsonb_build_object('item_id', i.id, 'name', coalesce(nullif(trim(p_name), ''), i.name)));
    perform private.enqueue_notify('item_review', i.id);
  end if;
end $$;

create or replace function public.reject_item(p_item_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := public.require_admin();
  v_reason text := trim(coalesce(p_reason, ''));
  i record;
begin
  if v_reason = '' then raise exception 'reason_required'; end if;
  if char_length(v_reason) > 200 then raise exception 'reason_too_long'; end if;
  select * into i from public.items where id = p_item_id and is_custom for update;
  if i.id is null then raise exception 'item_not_found'; end if;
  update public.items set review_status = 'rejected', review_reason = v_reason, reviewed_at = now(), reviewed_by = v_admin where id = p_item_id;
  perform private.log_action(i.created_by, 'item_rejected', jsonb_build_object('item_id', i.id, 'name', i.name, 'reason', v_reason));
  perform private.enqueue_notify('item_review', i.id);
end $$;

-- A-08 list: Pheri's list and own products, with review status.
create or replace function public.admin_items() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', i.id, 'name', i.name, 'default_unit', i.default_unit, 'image_path', i.image_path, 'approved', i.approved,
      'is_custom', i.is_custom, 'created_by', i.created_by,
      'created_by_name', (select v.display_name from public.vendors v where v.user_id = i.created_by),
      'used_by', (select count(*) from public.vendor_items vi where vi.item_id = i.id),
      'category_id', i.category_id, 'category_name', c.name, 'description', i.description,
      'review_status', i.review_status, 'review_reason', i.review_reason, 'reviewed_at', i.reviewed_at, 'created_at', i.created_at,
      'price', (select vi.price from public.vendor_items vi where vi.item_id = i.id and vi.vendor_id = i.created_by)
    ) order by i.approved, i.name), '[]'::jsonb)
    from public.items i left join public.item_categories c on c.id = i.category_id
    where i.archived_at is null);
end $$;

-- ================================================================ admin: edits for the vendor, hides
create or replace function public.admin_vendor_items(p_vendor uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return private.vendor_items_json(p_vendor);
end $$;

create or replace function public.admin_add_vendor_item(p_vendor uuid, p_item_id uuid, p_price numeric default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := public.require_admin();
  v_name text;
begin
  if not exists (select 1 from public.vendors where user_id = p_vendor) then raise exception 'vendor_not_found'; end if;
  select name into v_name from public.items where id = p_item_id and not is_custom and approved and archived_at is null;
  if v_name is null then raise exception 'invalid_item'; end if;
  if p_price is not null and (p_price < 1 or p_price > 999) then raise exception 'invalid_price'; end if;
  insert into public.vendor_items (vendor_id, item_id, sort, price)
  values (p_vendor, p_item_id, coalesce((select max(sort) from public.vendor_items where vendor_id = p_vendor), 0) + 1, p_price)
  on conflict (vendor_id, item_id) do nothing;
  perform private.log_action(p_vendor, 'admin_item_added', jsonb_build_object('item_id', p_item_id, 'name', v_name, 'price', p_price));
end $$;

-- Default price (daily item) or standing price (own product), and pause, set by the team for the vendor.
create or replace function public.admin_set_vendor_item(p_vendor uuid, p_item_id uuid, p_price numeric, p_paused boolean default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := public.require_admin();
  vi record;
begin
  if p_price is not null and (p_price < 1 or p_price > 999) then raise exception 'invalid_price'; end if;
  select x.*, i.name, i.is_custom into vi from public.vendor_items x join public.items i on i.id = x.item_id
   where x.vendor_id = p_vendor and x.item_id = p_item_id for update of x;
  if vi.item_id is null then raise exception 'item_not_found'; end if;
  if vi.is_custom and p_price is null then raise exception 'invalid_price'; end if;
  update public.vendor_items set price = p_price, paused = coalesce(p_paused, paused) where vendor_id = p_vendor and item_id = p_item_id;
  perform private.log_action(p_vendor, 'admin_item_edited', jsonb_build_object('item_id', p_item_id, 'name', vi.name,
    'price_from', vi.price, 'price_to', p_price, 'paused', coalesce(p_paused, vi.paused)));
end $$;

create or replace function public.admin_remove_vendor_item(p_vendor uuid, p_item_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := public.require_admin();
  v_name text := (select name from public.items where id = p_item_id);
  v_result text;
begin
  if not exists (select 1 from public.vendor_items where vendor_id = p_vendor and item_id = p_item_id) then raise exception 'item_not_found'; end if;
  v_result := private.remove_vendor_item(p_vendor, p_item_id);
  perform private.log_action(p_vendor, 'admin_item_removed', jsonb_build_object('item_id', p_item_id, 'name', v_name, 'result', v_result));
  return v_result;
end $$;

-- Today's menu price, changed by the team for the vendor (a deal at or above the new price is dropped).
create or replace function public.admin_set_menu_price(p_vendor uuid, p_item_id uuid, p_price numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := public.require_admin();
  v_old numeric;
begin
  if p_price is null or p_price < 1 or p_price > 999 then raise exception 'invalid_price'; end if;
  select mi.price into v_old from public.menu_items mi join public.daily_menus dm on dm.id = mi.menu_id
   where dm.vendor_id = p_vendor and dm.date = public.ist_today() and dm.published_at is not null and mi.item_id = p_item_id;
  if v_old is null then raise exception 'not_on_menu'; end if;
  update public.menu_items mi set price = p_price, deal_price = case when mi.deal_price < p_price then mi.deal_price end
    from public.daily_menus dm
   where dm.id = mi.menu_id and dm.vendor_id = p_vendor and dm.date = public.ist_today() and mi.item_id = p_item_id;
  update public.daily_menus set updated_at = now() where vendor_id = p_vendor and date = public.ist_today();
  perform private.log_action(p_vendor, 'admin_menu_price', jsonb_build_object('item_id', p_item_id,
    'name', (select name from public.items where id = p_item_id), 'price_from', v_old, 'price_to', p_price));
end $$;

create or replace function public.admin_hide_vendor_item(p_vendor uuid, p_item_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := public.require_admin();
  v_reason text := trim(coalesce(p_reason, ''));
begin
  if v_reason = '' then raise exception 'reason_required'; end if;
  if char_length(v_reason) > 200 then raise exception 'reason_too_long'; end if;
  if not exists (select 1 from public.vendors where user_id = p_vendor) then raise exception 'vendor_not_found'; end if;
  if not exists (select 1 from public.items where id = p_item_id) then raise exception 'item_not_found'; end if;
  insert into public.vendor_item_hides (vendor_id, item_id, reason, hidden_by) values (p_vendor, p_item_id, v_reason, v_admin)
  on conflict (vendor_id, item_id) do update set reason = excluded.reason, hidden_by = excluded.hidden_by, created_at = now();
  perform private.log_action(p_vendor, 'item_hidden', jsonb_build_object('item_id', p_item_id,
    'name', (select name from public.items where id = p_item_id), 'reason', v_reason));
end $$;

create or replace function public.admin_unhide_vendor_item(p_vendor uuid, p_item_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := public.require_admin();
begin
  delete from public.vendor_item_hides where vendor_id = p_vendor and item_id = p_item_id;
  if not found then raise exception 'item_not_found'; end if;
  perform private.log_action(p_vendor, 'item_unhidden', jsonb_build_object('item_id', p_item_id,
    'name', (select name from public.items where id = p_item_id)));
end $$;

create or replace function public.show_review(p_review_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := public.require_admin();
begin
  update public.reviews set status = 'visible', hidden_reason = null where id = p_review_id;
  if not found then raise exception 'review_not_found'; end if;
end $$;

-- A-06: vendor detail. Adds every review (hidden ones too) and the reporter's name to reports.
create or replace function public.admin_vendor(p_vendor_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return (select jsonb_build_object(
      'vendor', to_jsonb(v), 'owner_name', p.name, 'phone', public.user_phone(v.user_id),
      'phone_verified', exists (select 1 from auth.users u where u.id = v.user_id and u.phone is not null and u.phone <> ''),
      'orders_paused', public.vendor_orders_paused(v.user_id),
      'stops', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'gate_id', s.gate_id, 'gate_name', g.name, 'society_name', so.name,
                  'days_of_week', s.days_of_week, 'window_start', s.window_start, 'window_end', s.window_end, 'active', s.active) order by s.window_start), '[]'::jsonb)
                from public.stops s join public.gates g on g.id = s.gate_id join public.societies so on so.id = g.society_id where s.vendor_id = v.user_id),
      'menu', public.menu_json(v.user_id, public.ist_today()),
      'reviews', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'stars', r.stars, 'tags', r.tags, 'text', r.text,
                    'vendor_reply', r.vendor_reply, 'status', r.status, 'hidden_reason', r.hidden_reason, 'created_at', r.created_at,
                    'buyer_id', r.buyer_id,
                    'reviewer_name', case when bp.deleted_at is not null or bp.name is null then 'Former user' else trim(bp.name) end,
                    'open_flags', (select count(*) from public.review_flags f where f.review_id = r.id and f.status = 'open'))
                  order by r.created_at desc), '[]'::jsonb)
                  from public.reviews r join public.profiles bp on bp.user_id = r.buyer_id where r.vendor_id = v.user_id),
      'reports', (select coalesce(jsonb_agg(jsonb_build_object('id', rp.id, 'reason', rp.reason, 'text', rp.text, 'status', rp.status,
                    'resolution_note', rp.resolution_note, 'created_at', rp.created_at, 'reporter_id', rp.reporter_id,
                    'reporter_name', case when rpp.deleted_at is not null or rpp.name is null then 'Former user' else trim(rpp.name) end)
                  order by rp.created_at desc), '[]'::jsonb)
                  from public.reports rp join public.profiles rpp on rpp.user_id = rp.reporter_id where rp.vendor_id = v.user_id))
    from public.vendors v join public.profiles p on p.user_id = v.user_id
    where v.user_id = p_vendor_id);
end $$;

-- ================================================================ admin: buyers
create or replace function private.mask_phone(p_phone text) returns text
language sql immutable set search_path = '' as $$
  select case when p_phone is null or p_phone = '' then null else '+91 ••••• •' || right(p_phone, 4) end
$$;

create or replace function public.admin_buyers(p_q text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := nullif(lower(trim(coalesce(p_q, ''))), '');
begin
  perform public.require_admin();
  return coalesce((select jsonb_agg(x.row order by x.created_at desc) from (
    select p.created_at, jsonb_build_object(
      'id', p.user_id,
      'name', case when p.deleted_at is not null then 'Former user' else coalesce(nullif(trim(p.name), ''), 'No name yet') end,
      'deleted', p.deleted_at is not null, 'created_at', p.created_at,
      'phone_masked', private.mask_phone(public.user_phone(p.user_id)),
      'societies', coalesce((select jsonb_agg(s.name order by b.is_primary desc, s.name) from public.buyer_societies b
                              join public.societies s on s.id = b.society_id where b.buyer_id = p.user_id), '[]'::jsonb),
      'orders', (select count(*) from public.orders o where o.buyer_id = p.user_id),
      'open_orders', (select count(*) from public.orders o where o.buyer_id = p.user_id
                       and o.status in ('placed', 'price_changed', 'confirmed') and o.slot_start > now()),
      'last_order_at', (select max(o.created_at) from public.orders o where o.buyer_id = p.user_id),
      'reports_filed', (select count(*) from public.reports r where r.reporter_id = p.user_id),
      'reviews', (select count(*) from public.reviews r where r.buyer_id = p.user_id)) as row
    from public.profiles p
    where p.role = 'buyer'
      and (v_q is null or lower(coalesce(p.name, '')) like '%' || v_q || '%')
    order by p.created_at desc
    limit 500) x), '[]'::jsonb);
end $$;

create or replace function public.admin_buyer(p_buyer_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return (select jsonb_build_object(
      'buyer', jsonb_build_object('id', p.user_id,
        'name', case when p.deleted_at is not null then 'Former user' else coalesce(nullif(trim(p.name), ''), 'No name yet') end,
        'deleted_at', p.deleted_at, 'created_at', p.created_at,
        'phone_masked', private.mask_phone(public.user_phone(p.user_id))),
      'addresses', coalesce((select jsonb_agg(jsonb_build_object('society_id', b.society_id, 'society_name', s.name, 'area', s.area,
                      'label', b.label, 'tower', b.tower, 'flat_no', b.flat_no, 'is_primary', b.is_primary) order by b.is_primary desc, s.name)
                    from public.buyer_societies b join public.societies s on s.id = b.society_id where b.buyer_id = p.user_id), '[]'::jsonb),
      'following', coalesce((select jsonb_agg(jsonb_build_object('vendor_id', f.vendor_id, 'vendor_name', v.display_name,
                      'society_name', s.name, 'since', f.created_at) order by f.created_at desc)
                    from public.follows f join public.vendors v on v.user_id = f.vendor_id join public.societies s on s.id = f.society_id
                   where f.buyer_id = p.user_id), '[]'::jsonb),
      'orders', coalesce((select jsonb_agg(public.order_summary_json(o) order by o.slot_start desc, o.created_at desc)
                    from (select * from public.orders where buyer_id = p.user_id order by slot_start desc limit 200) o), '[]'::jsonb),
      'reports', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'vendor_id', r.vendor_id, 'vendor_name', v.display_name,
                      'reason', r.reason, 'text', r.text, 'status', r.status, 'resolution_note', r.resolution_note, 'created_at', r.created_at)
                    order by r.created_at desc)
                    from public.reports r join public.vendors v on v.user_id = r.vendor_id where r.reporter_id = p.user_id), '[]'::jsonb),
      'reviews', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'vendor_id', r.vendor_id, 'vendor_name', v.display_name,
                      'stars', r.stars, 'text', r.text, 'status', r.status, 'hidden_reason', r.hidden_reason, 'created_at', r.created_at)
                    order by r.created_at desc)
                    from public.reviews r join public.vendors v on v.user_id = r.vendor_id where r.buyer_id = p.user_id), '[]'::jsonb))
    from public.profiles p
    where p.user_id = p_buyer_id and p.role = 'buyer');
end $$;

-- ================================================================ shop: daily items + own products
-- Daily items: today's published menu, else the most recent one ("Prices from Mon"); Pheri's approved items only.
-- Own products: approved, priced, not paused. Hidden items never show. Null when the vendor has neither.
create or replace function public.shop_menu(p_vendor uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  m public.daily_menus;
  v_today date := public.ist_today();
  v_daily jsonb := '[]'::jsonb;
  v_own jsonb;
begin
  if not (public.is_verified_vendor(p_vendor) or p_vendor = auth.uid() or public.is_admin()) then return null; end if;
  select dm.* into m from public.daily_menus dm
   where dm.vendor_id = p_vendor and dm.published_at is not null and dm.date <= v_today
   order by dm.date desc limit 1;
  if m.id is not null then
    select coalesce(jsonb_agg(jsonb_build_object(
        'item_id', mi.item_id, 'name', i.name, 'image_path', i.image_path, 'category_id', i.category_id,
        'description', i.description, 'price', mi.price, 'unit', mi.unit, 'kind', 'daily',
        'sold_out', m.date = v_today and mi.is_sold_out,
        'deal_price', case when m.date = v_today then mi.deal_price end) order by mi.sort, i.name), '[]'::jsonb)
      into v_daily
      from public.menu_items mi join public.items i on i.id = mi.item_id
     where mi.menu_id = m.id and not i.is_custom and i.approved and i.archived_at is null
       and not exists (select 1 from public.vendor_item_hides h where h.vendor_id = p_vendor and h.item_id = i.id);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'item_id', i.id, 'name', i.name, 'image_path', i.image_path, 'category_id', i.category_id,
      'description', i.description, 'price', vi.price, 'unit', i.default_unit, 'kind', 'own',
      'sold_out', false, 'deal_price', null) order by vi.sort, i.name), '[]'::jsonb)
    into v_own
    from public.vendor_items vi join public.items i on i.id = vi.item_id
   where vi.vendor_id = p_vendor and i.is_custom and i.created_by = p_vendor and i.review_status = 'approved'
     and i.archived_at is null and not vi.paused and vi.price is not null
     and not exists (select 1 from public.vendor_item_hides h where h.vendor_id = p_vendor and h.item_id = i.id);
  if m.id is null and jsonb_array_length(v_own) = 0 then return null; end if;
  return jsonb_build_object(
    'menu_id', m.id,
    'date', m.date,
    'is_today', coalesce(m.date = v_today, true),
    'published_at', m.published_at,
    'updated_at', m.updated_at,
    'stock_photo_path', case when m.date = v_today then m.stock_photo_path end,
    'items', v_daily || v_own);
end $$;

-- Vendor card and store page also say whether he takes orders today.
create or replace function public.shop_vendor_card(p_vendor uuid, p_society_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'vendor_id', v.id, 'display_name', v.display_name, 'photo_path', v.photo_path, 'vehicle', v.vehicle,
    'delivery_available', v.delivery_available, 'avg_rating', v.avg_rating, 'rating_count', v.rating_count,
    'orders_paused', public.vendor_orders_paused(v.id),
    'today', (select to_jsonb(t) from public.v_vendor_today(p_society_id) t where t.vendor_id = v.id
               order by case t.status when 'at_gate' then 0 when 'leaving_soon' then 1 when 'expected' then 2 else 3 end, t.window_start
               limit 1),
    'next_visit', public.vendor_next_visit(v.id, p_society_id),
    'menu', public.shop_menu(v.id),
    'category_ids', coalesce((select jsonb_agg(distinct i.category_id)
                                from jsonb_array_elements(public.shop_menu(v.id)->'items') e
                                join public.items i on i.id = (e->>'item_id')::uuid), '[]'::jsonb))
  from public.v_vendor_public v where v.id = p_vendor
$$;

create or replace function public.shop_vendor(p_vendor_id uuid, p_society_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_page jsonb := public.vendor_page(p_vendor_id, p_society_id);
begin
  if not coalesce((v_page->>'available')::boolean, false) then return v_page; end if;
  return v_page || jsonb_build_object(
    'shop_menu', public.shop_menu(p_vendor_id),
    'orders_paused', public.vendor_orders_paused(p_vendor_id),
    'next_visit', case when p_society_id is not null then public.vendor_next_visit(p_vendor_id, p_society_id) end,
    'serves_society', p_society_id is not null and exists (select 1 from public.shop_vendors_for(p_society_id) x where x = p_vendor_id));
end $$;


-- ================================================================ notifications: item reviewed
alter type public.notif_type add value if not exists 'vendor_item_review';

-- notify_context: unchanged branches from 20261130009000, plus 'item_review' (ref = item id).
CREATE OR REPLACE FUNCTION public.notify_context(p_kind text, p_ref uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v jsonb;
begin
  if p_kind = 'stop_event' then
    select jsonb_build_object(
      'event', jsonb_build_object('id', e.id, 'type', e.type, 'created_at', e.created_at),
      'vendor', jsonb_build_object('id', ve.user_id, 'display_name', ve.display_name, 'verified', ve.status = 'verified'),
      'gate', jsonb_build_object('id', g.id, 'name', g.name),
      'society', jsonb_build_object('id', s.id, 'name', s.name),
      'menu', public.menu_json(e.vendor_id, (e.created_at at time zone 'Asia/Kolkata')::date),
      'recipients', coalesce((select jsonb_agg(jsonb_build_object(
          'user_id', f.buyer_id, 'push_token', p.push_token, 'notify_arrival', f.notify_arrival, 'notify_deals', f.notify_deals,
          'notify_requests', f.notify_requests, 'prefs', p.notify_prefs, 'deleted', p.deleted_at is not null))
        from public.follows f join public.profiles p on p.user_id = f.buyer_id
        where f.vendor_id = e.vendor_id and f.society_id = s.id), '[]'::jsonb)
      -- Buyer shop revamp: buyers with a confirmed order for this visit ("arrival with your order").
      || coalesce((select jsonb_agg(jsonb_build_object(
          'user_id', o.buyer_id, 'push_token', p.push_token, 'prefs', p.notify_prefs, 'deleted', p.deleted_at is not null,
          'order_buyer', true, 'order_id', o.id, 'fulfilment', o.fulfilment))
        from public.orders o join public.stops st on st.id = o.stop_id join public.profiles p on p.user_id = o.buyer_id
        where o.vendor_id = e.vendor_id and st.gate_id = e.gate_id and o.status = 'confirmed'
          and o.slot_date = (e.created_at at time zone 'Asia/Kolkata')::date), '[]'::jsonb))
    into v
    from public.stop_events e
    join public.vendors ve on ve.user_id = e.vendor_id
    join public.gates g on g.id = e.gate_id
    join public.societies s on s.id = g.society_id
    where e.id = p_ref;
  elsif p_kind = 'deal' then
    select jsonb_build_object(
      'deal', jsonb_build_object('id', d.id, 'date', d.date),
      'vendor', jsonb_build_object('id', ve.user_id, 'display_name', ve.display_name, 'verified', ve.status = 'verified'),
      'menu', public.menu_json(d.vendor_id, d.date),
      'recipients', coalesce((select jsonb_agg(distinct jsonb_build_object(
          'user_id', f.buyer_id, 'push_token', p.push_token, 'notify_arrival', f.notify_arrival, 'notify_deals', f.notify_deals,
          'notify_requests', f.notify_requests, 'prefs', p.notify_prefs, 'deleted', p.deleted_at is not null, 'society_id', f.society_id))
        from public.stops st
        join public.gates g on g.id = st.gate_id
        join public.follows f on f.vendor_id = st.vendor_id and f.society_id = g.society_id
        join public.profiles p on p.user_id = f.buyer_id
        where st.vendor_id = d.vendor_id and st.active and extract(isodow from d.date)::smallint = any(st.days_of_week)
          and not exists (select 1 from public.stop_skips k where k.stop_id = st.id and k.date = d.date)
          and not exists (select 1 from public.stop_events le where le.vendor_id = st.vendor_id and le.gate_id = st.gate_id
                           and le.type = 'left' and (le.created_at at time zone 'Asia/Kolkata')::date = d.date)), '[]'::jsonb))
    into v
    from public.deals d join public.vendors ve on ve.user_id = d.vendor_id
    where d.id = p_ref;
  elsif p_kind = 'rating' then
    select jsonb_build_object(
      'review', jsonb_build_object('id', r.id, 'stars', r.stars, 'tags', r.tags, 'text', r.text,
        'society', (select s.name from public.follows f join public.societies s on s.id = f.society_id
                     where f.buyer_id = r.buyer_id and f.vendor_id = r.vendor_id order by f.created_at limit 1)),
      'vendor', jsonb_build_object('id', ve.user_id, 'display_name', ve.display_name, 'verified', ve.status = 'verified'),
      'recipients', jsonb_build_array(jsonb_build_object('user_id', vp.user_id, 'push_token', vp.push_token, 'prefs', vp.notify_prefs, 'deleted', vp.deleted_at is not null)))
    into v
    from public.reviews r
    join public.vendors ve on ve.user_id = r.vendor_id
    join public.profiles vp on vp.user_id = r.vendor_id
    where r.id = p_ref;
  elsif p_kind = 'society_added' then
    -- No vendor involved: the society the admin linked, and everyone in this "mark as added" batch.
    select jsonb_build_object(
      'society', jsonb_build_object('id', s.id, 'name', s.name),
      'requested_name', (select w.society_name from public.waitlist w where w.resolve_batch = p_ref limit 1),
      'recipients', coalesce((select jsonb_agg(distinct jsonb_build_object(
          'user_id', w.user_id, 'push_token', p.push_token, 'prefs', p.notify_prefs, 'deleted', p.deleted_at is not null))
        from public.waitlist w join public.profiles p on p.user_id = w.user_id
        where w.resolve_batch = p_ref), '[]'::jsonb))
    into v
    from public.societies s
    where s.id = (select w.resolved_society_id from public.waitlist w where w.resolve_batch = p_ref limit 1);
  elsif p_kind = 'order' then
    -- Buyer: the vendor or the system moved the order (accept, reject, new price, expiry, delivery).
    select jsonb_build_object(
      'order', jsonb_build_object('id', o.id, 'number', o.number, 'status', o.status, 'total', o.total,
        'vendor_note', o.vendor_note, 'slot_start', o.slot_start, 'missed_reason', o.missed_reason),
      'vendor', jsonb_build_object('id', ve.user_id, 'display_name', ve.display_name, 'verified', true),
      'society', jsonb_build_object('id', o.society_id, 'name', (select s.name from public.societies s where s.id = o.society_id)),
      'recipients', jsonb_build_array(jsonb_build_object(
          'user_id', o.buyer_id, 'push_token', p.push_token, 'prefs', p.notify_prefs, 'deleted', p.deleted_at is not null)))
    into v
    from public.orders o
    join public.vendors ve on ve.user_id = o.vendor_id
    join public.profiles p on p.user_id = o.buyer_id
    where o.id = p_ref;
  elsif p_kind in ('vendor_order_cancelled', 'vendor_order_price_accepted', 'vendor_order_price_declined') then
    -- Vendor: the buyer cancelled or answered a new price. Sent even if the vendor was suspended meanwhile.
    select jsonb_build_object(
      'order', jsonb_build_object('id', o.id, 'number', o.number, 'status', o.status, 'total', o.total,
        'vendor_note', o.vendor_note, 'slot_start', o.slot_start, 'missed_reason', o.missed_reason,
        'event', substr(p_kind, 14),
        'buyer_name', case when bp.deleted_at is not null or bp.name is null then 'A buyer' else trim(bp.name) end),
      'vendor', jsonb_build_object('id', ve.user_id, 'display_name', ve.display_name, 'verified', true),
      'recipients', jsonb_build_array(jsonb_build_object(
          'user_id', vp.user_id, 'push_token', vp.push_token, 'prefs', vp.notify_prefs, 'deleted', vp.deleted_at is not null)))
    into v
    from public.orders o
    join public.vendors ve on ve.user_id = o.vendor_id
    join public.profiles vp on vp.user_id = o.vendor_id
    join public.profiles bp on bp.user_id = o.buyer_id
    where o.id = p_ref;
  elsif p_kind = 'vendor_orders' then
    -- Vendor ping: how many orders wait for an answer.
    select jsonb_build_object(
      'vendor', jsonb_build_object('id', ve.user_id, 'display_name', ve.display_name, 'verified', ve.status = 'verified'),
      'order_count', (select count(*) from public.orders o where o.vendor_id = ve.user_id and o.status = 'placed' and o.slot_start > now()),
      'recipients', jsonb_build_array(jsonb_build_object('user_id', vp.user_id, 'push_token', vp.push_token, 'prefs', vp.notify_prefs, 'deleted', vp.deleted_at is not null)))
    into v
    from public.vendors ve join public.profiles vp on vp.user_id = ve.user_id
    where ve.user_id = p_ref;
  elsif p_kind = 'item_review' then
    -- Vendor: the team approved or turned down one of his own products (sent before verification too).
    select jsonb_build_object(
      'item', jsonb_build_object('id', i.id, 'name', i.name, 'status', i.review_status, 'reason', i.review_reason),
      'vendor', jsonb_build_object('id', ve.user_id, 'display_name', ve.display_name, 'verified', true),
      'recipients', jsonb_build_array(jsonb_build_object('user_id', vp.user_id, 'push_token', vp.push_token, 'prefs', vp.notify_prefs, 'deleted', vp.deleted_at is not null)))
    into v
    from public.items i
    join public.vendors ve on ve.user_id = i.created_by
    join public.profiles vp on vp.user_id = ve.user_id
    where i.id = p_ref and i.is_custom and i.review_status in ('approved', 'rejected');
  else
    raise exception 'unknown_kind';
  end if;
  return v;
end $function$;
revoke execute on function public.notify_context(text, uuid) from public, anon, authenticated;
grant execute on function public.notify_context(text, uuid) to service_role;

-- ================================================================ grants
revoke execute on function public.vendor_orders_paused(uuid), public.set_orders_paused(boolean), public.admin_add_note(uuid, text),
  public.admin_history(uuid), public.my_items(), public.set_usual_items(uuid[]),
  public.add_my_product(text, uuid, public.price_unit, numeric, text, text),
  public.update_my_product(uuid, text, uuid, public.price_unit, numeric, text, text), public.remove_my_item(uuid),
  public.approve_item(uuid, text), public.reject_item(uuid, text), public.admin_items(), public.admin_vendor_items(uuid),
  public.admin_add_vendor_item(uuid, uuid, numeric), public.admin_set_vendor_item(uuid, uuid, numeric, boolean),
  public.admin_remove_vendor_item(uuid, uuid), public.admin_set_menu_price(uuid, uuid, numeric),
  public.admin_hide_vendor_item(uuid, uuid, text), public.admin_unhide_vendor_item(uuid, uuid), public.show_review(uuid),
  public.admin_vendor(uuid), public.admin_buyers(text), public.admin_buyer(uuid),
  public.shop_menu(uuid), public.shop_vendor_card(uuid, uuid), public.shop_vendor(uuid, uuid) from public, anon;
grant execute on function public.set_orders_paused(boolean), public.admin_add_note(uuid, text),
  public.admin_history(uuid), public.my_items(), public.set_usual_items(uuid[]),
  public.add_my_product(text, uuid, public.price_unit, numeric, text, text),
  public.update_my_product(uuid, text, uuid, public.price_unit, numeric, text, text), public.remove_my_item(uuid),
  public.approve_item(uuid, text), public.reject_item(uuid, text), public.admin_items(), public.admin_vendor_items(uuid),
  public.admin_add_vendor_item(uuid, uuid, numeric), public.admin_set_vendor_item(uuid, uuid, numeric, boolean),
  public.admin_remove_vendor_item(uuid, uuid), public.admin_set_menu_price(uuid, uuid, numeric),
  public.admin_hide_vendor_item(uuid, uuid, text), public.admin_unhide_vendor_item(uuid, uuid), public.show_review(uuid),
  public.admin_vendor(uuid), public.admin_buyers(text), public.admin_buyer(uuid),
  public.shop_menu(uuid), public.shop_vendor(uuid, uuid) to authenticated;
