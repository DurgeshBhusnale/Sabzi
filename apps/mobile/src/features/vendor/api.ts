import { addDays, productSchema, toIstDate, type PriceUnit, type ProductInput, type VendorItem, type VendorProfileInput } from '@sabzi/shared';
import { getSupabase, type Client } from '../../lib/supabase';
import { raise } from '../../lib/errors';
import { newClientId } from '../../lib/ids';
import type { TodayStop } from './arrival';
import type { MenuLine, UsualItem } from './menuLogic';
import { track } from '../../lib/analytics';

export type VendorStatus = 'pending' | 'needs_info' | 'verified' | 'rejected' | 'suspended';

export type MyVendor = {
  user_id: string;
  display_name: string;
  photo_path: string | null;
  vehicle: 'tempo' | 'thela';
  vehicle_no: string | null;
  pmc_vendor_id: string | null;
  pmc_doc_path: string | null;
  delivery_available: boolean;
  allow_calls: boolean;
  status: VendorStatus;
  status_reason: string | null;
  verified_seen_at: string | null;
  code: string;
  /** IST date on which the vendor switched "Not taking orders today" on (only today counts). */
  orders_paused_on?: string | null;
};

export async function getMyVendor(c: Client = getSupabase()): Promise<MyVendor | null> {
  const { data, error } = await c.from('vendors').select('*').maybeSingle();
  if (error) raise(error);
  return (data as MyVendor | null) ?? null;
}

/** V-01: create or update the business profile (status, code and verification are server-owned). */
export async function saveVendorProfile(input: VendorProfileInput & { photo_path?: string | null; pmc_doc_path?: string | null }, c: Client = getSupabase()): Promise<void> {
  const { data: u } = await c.auth.getUser();
  const uid = u.user?.id;
  if (!uid) raise({ message: 'not_authenticated' });
  const existing = await getMyVendor(c);
  const row = {
    display_name: input.display_name,
    vehicle: input.vehicle,
    vehicle_no: input.vehicle_no || null,
    pmc_vendor_id: input.pmc_vendor_id || null,
    delivery_available: input.delivery_available,
    allow_calls: input.allow_calls,
    ...(input.photo_path !== undefined ? { photo_path: input.photo_path } : {}),
    ...(input.pmc_doc_path !== undefined ? { pmc_doc_path: input.pmc_doc_path } : {}),
  };
  const { error } = existing
    ? await c.from('vendors').update(row).eq('user_id', uid!)
    : await c.from('vendors').insert({ user_id: uid!, ...row });
  if (error) raise(error);
  track('vendor_profile_saved', {
    is_new: !existing,
    vehicle: input.vehicle,
    delivery_available: input.delivery_available,
    allow_calls: input.allow_calls,
    has_photo: !!(input.photo_path ?? existing?.photo_path),
    has_pmc_id: !!input.pmc_vendor_id,
    has_pmc_doc: !!(input.pmc_doc_path ?? existing?.pmc_doc_path),
  });
}

/**
 * Account switches (vendor revamp 2026-12-06): updates only these columns, so it never sends the name or PMC details
 * (changing those sends a verified vendor back to review).
 */
export async function setVendorToggles(input: { delivery_available?: boolean; allow_calls?: boolean }, c: Client = getSupabase()): Promise<void> {
  const { data: u } = await c.auth.getUser();
  const uid = u.user?.id;
  if (!uid) raise({ message: 'not_authenticated' });
  const row: { delivery_available?: boolean; allow_calls?: boolean } = {};
  if (typeof input.delivery_available === 'boolean') row.delivery_available = input.delivery_available;
  if (typeof input.allow_calls === 'boolean') row.allow_calls = input.allow_calls;
  if (!Object.keys(row).length) return;
  const { error } = await c.from('vendors').update(row).eq('user_id', uid!);
  if (error) raise(error);
  track('vendor_toggles_saved', row);
}

export type Item = { id: string; name: string; default_unit: PriceUnit; approved: boolean; image_path: string | null; category_id: string | null };

const ITEM_COLUMNS = 'id, name, default_unit, approved, image_path, category_id';

/** V-02 picker: Pheri's list only (own products live in My items). */
export async function listItems(c: Client = getSupabase()): Promise<Item[]> {
  const { data, error } = await c.from('items').select(ITEM_COLUMNS).eq('is_custom', false).is('archived_at', null).order('name');
  if (error) raise(error);
  return (data ?? []) as Item[];
}

/** Daily items only (own products are never on the daily menu), with their default price. */
export async function getUsualItems(c: Client = getSupabase()): Promise<UsualItem[]> {
  const { data, error } = await c.from('vendor_items').select('sort, price, items(id, name, default_unit, category_id, is_custom)').order('sort');
  if (error) raise(error);
  return (data ?? []).flatMap((r) => {
    const it = r.items as unknown as { id: string; name: string; default_unit: PriceUnit; category_id: string | null; is_custom: boolean };
    if (!it || it.is_custom) return [];
    const price = (r as { price?: number | null }).price;
    return [{ id: it.id, name: it.name, defaultUnit: it.default_unit, categoryId: it.category_id, defaultPrice: price == null ? null : Number(price) }];
  });
}

/** V-02: replace the daily items list. The server keeps default prices and never touches own products. */
export async function setUsualItems(ids: string[], c: Client = getSupabase()): Promise<void> {
  const { error } = await c.rpc('set_usual_items', { p_item_ids: ids });
  if (error) raise(error);
  track('usual_items_saved', { count: ids.length });
}

// ---------------------------------------------------------------- My items (vendor catalogue)
const num = (v: unknown) => (v == null ? null : Number(v));
const toVendorItem = (r: VendorItem): VendorItem => ({ ...r, price: num(r.price), today_price: num(r.today_price) });

export async function getMyItems(c: Client = getSupabase()): Promise<VendorItem[]> {
  const { data, error } = await c.rpc('my_items');
  if (error) raise(error);
  return ((data ?? []) as VendorItem[]).map(toVendorItem);
}

/** Default price (daily item) or standing price (own product). Ownership is enforced by RLS. */
export async function setItemPrice(itemId: string, price: number | null, c: Client = getSupabase()): Promise<void> {
  const { error } = await c.from('vendor_items').update({ price }).eq('item_id', itemId);
  if (error) raise(error);
  track('item_price_set', { item_id: itemId, has_price: price != null, price });
}

export async function setProductPaused(itemId: string, paused: boolean, c: Client = getSupabase()): Promise<void> {
  const { error } = await c.from('vendor_items').update({ paused }).eq('item_id', itemId);
  if (error) raise(error);
  track('own_product_paused', { item_id: itemId, paused });
}

export type ProductSave = ProductInput & { image_path: string | null };

export async function addProduct(input: ProductSave, c: Client = getSupabase()): Promise<VendorItem> {
  const p = productSchema.parse(input);
  const { data, error } = await c.rpc('add_my_product', {
    p_name: p.name, p_category_id: p.category_id, p_unit: p.default_unit, p_price: p.price,
    p_description: p.description ?? undefined, p_image_path: input.image_path ?? undefined,
  });
  if (error) raise(error);
  const item = toVendorItem(data as VendorItem);
  track('own_product_submitted', { item_id: item.item_id, category_id: p.category_id, unit: p.default_unit, price: p.price, has_photo: !!input.image_path, has_description: !!p.description });
  return item;
}

export async function updateProduct(itemId: string, input: ProductSave, c: Client = getSupabase()): Promise<VendorItem> {
  const p = productSchema.parse(input);
  const { data, error } = await c.rpc('update_my_product', {
    p_item_id: itemId, p_name: p.name, p_category_id: p.category_id, p_unit: p.default_unit, p_price: p.price,
    p_description: p.description ?? undefined, p_image_path: input.image_path ?? undefined,
  });
  if (error) raise(error);
  track('own_product_updated', { item_id: itemId, has_photo: !!input.image_path });
  return toVendorItem(data as VendorItem);
}

/** 'removed' (daily item), 'deleted' or 'archived' (own product used by old menus or orders). */
export async function removeMyItem(itemId: string, c: Client = getSupabase()): Promise<'removed' | 'deleted' | 'archived'> {
  const { data, error } = await c.rpc('remove_my_item', { p_item_id: itemId });
  if (error) raise(error);
  track('my_item_removed', { item_id: itemId, result: String(data) });
  return data as 'removed' | 'deleted' | 'archived';
}

export async function setOrdersPaused(paused: boolean, c: Client = getSupabase()): Promise<void> {
  const { error } = await c.rpc('set_orders_paused', { p_paused: paused });
  if (error) raise(error);
  track('orders_paused_toggled', { paused });
}

export type DayMenu = { id: string; date: string; publishedAt: string | null; updatedAt: string; stockPhotoPath: string | null; stockPhotoAt: string | null; lines: (MenuLine & { name: string; dealPrice: number | null })[] };

export async function getMenu(date: string, c: Client = getSupabase()): Promise<DayMenu | null> {
  const { data: u } = await c.auth.getUser();
  const { data, error } = await c
    .from('daily_menus')
    .select('id, date, published_at, updated_at, stock_photo_path, stock_photo_at, menu_items(item_id, price, unit, is_sold_out, deal_price, sort, items(name, category_id))')
    .eq('vendor_id', u.user!.id)
    .eq('date', date)
    .maybeSingle();
  if (error) raise(error);
  if (!data) return null;
  const lines = (data.menu_items ?? [])
    .sort((a, b) => a.sort - b.sort)
    .map((m) => ({
      itemId: m.item_id,
      price: Number(m.price),
      unit: m.unit as PriceUnit,
      soldOut: m.is_sold_out,
      dealPrice: m.deal_price == null ? null : Number(m.deal_price),
      name: (m.items as unknown as { name: string }).name,
      categoryId: (m.items as unknown as { category_id: string | null }).category_id ?? null,
    }));
  return { id: data.id, date: data.date, publishedAt: data.published_at, updatedAt: data.updated_at, stockPhotoPath: data.stock_photo_path, stockPhotoAt: data.stock_photo_at, lines };
}

export const todayIst = () => toIstDate();
export const yesterdayIst = () => addDays(toIstDate(), -1);

/**
 * Owner review 2026-11-21: the vendor's most recent published menu before today (yesterday, or the last day he
 * worked), for the "Last menu" button.
 */
export async function getLastMenu(c: Client = getSupabase()): Promise<DayMenu | null> {
  const { data: u } = await c.auth.getUser();
  const { data, error } = await c
    .from('daily_menus')
    .select('date')
    .eq('vendor_id', u.user!.id)
    .lt('date', todayIst())
    .not('published_at', 'is', null)
    .order('date', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) raise(error);
  return data ? getMenu(data.date, c) : null;
}

export async function publishMenu(items: { item_id: string; price: number; unit: PriceUnit }[], clientId = newClientId(), c: Client = getSupabase()) {
  const { data, error } = await c.rpc('publish_menu', { p_date: todayIst(), p_items: items, p_client_id: clientId });
  if (error) raise(error);
  return data as { menu_id: string; items: number; followers: number };
}

export async function setSoldOut(itemId: string, soldOut: boolean, clientId = newClientId(), c: Client = getSupabase()) {
  const { error } = await c.rpc('set_sold_out', { p_item_id: itemId, p_sold_out: soldOut, p_client_id: clientId });
  if (error) raise(error);
}

export async function setStockPhoto(path: string, clientId = newClientId(), c: Client = getSupabase()) {
  const { error } = await c.rpc('set_stock_photo', { p_path: path, p_client_id: clientId });
  if (error) raise(error);
}

export async function getStopsToday(c: Client = getSupabase()): Promise<TodayStop[]> {
  const { data, error } = await c.rpc('my_stops_today');
  if (error) raise(error);
  return (data ?? []).map((r) => ({
    stopId: r.stop_id,
    gateId: r.gate_id,
    gateName: r.gate_name,
    societyName: r.society_name,
    lat: r.gate_lat,
    lng: r.gate_lng,
    windowStart: r.window_start,
    windowEnd: r.window_end,
    followers: r.followers,
    skipped: r.skipped,
    arrivedAt: r.arrived_at,
    leftAt: r.left_at,
    leavingAt: r.leaving_at,
    lastArrivalAt: r.last_arrival_at,
    arrivalEventId: r.arrival_event_id,
  }));
}

export type WeekStop = { stopId: string; gateName: string; societyName: string; days: number[]; windowStart: string; windowEnd: string };
export async function getStopsWeek(c: Client = getSupabase()): Promise<WeekStop[]> {
  const { data, error } = await c.rpc('my_stops_week');
  if (error) raise(error);
  return (data ?? []).map((r) => ({ stopId: r.stop_id, gateName: r.gate_name, societyName: r.society_name, days: r.days_of_week, windowStart: r.window_start, windowEnd: r.window_end }));
}

export async function arrive(gateId: string, pos: { lat: number; lng: number } | null, clientId = newClientId(), c: Client = getSupabase()) {
  const { data, error } = await c.rpc('vendor_arrive', { p_gate_id: gateId, p_lat: pos?.lat ?? undefined, p_lng: pos?.lng ?? undefined, p_client_id: clientId });
  if (error) raise(error);
  return data as { event_id: string; followers: number; duplicate: boolean };
}

export async function undoStopEvent(eventId: string, c: Client = getSupabase()) {
  const { error } = await c.rpc('undo_stop_event', { p_event_id: eventId });
  if (error) raise(error);
  track('arrival_undone');
}

export async function leavingSoon(gateId: string, clientId = newClientId(), c: Client = getSupabase()) {
  const { data, error } = await c.rpc('vendor_leaving_soon', { p_gate_id: gateId, p_client_id: clientId });
  if (error) raise(error);
  return data as { event_id: string };
}

export async function left(gateId: string, clientId = newClientId(), c: Client = getSupabase()) {
  const { error } = await c.rpc('vendor_left', { p_gate_id: gateId, p_client_id: clientId });
  if (error) raise(error);
}

export async function skipStop(stopId: string, c: Client = getSupabase()) {
  const { data, error } = await c.rpc('skip_stop', { p_stop_id: stopId });
  if (error) raise(error);
  track('stop_skipped', { stop_id: stopId, followers: (data as { followers?: number } | null)?.followers ?? 0 });
  return data as { followers: number };
}

export async function unskipStop(stopId: string, c: Client = getSupabase()) {
  const { error } = await c.rpc('unskip_stop', { p_stop_id: stopId });
  if (error) raise(error);
  track('stop_unskipped', { stop_id: stopId });
}

export type VendorStats = { followers: number; followers_week_change: number; alert_opens_today: number; profile_views_week: number; avg_rating: number; rating_count: number };
export async function getStats(c: Client = getSupabase()): Promise<VendorStats> {
  const { data, error } = await c.rpc('my_vendor_stats');
  if (error) raise(error);
  return data as unknown as VendorStats;
}

export async function getFollowerCounts(c: Client = getSupabase()) {
  const { data, error } = await c.rpc('my_follower_counts');
  if (error) raise(error);
  return (data ?? []) as { society_id: string; society_name: string; followers: number }[];
}

export async function eventOpenCount(eventId: string, c: Client = getSupabase()): Promise<number> {
  const { data } = await c.rpc('event_open_count', { p_event_id: eventId });
  return (data as number | null) ?? 0;
}

export async function markVerifiedSeen(c: Client = getSupabase()) {
  await c.rpc('mark_verified_seen');
}

export type MyReview = { id: string; reviewer_name: string; society_name: string | null; stars: number; tags: string[]; text: string | null; vendor_reply: string | null; created_at: string };
export async function getMyReviews(c: Client = getSupabase()): Promise<MyReview[]> {
  const { data: u } = await c.auth.getUser();
  const { data, error } = await c
    .from('v_review_public')
    .select('id, reviewer_name, society_name, stars, tags, text, vendor_reply, created_at')
    .eq('vendor_id', u.user!.id)
    .order('created_at', { ascending: false });
  if (error) raise(error);
  return (data ?? []) as MyReview[];
}

export async function replyReview(reviewId: string, text: string, c: Client = getSupabase()) {
  const { error } = await c.rpc('reply_review', { p_review_id: reviewId, p_text: text });
  if (error) raise(error);
  track('review_replied', { review_id: reviewId });
}

export async function flagReview(reviewId: string, reason: string, c: Client = getSupabase()) {
  const { error } = await c.rpc('flag_review', { p_review_id: reviewId, p_reason: reason });
  if (error) raise(error);
  track('review_flagged', { review_id: reviewId, reason_length: reason.trim().length });
}
