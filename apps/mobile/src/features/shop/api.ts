import type { Category, RequestSlot, ShopHome, ShopSearchItem, ShopVendor } from '@sabzi/shared';
import { getSupabase, type Client } from '../../lib/supabase';
import { raise } from '../../lib/errors';

/** Buyer shop revamp (spec §4): read models for Home, vendor store, search and category pages. */
export const shopKeys = {
  all: ['shop'] as const,
  home: (societyId: string) => ['shop', 'home', societyId] as const,
  vendor: (vendorId: string, societyId: string | null) => ['shop', 'vendor', vendorId, societyId] as const,
  search: (societyId: string, q: string, categoryId: string | null) => ['shop', 'search', societyId, q, categoryId] as const,
  categories: ['shop', 'categories'] as const,
  slots: (vendorId: string, societyId: string) => ['shop', 'slots', vendorId, societyId] as const,
};

export async function shopHome(societyId: string, c: Client = getSupabase()): Promise<ShopHome> {
  const { data, error } = await c.rpc('shop_home', { p_society_id: societyId });
  if (error) raise(error);
  return data as unknown as ShopHome;
}

export async function shopVendor(vendorId: string, societyId: string | null, c: Client = getSupabase()): Promise<ShopVendor> {
  const { data, error } = await c.rpc('shop_vendor', { p_vendor_id: vendorId, p_society_id: societyId ?? undefined });
  if (error) raise(error);
  return data as unknown as ShopVendor;
}

export async function shopSearch(societyId: string, q: string | null, categoryId: string | null, c: Client = getSupabase()): Promise<ShopSearchItem[]> {
  const { data, error } = await c.rpc('shop_search', { p_society_id: societyId, p_q: q ?? undefined, p_category_id: categoryId ?? undefined });
  if (error) raise(error);
  return (data ?? []) as unknown as ShopSearchItem[];
}

export async function categoriesList(c: Client = getSupabase()): Promise<Category[]> {
  const { data, error } = await c.rpc('item_categories_list');
  if (error) raise(error);
  return (data ?? []) as unknown as Category[];
}

/** The vendor's next visits still open for orders (checkout "When"). */
export async function orderSlots(vendorId: string, societyId: string, c: Client = getSupabase()): Promise<(RequestSlot & { slot_end: string })[]> {
  const { data, error } = await c.rpc('order_slots', { p_vendor_id: vendorId, p_society_id: societyId });
  if (error) raise(error);
  return (data ?? []) as unknown as (RequestSlot & { slot_end: string })[];
}
