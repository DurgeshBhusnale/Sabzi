'use client';
import { toE164, vendorProfileSchema, type VendorProfileInput } from '@sabzi/shared/schemas';
import type { VendorOrder } from '@sabzi/shared/orders';
import { sb } from '../supabase';
import { resetWebAnalytics, track } from '../analytics';
import { rpcEvent } from './events';
import type { StopRow } from './today';
import type { VendorItem } from '@sabzi/shared/catalogue';
import type { ProductInput } from '@sabzi/shared/schemas';
import type { WeekStop } from '../../components/vendor/StopsView';
import type { MyReview } from '../../components/vendor/ReviewsView';
import type { NotifyPrefs } from '../../components/vendor/ProfileView';

/**
 * Vendor web portal data calls. Same RPCs and tables as the vendor app (`apps/mobile/src/features/vendor/api.ts`);
 * rights come from the vendor's own session and RLS. Errors are thrown with the database's code as the message.
 */
const fail = (e: { message: string } | null) => {
  if (e) throw new Error(e.message);
};
export async function call<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await (sb().rpc as unknown as (n: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>)(name, args);
  fail(error);
  const ev = rpcEvent(name, args, data);
  if (ev) track(ev[0], ev[1]);
  return data as T;
}

// ---------------------------------------------------------------- account
export type MyAccount = { user_id: string; role: 'buyer' | 'vendor' | 'admin' | null; name: string | null; phone_last4: string | null; has_phone?: boolean; email: string | null; email_verified: boolean; pending_email: string | null };
export type MyVendor = {
  user_id: string; display_name: string; photo_path: string | null; vehicle: 'tempo' | 'thela'; vehicle_no: string | null; pmc_vendor_id: string | null; pmc_doc_path: string | null;
  delivery_available: boolean; allow_calls: boolean; status: 'pending' | 'needs_info' | 'verified' | 'rejected' | 'suspended'; status_reason: string | null; code: string; orders_paused_on: string | null;
};

export const getMyAccount = () => call<MyAccount | null>('my_account');
export async function getMyVendor(): Promise<MyVendor | null> {
  const { data, error } = await sb().from('vendors').select('*').maybeSingle();
  fail(error);
  return (data as MyVendor | null) ?? null;
}

/** Supabase auth's machine code for a failure (e.g. "otp_expired"); never the message, which can echo input. */
const authCode = (e: unknown) => (e && typeof e === 'object' && 'code' in e && typeof e.code === 'string' ? e.code : 'unknown');

export const callbackUrl = (origin: string) => `${origin}/vendor/auth/callback`;
export async function googleSignIn(origin: string = window.location.origin): Promise<void> {
  track('sign_in_started', { method: 'google' });
  const { error } = await sb().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: callbackUrl(origin) } });
  if (error) track('sign_in_failed', { method: 'google', step: 'google', reason_code: authCode(error) });
  fail(error);
}
export async function sendEmailCode(email: string): Promise<void> {
  const { error } = await sb().auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: true } });
  track(error ? 'sign_in_failed' : 'email_code_sent', error ? { method: 'email', step: 'send', reason_code: authCode(error) } : { mode: 'any' });
  fail(error);
}
export async function verifyEmailCode(email: string, token: string): Promise<void> {
  const { error } = await sb().auth.verifyOtp({ email: email.trim().toLowerCase(), token, type: 'email' });
  track(error ? 'sign_in_failed' : 'signed_in', error ? { method: 'email', step: 'verify', reason_code: authCode(error) } : { method: 'email' });
  fail(error);
}
export async function signOut(): Promise<void> {
  track('signed_out');
  await sb().auth.signOut();
  resetWebAnalytics();
}

/** Sign-up: the account becomes a vendor account (once), then name + mobile number like the app. */
export async function becomeVendor(name: string, localPhone: string): Promise<void> {
  await call('set_role', { p_role: 'vendor' });
  await call('complete_profile_with_phone', { p_name: name.trim(), p_phone: toE164(localPhone) });
}

/** Business details (V-01). Status, code and verification are server-owned. */
export async function saveVendorProfile(uid: string, input: VendorProfileInput & { pmc_doc_path?: string | null; photo_path?: string | null }, exists: boolean): Promise<void> {
  const p = vendorProfileSchema.parse(input);
  const row = {
    display_name: p.display_name, vehicle: p.vehicle, vehicle_no: p.vehicle_no || null, pmc_vendor_id: p.pmc_vendor_id || null,
    delivery_available: p.delivery_available, allow_calls: p.allow_calls,
    ...(input.pmc_doc_path !== undefined ? { pmc_doc_path: input.pmc_doc_path } : {}),
    ...(input.photo_path !== undefined ? { photo_path: input.photo_path } : {}),
  };
  const { error } = exists ? await sb().from('vendors').update(row).eq('user_id', uid) : await sb().from('vendors').insert({ user_id: uid, ...row });
  fail(error);
  track('vendor_profile_saved', {
    is_new: !exists, vehicle: p.vehicle, has_vehicle_no: !!p.vehicle_no, has_pmc_id: !!p.pmc_vendor_id,
    delivery_available: p.delivery_available, allow_calls: p.allow_calls, has_photo: !!input.photo_path, has_pmc_doc: !!input.pmc_doc_path,
  });
}

/** Uploads a file to `<bucket>/<uid>/<name>-<time>.<ext>` and returns the path. */
const UPLOAD_LIMITS = { 'pmc-docs': 5 * 1024 * 1024, 'vendor-photos': 2 * 1024 * 1024, 'item-images': 1024 * 1024 } as const;
const UPLOAD_TYPES = { 'pmc-docs': ['image/jpeg', 'image/png', 'application/pdf'], 'vendor-photos': ['image/jpeg', 'image/png', 'image/webp'], 'item-images': ['image/jpeg', 'image/png', 'image/webp'] } as const;

/** Same limits as the storage buckets, checked before uploading so the vendor gets a clear message. */
export function checkUpload(bucket: keyof typeof UPLOAD_LIMITS, file: Pick<File, 'size' | 'type'>): 'file_too_large' | 'file_type' | null {
  if (!(UPLOAD_TYPES[bucket] as readonly string[]).includes(file.type)) return 'file_type';
  if (file.size > UPLOAD_LIMITS[bucket]) return 'file_too_large';
  return null;
}

export async function uploadFile(bucket: 'pmc-docs' | 'vendor-photos' | 'item-images', uid: string, name: string, file: File): Promise<string> {
  const bad = checkUpload(bucket, file);
  if (bad) throw new Error(bucket === 'item-images' && bad === 'file_too_large' ? 'file_too_large_1mb' : bad === 'file_too_large' ? `file_too_large_${UPLOAD_LIMITS[bucket] / 1048576}mb` : 'file_type');
  const ext = (file.name.split('.').pop() ?? 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const path = `${uid}/${name}-${Date.now()}.${ext}`;
  const { error } = await sb().storage.from(bucket).upload(path, file, { upsert: true, contentType: file.type || 'image/jpeg' });
  fail(error);
  return path;
}
export const publicImage = (bucket: 'vendor-photos' | 'stock-photos' | 'item-images', path: string | null | undefined) =>
  path ? sb().storage.from(bucket).getPublicUrl(path).data.publicUrl : null;

// ---------------------------------------------------------------- Today, stats, orders
export type VendorStats = { followers: number; followers_week_change: number; alert_opens_today: number; profile_views_week: number; avg_rating: number; rating_count: number };
export const getStopsToday = async () => (await call<StopRow[] | null>('my_stops_today')) ?? [];
export const getStats = () => call<VendorStats>('my_vendor_stats');
export const vendorOrders = async (range: { from?: string; to?: string } = {}) => (await call<VendorOrder[] | null>('vendor_orders', { p_from: range.from ?? null, p_to: range.to ?? null })) ?? [];

/** Every published menu is readable (buyers need them), so filter to this vendor's own row. */
export async function isMenuPublishedToday(uid: string, today: string): Promise<boolean> {
  const { data, error } = await sb().from('daily_menus').select('published_at').eq('vendor_id', uid).eq('date', today).not('published_at', 'is', null).maybeSingle();
  fail(error);
  return !!data;
}

export const answerOrder = (id: string, action: 'accept' | 'reject' | 'reprice', note?: string, prices?: { item_id: string; price: number }[]) =>
  call<{ status: string }>('answer_order', { p_order_id: id, p_action: action, p_note: note ?? null, p_prices: prices ?? null });
export const markOrders = (ids: string[], outcome: 'delivered' | 'not_delivered' | 'reset', opts: { reason?: string; finalAmount?: number } = {}) =>
  call<number>('mark_order_delivery', { p_order_ids: ids, p_outcome: outcome, p_reason: opts.reason ?? null, p_final_amount: opts.finalAmount ?? null });
export const setOrdersPaused = (paused: boolean) => call('set_orders_paused', { p_paused: paused });

// ---------------------------------------------------------------- Today's menu and the evening deal
export type MenuData = { id: string; date: string; published_at: string | null; updated_at: string; stock_photo_path: string | null; lines: (import('./menu').MenuLine & { name: string })[] };
const MENU_SELECT = 'id, date, published_at, updated_at, stock_photo_path, menu_items(item_id, price, unit, is_sold_out, deal_price, sort, items(name, category_id))';
type MenuRowDb = { id: string; date: string; published_at: string | null; updated_at: string; stock_photo_path: string | null; menu_items: { item_id: string; price: number; unit: import('@sabzi/shared/constants').PriceUnit; is_sold_out: boolean; deal_price: number | null; sort: number; items: { name: string; category_id: string | null } }[] };
const toMenu = (d: MenuRowDb | null): MenuData | null =>
  d && {
    id: d.id, date: d.date, published_at: d.published_at, updated_at: d.updated_at, stock_photo_path: d.stock_photo_path,
    lines: [...d.menu_items].sort((a, b) => a.sort - b.sort).map((m) => ({ itemId: m.item_id, price: Number(m.price), unit: m.unit, soldOut: m.is_sold_out, dealPrice: m.deal_price == null ? null : Number(m.deal_price), name: m.items.name, categoryId: m.items.category_id })),
  };
export async function getMenu(uid: string, date: string): Promise<MenuData | null> {
  const { data, error } = await sb().from('daily_menus').select(MENU_SELECT).eq('vendor_id', uid).eq('date', date).maybeSingle();
  fail(error);
  return toMenu(data as unknown as MenuRowDb | null);
}
export async function getLastMenu(uid: string, today: string): Promise<MenuData | null> {
  const { data, error } = await sb().from('daily_menus').select(MENU_SELECT).eq('vendor_id', uid).lt('date', today).not('published_at', 'is', null).order('date', { ascending: false }).limit(1).maybeSingle();
  fail(error);
  return toMenu(data as unknown as MenuRowDb | null);
}
export async function getUsualDaily(): Promise<import('./menu').UsualDaily[]> {
  const { data, error } = await sb().from('vendor_items').select('sort, price, items(id, name, default_unit, category_id, is_custom, archived_at)').order('sort');
  fail(error);
  type R = { price: number | null; items: { id: string; name: string; default_unit: import('@sabzi/shared/constants').PriceUnit; category_id: string | null; is_custom: boolean; archived_at: string | null } | null };
  return ((data ?? []) as unknown as R[]).flatMap((r) => (r.items && !r.items.is_custom && !r.items.archived_at ? [{ itemId: r.items.id, name: r.items.name, unit: r.items.default_unit, categoryId: r.items.category_id, defaultPrice: r.price == null ? null : Number(r.price) }] : []));
}
export const getCategories = async () => (await call<import('@sabzi/shared/orders').Category[] | null>('item_categories_list')) ?? [];
const cid = () => crypto.randomUUID();
export const publishMenu = (date: string, items: { item_id: string; price: number; unit: string }[]) => call<{ menu_id: string; items: number; followers: number }>('publish_menu', { p_date: date, p_items: items, p_client_id: cid() });
export const setSoldOut = (itemId: string, soldOut: boolean) => call('set_sold_out', { p_item_id: itemId, p_sold_out: soldOut, p_client_id: cid() });
export const myDealToday = async () => (await call<{ sent_at: string; followers: number } | null>('my_deal_today').catch(() => null)) ?? null;
export const sendDeal = (items: { item_id: string; deal_price: number }[]) => call<{ deal_id: string; followers: number }>('send_deal', { p_items: items, p_client_id: cid() });

// ---------------------------------------------------------------- My items
const num = (v: unknown) => (v == null ? null : Number(v));
export const getMyItems = async () => ((await call<VendorItem[] | null>('my_items')) ?? []).map((i) => ({ ...i, price: num(i.price), today_price: num(i.today_price) }));
export async function setItemPrice(itemId: string, price: number | null) {
  const { error } = await sb().from('vendor_items').update({ price }).eq('item_id', itemId);
  fail(error);
  track('item_price_set', { item_id: itemId, has_price: price != null, price });
}
export async function setProductPaused(itemId: string, paused: boolean) {
  const { error } = await sb().from('vendor_items').update({ paused }).eq('item_id', itemId);
  fail(error);
  track('own_product_paused', { item_id: itemId, paused });
}
export const removeMyItem = (itemId: string) => call<'removed' | 'deleted' | 'archived'>('remove_my_item', { p_item_id: itemId });
export const saveProduct = (existingId: string | null, p: ProductInput, imagePath: string | null) =>
  existingId
    ? call('update_my_product', { p_item_id: existingId, p_name: p.name, p_category_id: p.category_id, p_unit: p.default_unit, p_price: p.price, p_description: p.description ?? null, p_image_path: imagePath })
    : call('add_my_product', { p_name: p.name, p_category_id: p.category_id, p_unit: p.default_unit, p_price: p.price, p_description: p.description ?? null, p_image_path: imagePath });
export async function listMasterItems(): Promise<{ id: string; name: string }[]> {
  const { data, error } = await sb().from('items').select('id, name').eq('is_custom', false).eq('approved', true).is('archived_at', null).order('name');
  fail(error);
  return (data ?? []) as { id: string; name: string }[];
}
export const setUsualItems = (ids: string[]) => call('set_usual_items', { p_item_ids: ids });

// ---------------------------------------------------------------- Stops and reviews
export const getStopsWeek = async () => (await call<WeekStop[] | null>('my_stops_week')) ?? [];
export const skipStop = async (id: string) => { await call('skip_stop', { p_stop_id: id }); };
export const unskipStop = async (id: string) => { await call('unskip_stop', { p_stop_id: id }); };
export async function getMyReviews(uid: string): Promise<MyReview[]> {
  const { data, error } = await sb().from('v_review_public').select('id, reviewer_name, society_name, stars, tags, text, vendor_reply, created_at').eq('vendor_id', uid).order('created_at', { ascending: false });
  fail(error);
  return (data ?? []) as MyReview[];
}
export const replyReview = async (id: string, text: string) => { await call('reply_review', { p_review_id: id, p_text: text }); };
export const flagReview = async (id: string, reason: string) => { await call('flag_review', { p_review_id: id, p_reason: reason }); };

// ---------------------------------------------------------------- Profile
export async function saveName(uid: string, name: string) {
  const { error } = await sb().from('profiles').update({ name: name.trim() }).eq('user_id', uid);
  fail(error);
}
export const setMyPhone = async (local: string) => { await call('set_my_phone', { p_phone: toE164(local) }); };
export async function requestEmailChange(email: string) {
  const { error } = await sb().auth.updateUser({ email });
  if (error) throw new Error(/already/i.test(error.message) ? 'email_taken' : error.message);
}
export async function verifyEmailChange(email: string, token: string) {
  const { error } = await sb().auth.verifyOtp({ email, token, type: 'email_change' });
  if (error) throw new Error('otp_invalid');
}
export async function getNotifyPrefs(uid: string): Promise<NotifyPrefs | null> {
  const { data } = await sb().from('profiles').select('notify_prefs').eq('user_id', uid).maybeSingle();
  return ((data as { notify_prefs?: NotifyPrefs } | null)?.notify_prefs as NotifyPrefs) ?? null;
}
export const setNotifyPref = async (key: keyof NotifyPrefs, value: boolean) => { await call('set_notify_pref', { p_key: key, p_value: value }); };
/** Same as the app: files under "<uid>/" first (best effort), then the account, then sign out. */
export async function deleteMyAccount(uid: string) {
  for (const bucket of ['vendor-photos', 'stock-photos', 'pmc-docs', 'report-photos', 'item-images']) {
    try {
      const { data } = await sb().storage.from(bucket).list(uid, { limit: 1000 });
      const paths = (data ?? []).filter((f) => f.name).map((f) => `${uid}/${f.name}`);
      if (paths.length) await sb().storage.from(bucket).remove(paths);
    } catch {
      // keep going: the account delete matters more than one bucket
    }
  }
  await call('delete_my_account');
  await sb().auth.signOut({ scope: 'local' });
  resetWebAnalytics();
}
