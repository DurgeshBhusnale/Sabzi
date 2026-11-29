import { addDays, slotWindowLabel, toIstDate, type ShopItem, type VendorRail } from '@sabzi/shared';
import { en } from '../../i18n/en';

/**
 * Buyer shop (spec §4.2–4.8): pure rules for the screens, kept here so they are easy to test.
 */

// ---------------------------------------------------------------- filters (spec §4.2 item 7)
export const SHOP_FILTERS = ['delivery', 'rating4', 'under30'] as const;
export type ShopFilter = (typeof SHOP_FILTERS)[number];
export const SHOP_FILTER_LABELS: Record<ShopFilter, string> = {
  delivery: en.shop.filterDelivery,
  rating4: en.shop.filterRating,
  under30: en.shop.filterUnder30,
};
export const UNDER_PRICE = 30;
export const MIN_RATING = 4;

const ratingOk = (avg: number, count: number) => count > 0 && Number(avg) >= MIN_RATING;

/** Home vendor cards: vendor filters drop vendors; "Under ₹30" also narrows each rail to cheap items. */
export function filterVendors(vendors: VendorRail[], filters: ReadonlySet<ShopFilter>): VendorRail[] {
  const out: VendorRail[] = [];
  for (const v of vendors) {
    if (filters.has('delivery') && !v.delivery_available) continue;
    if (filters.has('rating4') && !ratingOk(v.avg_rating, v.rating_count)) continue;
    if (filters.has('under30')) {
      const items = (v.menu?.items ?? []).filter((i) => Number(i.price) <= UNDER_PRICE);
      if (!items.length || !v.menu) continue;
      out.push({ ...v, menu: { ...v.menu, items } });
      continue;
    }
    out.push(v);
  }
  return out;
}

/** Category and search grids: the same chips applied per item. */
export function filterItems<T extends ShopItem & { delivery_available: boolean; avg_rating: number; rating_count?: number }>(items: T[], filters: ReadonlySet<ShopFilter>): T[] {
  return items.filter(
    (i) =>
      (!filters.has('delivery') || i.delivery_available) &&
      (!filters.has('rating4') || ratingOk(i.avg_rating, i.rating_count ?? 1)) &&
      (!filters.has('under30') || Number(i.price) <= UNDER_PRICE),
  );
}

export function toggleFilter(filters: ReadonlySet<ShopFilter>, f: ShopFilter): Set<ShopFilter> {
  const next = new Set(filters);
  if (next.has(f)) next.delete(f);
  else next.add(f);
  return next;
}

// ---------------------------------------------------------------- visit text
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const weekdayOf = (isoDate: string) => new Date(`${isoDate}T00:00:00Z`).getUTCDay();

/** "8:00–8:45 AM" → "8–8:45 AM"; "6:00–8:00 PM" → "6–8 PM" */
export const compactWindow = (w: string) => w.replace(/:00/g, '');

/** "Today 6–8 PM", "Tomorrow 7–9 AM", "Sat 7–9 AM" */
export function visitText(v: { date: string; slot_start: string; slot_end: string }, now: Date = new Date()): string {
  const today = toIstDate(now);
  const day = v.date === today ? 'Today' : v.date === addDays(today, 1) ? 'Tomorrow' : WEEKDAYS_SHORT[weekdayOf(v.date)]!;
  return `${day} ${compactWindow(slotWindowLabel(v.slot_start, v.slot_end))}`;
}

/**
 * Next-visit line on vendor cards and the store header (spec §4.2 item 8):
 * at the gate → "At the gate now"; a visit later today; skipped today → "Not coming today"; else the next visit.
 */
export function nextVisitLine(
  v: Pick<VendorRail, 'today' | 'next_visit'>,
  now: Date = new Date(),
): { text: string; tone: 'live' | 'normal' | 'muted' } {
  const st = v.today?.status;
  if (st === 'at_gate' || st === 'leaving_soon') return { text: en.shop.atGateNow, tone: 'live' };
  const today = toIstDate(now);
  if (v.next_visit && v.next_visit.date === today) return { text: visitText(v.next_visit, now), tone: 'normal' };
  if (st === 'not_coming') return { text: en.shop.notComingToday, tone: 'muted' };
  if (v.next_visit) return { text: visitText(v.next_visit, now), tone: 'normal' };
  return { text: en.shop.noVisitSoon, tone: 'muted' };
}

/** "Mon" for "Prices from Mon" when the menu is not today's (spec §5.2). */
export const menuWeekday = (isoDate: string) => WEEKDAYS_SHORT[weekdayOf(isoDate)]!;
export const weekdayLong = (isoDate: string) => WEEKDAYS_LONG[weekdayOf(isoDate)]!;

export const ratingShort = (avg: number, count: number) => (count > 0 ? `${Number(avg).toFixed(1)} ★` : en.shop.newVendor);
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

// ---------------------------------------------------------------- checkout
/** Sold-out-today items block today's visits only (spec §5.3). */
export function soldOutBlocksSlot(slotDate: string, soldOutNames: string[], now: Date = new Date()): boolean {
  return soldOutNames.length > 0 && slotDate === toIstDate(now);
}

/** Picks the selected slot: the chosen one if still offered and allowed, else the first allowed one. */
export function pickSlot<S extends { stop_id: string; date: string }>(slots: S[], chosenKey: string | null, allowed: (s: S) => boolean): S | null {
  const chosen = slots.find((s) => slotKey(s) === chosenKey && allowed(s));
  return chosen ?? slots.find(allowed) ?? null;
}
export const slotKey = (s: { stop_id: string; date: string }) => `${s.stop_id}|${s.date}`;

/**
 * One idempotency key per cart submit: the same cart (same `updatedAt`) reuses the key on retries, so a retried
 * place_order returns the same order; any cart change starts a new key.
 */
export function clientIdFor(prev: { cartKey: string; id: string } | null, cartKey: string, make: () => string): { cartKey: string; id: string } {
  if (prev && prev.cartKey === cartKey) return prev;
  return { cartKey, id: make() };
}

// ---------------------------------------------------------------- recent searches
export const RECENT_SEARCHES_KEY = 'sabzi.shop.recentSearches.v1';
export const RECENT_MAX = 6;

export function pushRecent(list: string[], q: string): string[] {
  const term = q.trim();
  if (term.length < 2) return list;
  return [term, ...list.filter((x) => x.toLowerCase() !== term.toLowerCase())].slice(0, RECENT_MAX);
}

export function parseRecent(raw: string | null): string[] {
  try {
    const v = JSON.parse(raw ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------- category art
/** Produce picture used when a category has no uploaded image. */
export const CATEGORY_FALLBACK_ART: Record<string, string> = {
  vegetables: 'Tomato',
  'leafy-greens': 'Palak (spinach)',
  fruits: 'Apple',
  exotic: 'Capsicum',
  'sprouts-healthy': 'Green peas',
  'herbs-others': 'Coriander',
};
