import type { PriceUnit } from './constants.ts';
import type { MissReason } from './visits.ts';

/**
 * Buyer shop revamp (docs/superpowers/specs/2026-11-29-buyer-shop-revamp-design.md):
 * types for the shop read models and orders (JSON returned by the RPCs), plus quantity and money rules
 * shared by the app, the admin panel and tests. The database enforces the same rules (order_qty_ok).
 */

// ---------------------------------------------------------------- shop
export type Category = { id: string; name: string; slug: string; image_path: string | null; sort: number };

export type ShopItem = {
  item_id: string;
  name: string;
  image_path: string | null;
  category_id: string;
  description: string | null;
  price: number;
  unit: PriceUnit;
  /** Sold out today (only ever true on today's menu). Can still be ordered for a later day's visit. */
  sold_out: boolean;
  /** Evening deal price, today only. Display-only: orders always use `price` (spec §5.7). */
  deal_price: number | null;
  /** Daily item from today's (or the last) menu, or the vendor's own product at its standing price. */
  kind?: 'daily' | 'own';
};

/** Menu fields are null when the vendor sells only own products and has never published a daily menu. */
export type ShopMenu = {
  menu_id: string | null;
  date: string | null;
  /** false when the vendor has not published today and his last menu is shown ("Prices from Mon"). */
  is_today: boolean;
  published_at: string | null;
  updated_at: string | null;
  stock_photo_path: string | null;
  items: ShopItem[];
};

export type LiveStatus = 'expected' | 'at_gate' | 'leaving_soon' | 'left' | 'not_coming';

export type VendorToday = {
  vendor_id: string;
  stop_id: string;
  gate_id: string;
  gate_name: string;
  window_start: string;
  window_end: string;
  status: LiveStatus;
  status_at: string | null;
  is_following: boolean;
};

export type NextVisit = { stop_id: string; gate_name: string; date: string; slot_start: string; slot_end: string };

export type VendorRail = {
  vendor_id: string;
  display_name: string;
  photo_path: string | null;
  vehicle: 'tempo' | 'thela' | null;
  delivery_available: boolean;
  avg_rating: number;
  rating_count: number;
  /** Vendor switched "Not taking orders today" on. */
  orders_paused?: boolean;
  today: VendorToday | null;
  next_visit: NextVisit | null;
  menu: ShopMenu | null;
  category_ids: string[];
};

export type ShopDealItem = ShopItem & { vendor_id: string; vendor_name: string; avg_rating: number; delivery_available: boolean };

export type ShopHome = {
  society_id: string;
  categories: Category[];
  live: { vendor_id: string; display_name: string; gate_name: string; status: 'at_gate' | 'leaving_soon'; since: string | null }[];
  deals: ShopDealItem[];
  vendors: VendorRail[];
};

export type ShopSearchItem = ShopItem & {
  vendor_id: string;
  vendor_name: string;
  avg_rating: number;
  rating_count: number;
  delivery_available: boolean;
};

/** shop_vendor: the existing vendor_page payload plus the shop fields. */
export type ShopVendor =
  | { available: false }
  | {
      available: true;
      vendor: {
        id: string;
        display_name: string;
        photo_path: string | null;
        vehicle: 'tempo' | 'thela' | null;
        delivery_available: boolean;
        allow_calls: boolean;
        code: string;
        verified_at: string | null;
        avg_rating: number;
        rating_count: number;
        tag_counts: Record<string, number>;
      };
      today: VendorToday | null;
      stops: { stop_id: string; society_id: string; society_name: string; gate_id: string; gate_name: string; days_of_week: number[]; window_start: string; window_end: string; skipped_today: boolean }[];
      reviews: unknown[];
      following: { society_id: string; notify_arrival: boolean; notify_deals: boolean; notify_requests: boolean }[];
      shop_menu: ShopMenu | null;
      orders_paused?: boolean;
      next_visit: NextVisit | null;
      serves_society: boolean;
    };

// ---------------------------------------------------------------- addresses
export const ADDRESS_LABELS = ['home', 'parents', 'other'] as const;
export type AddressLabel = (typeof ADDRESS_LABELS)[number];
export const ADDRESS_LABEL_NAMES: Record<AddressLabel, string> = { home: 'Home', parents: 'Parents', other: 'Other' };

export type Address = {
  society_id: string;
  society_name: string;
  area: string;
  address: string | null;
  label: AddressLabel | null;
  tower: string | null;
  flat_no: string | null;
  is_primary: boolean;
  served: boolean;
};

/** "B-304, Green Park Residency" or just the society name when there is no flat yet. */
export function addressLine(a: Pick<Address, 'tower' | 'flat_no' | 'society_name'>): string {
  const flat = [a.tower, a.flat_no].filter(Boolean).join('-');
  return flat ? `${flat}, ${a.society_name}` : a.society_name;
}

// ---------------------------------------------------------------- orders
export type OrderStatus = 'placed' | 'price_changed' | 'confirmed' | 'rejected' | 'cancelled' | 'expired' | 'delivered' | 'not_delivered';
export type Fulfilment = 'pickup' | 'door';

export type OrderLine = {
  item_id: string;
  name: string;
  image_path: string | null;
  unit: PriceUnit;
  qty: number;
  unit_price: number;
  /** Set when the vendor changed this line's price. */
  vendor_price: number | null;
  line_total: number;
};

export type OrderSummary = {
  id: string;
  number: string;
  status: OrderStatus;
  vendor_id: string;
  vendor_name: string;
  vendor_photo_path: string | null;
  society_id: string;
  society_name: string;
  gate_name: string | null;
  fulfilment: Fulfilment;
  slot_date: string;
  slot_start: string;
  slot_end: string;
  cutoff_at: string;
  total: number;
  final_amount: number | null;
  vendor_note: string | null;
  buyer_note: string | null;
  created_at: string;
  delivered_at: string | null;
  missed_reason: MissReason | null;
  buyer_disputed_at: string | null;
  last_actor: 'buyer' | 'vendor' | 'system';
  lines: OrderLine[];
};

export type OrderDetail = OrderSummary & {
  address: { label: AddressLabel | null; tower: string | null; flat_no: string | null };
  answered_at: string | null;
  confirmed_at: string | null;
  closed_at: string | null;
  buyer_name: string;
  vendor_delivery_available: boolean;
};

export type VendorOrder = {
  id: string;
  number: string;
  status: OrderStatus;
  buyer_name: string;
  /** Stable per buyer and vendor; never the buyer's id. */
  buyer_ref: string;
  society_id: string;
  society_name: string;
  stop_id: string | null;
  gate_name: string | null;
  fulfilment: Fulfilment;
  address: { label: AddressLabel | null; tower: string | null; flat_no: string | null };
  slot_date: string;
  slot_start: string;
  slot_end: string;
  cutoff_at: string;
  buyer_note: string | null;
  vendor_note: string | null;
  total: number;
  final_amount: number | null;
  created_at: string;
  answered_at: string | null;
  delivered_at: string | null;
  missed_reason: MissReason | null;
  last_actor: 'buyer' | 'vendor' | 'system';
  lines: OrderLine[];
  /** When marking closes (end of the next day, or 24 h after an undo). */
  mark_until?: string | null;
  /** Marked orders: when "Not yet delivered" / undo closes (24 h after marking). */
  undo_until?: string | null;
};

export type AdminOrder = OrderSummary & { buyer_name: string };

export const ORDER_LIMITS = { maxOpenOrders: 5, maxLines: 30, noteMaxChars: 140, kgStep: 0.25, kgMax: 20, countMax: 50 } as const;

/** Orders tab filters (spec §4.10). Rejected also covers cancelled and expired. */
export const ORDER_FILTERS = ['all', 'waiting', 'confirmed', 'delivered', 'rejected'] as const;
export type OrderFilter = (typeof ORDER_FILTERS)[number];
export const ORDER_FILTER_LABELS: Record<OrderFilter, string> = {
  all: 'All',
  waiting: 'Waiting',
  confirmed: 'Confirmed',
  delivered: 'Delivered',
  rejected: 'Rejected',
};

export function orderFilterOf(status: OrderStatus): Exclude<OrderFilter, 'all'> {
  switch (status) {
    case 'placed':
    case 'price_changed':
      return 'waiting';
    case 'confirmed':
      return 'confirmed';
    case 'delivered':
    case 'not_delivered':
      return 'delivered';
    default:
      return 'rejected';
  }
}

export function matchesOrderFilter(status: OrderStatus, f: OrderFilter): boolean {
  return f === 'all' || orderFilterOf(status) === f;
}

/** Buyer-facing status chip text. */
export function orderStatusLabel(status: OrderStatus, vendorFirstName = 'Vendor'): string {
  switch (status) {
    case 'placed':
      return `Waiting for ${vendorFirstName}`;
    case 'price_changed':
      return 'New price: please review';
    case 'confirmed':
      return 'Confirmed';
    case 'rejected':
      return 'Rejected';
    case 'cancelled':
      return 'Cancelled';
    case 'expired':
      return 'Expired';
    case 'delivered':
      return 'Delivered';
    case 'not_delivered':
      return 'Not delivered';
  }
}

/** Waiting orders can be cancelled until the visit starts; confirmed ones until the order cutoff (spec §5.1). */
export function canBuyerCancel(o: Pick<OrderSummary, 'status' | 'slot_start' | 'cutoff_at'>, now: Date = new Date()): boolean {
  if (o.status === 'placed' || o.status === 'price_changed') return Date.parse(o.slot_start) > now.getTime();
  if (o.status === 'confirmed') return Date.parse(o.cutoff_at) > now.getTime();
  return false;
}

/** "I didn't get it" is open for 24 h after a Delivered mark. */
export function canDisputeOrder(o: Pick<OrderSummary, 'status' | 'delivered_at' | 'buyer_disputed_at'>, now: Date = new Date()): boolean {
  return o.status === 'delivered' && !o.buyer_disputed_at && !!o.delivered_at && now.getTime() - Date.parse(o.delivered_at) < 24 * 3600 * 1000;
}

/** Order lines that the vendor priced higher than the listed price. */
export const raisedLines = (lines: OrderLine[]) => lines.filter((l) => l.vendor_price != null && l.vendor_price > l.unit_price);

// ---------------------------------------------------------------- quantities and money (spec §5.4)
const isWeight = (u: PriceUnit) => u === 'kg';

/** Stepper step: 250 g for kg-priced items, one unit otherwise. */
export const qtyStep = (u: PriceUnit) => (isWeight(u) ? ORDER_LIMITS.kgStep : 1);
export const qtyMin = (u: PriceUnit) => (isWeight(u) ? ORDER_LIMITS.kgStep : 1);
export const qtyMax = (u: PriceUnit) => (isWeight(u) ? ORDER_LIMITS.kgMax : ORDER_LIMITS.countMax);
/** First quantity when ADD is tapped: 500 g for kg items, 1 otherwise. */
export const qtyDefault = (u: PriceUnit) => (isWeight(u) ? 0.5 : 1);

export function isValidQty(u: PriceUnit, qty: number): boolean {
  if (!Number.isFinite(qty)) return false;
  if (isWeight(u)) return qty >= ORDER_LIMITS.kgStep && qty <= ORDER_LIMITS.kgMax && Math.abs(qty * 4 - Math.round(qty * 4)) < 1e-9;
  return Number.isInteger(qty) && qty >= 1 && qty <= ORDER_LIMITS.countMax;
}

/** Next stepper value, clamped; returns 0 when stepping below the minimum (the line is removed). */
export function stepQty(u: PriceUnit, qty: number, dir: 1 | -1): number {
  const next = Math.round((qty + dir * qtyStep(u)) * 100) / 100;
  if (next < qtyMin(u)) return 0;
  return Math.min(next, qtyMax(u));
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** "500 g", "1.5 kg", "2 × 500 g", "3 bunches", "1 pack". */
export function formatQty(qty: number, u: PriceUnit): string {
  switch (u) {
    case 'kg':
      return qty < 1 ? `${Math.round(qty * 1000)} g` : `${+qty.toFixed(2)} kg`;
    case 'g500':
      return qty === 1 ? '500 g' : `${qty} × 500 g`;
    case 'g250':
      return qty === 1 ? '250 g' : `${qty} × 250 g`;
    case 'bunch':
      return `${qty} ${plural(qty, 'bunch', 'bunches')}`;
    case 'piece':
      return `${qty} ${plural(qty, 'piece', 'pieces')}`;
    case 'pack':
      return `${qty} ${plural(qty, 'pack', 'packs')}`;
    case 'box':
      return `${qty} ${plural(qty, 'box', 'boxes')}`;
  }
}

/** Price × quantity in units, rounded to the rupee (same as the database). */
export const lineTotal = (price: number, qty: number) => Math.round(price * qty + 1e-9);

export const orderTotal = (lines: { price: number; qty: number }[]) => lines.reduce((n, l) => n + lineTotal(l.price, l.qty), 0);

/** Weighed items make the final amount approximate (spec §4.8). */
export const hasWeighedItems = (lines: { unit: PriceUnit }[]) => lines.some((l) => l.unit === 'kg' || l.unit === 'g500' || l.unit === 'g250');
