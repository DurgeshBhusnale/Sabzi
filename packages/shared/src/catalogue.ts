import type { PriceUnit } from './constants.ts';

/**
 * Vendor catalogue (docs/superpowers/specs/2026-11-29-vendor-catalogue-admin-360-design.md).
 *
 * Daily items come from Pheri's list (vegetables, fruits) and are priced every day on the menu; `price` is
 * an optional default that fills the menu editor. Own products belong to one vendor and sell at their
 * standing `price` once the team approves them; the vendor can pause or remove them.
 */
export type ItemKind = 'daily' | 'own';
export type ReviewStatus = 'pending' | 'approved' | 'rejected';

/** One row of my_items() / admin_vendor_items(). */
export type VendorItem = {
  item_id: string;
  name: string;
  kind: ItemKind;
  category_id: string | null;
  category_name: string | null;
  unit: PriceUnit;
  description: string | null;
  image_path: string | null;
  price: number | null;
  paused: boolean;
  review_status: ReviewStatus;
  review_reason: string | null;
  hidden_reason: string | null;
  hidden_at: string | null;
  /** Price on today's published menu (daily items). */
  today_price: number | null;
  sort: number;
  live: boolean;
};

export type ItemState = 'hidden' | 'rejected' | 'pending' | 'paused' | 'no_price' | 'live' | 'on_menu' | 'off_menu';

/** What the vendor (and admin) sees on an item's status chip, most important first. */
export function itemState(i: Pick<VendorItem, 'kind' | 'hidden_reason' | 'review_status' | 'paused' | 'price' | 'today_price'>): ItemState {
  if (i.hidden_reason) return 'hidden';
  if (i.kind === 'daily') return i.today_price != null ? 'on_menu' : 'off_menu';
  if (i.review_status === 'rejected') return 'rejected';
  if (i.review_status === 'pending') return 'pending';
  if (i.paused) return 'paused';
  if (i.price == null) return 'no_price';
  return 'live';
}

export const ITEM_STATE_LABELS: Record<ItemState, string> = {
  hidden: 'Hidden by Pheri team',
  rejected: 'Not approved',
  pending: 'Waiting for approval',
  paused: 'Paused',
  no_price: 'Add a price',
  live: 'Live',
  on_menu: "On today's menu",
  off_menu: "Not on today's menu",
};

export type ItemStateTone = 'green' | 'amber' | 'red' | 'neutral';
export const ITEM_STATE_TONE: Record<ItemState, ItemStateTone> = {
  hidden: 'red',
  rejected: 'red',
  pending: 'amber',
  paused: 'neutral',
  no_price: 'amber',
  live: 'green',
  on_menu: 'green',
  off_menu: 'neutral',
};

/** Editing these fields of an approved product sends it back to the team (price, unit, category do not). */
export function editNeedsReview(
  before: Pick<VendorItem, 'name' | 'description' | 'image_path' | 'review_status'>,
  after: { name: string; description: string | null; image_path: string | null },
): boolean {
  if (before.review_status === 'rejected') return true;
  const norm = (s: string | null | undefined) => (s ?? '').trim() || null;
  return norm(before.name) !== norm(after.name) || norm(before.description) !== norm(after.description) || (before.image_path ?? null) !== (after.image_path ?? null);
}

/** Daily items grouped by category name, in the order they came (the server sorts by category). */
export function groupByCategory<T extends Pick<VendorItem, 'category_name'>>(items: T[], fallback = 'Others'): { title: string; items: T[] }[] {
  const out: { title: string; items: T[] }[] = [];
  for (const it of items) {
    const title = it.category_name ?? fallback;
    const g = out.find((x) => x.title === title);
    if (g) g.items.push(it);
    else out.push({ title, items: [it] });
  }
  return out;
}

// ---------------------------------------------------------------- admin notes and history
export type AdminNote = { id: string; text: string; created_at: string; author_name: string };
export type AdminAction = { id: string; action: string; detail: Record<string, unknown>; created_at: string; actor_name: string | null; actor_is_admin: boolean };
export type AdminHistory = { notes: AdminNote[]; actions: AdminAction[] };

const STATUS_WORDS: Record<string, string> = {
  pending: 'Pending',
  needs_info: 'Needs info',
  verified: 'Verified',
  rejected: 'Rejected',
  suspended: 'Suspended',
};
const s = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const rupees = (v: unknown) => (v == null || v === '' ? 'no price' : `₹${Number(v)}`);

/** One plain line per history entry, e.g. "Hid Tomato: Wrong picture". */
export function historyLine(a: Pick<AdminAction, 'action' | 'detail'>): string {
  const d = a.detail ?? {};
  const name = s(d.name);
  switch (a.action) {
    case 'vendor_status': {
      const to = STATUS_WORDS[s(d.to)] ?? s(d.to);
      const reason = s(d.reason) === 'details_changed' ? 'shop details changed' : s(d.reason);
      return `Status changed to ${to}${reason ? ` (${reason})` : ''}`;
    }
    case 'item_approved':
      return `Approved ${name}`;
    case 'item_rejected':
      return `Did not approve ${name}: ${s(d.reason)}`;
    case 'item_hidden':
      return `Hid ${name} from the shop: ${s(d.reason)}`;
    case 'item_unhidden':
      return `Showed ${name} in the shop again`;
    case 'admin_item_added':
      return `Added ${name} to the vendor's items${d.price != null ? ` (default ${rupees(d.price)})` : ''}`;
    case 'admin_item_edited':
      return `Changed ${name}: ${rupees(d.price_from)} → ${rupees(d.price_to)}${d.paused === true ? ', paused' : ''}`;
    case 'admin_item_removed':
      return `Removed ${name} from the vendor's items`;
    case 'admin_menu_price':
      return `Changed today's price of ${name}: ${rupees(d.price_from)} → ${rupees(d.price_to)}`;
    case 'report_resolved':
      return `Report closed as ${s(d.status) === 'dismissed' ? 'kept (no action)' : 'actioned'}${s(d.note) ? `: ${s(d.note)}` : ''}`;
    case 'review_hidden':
      return `Hid a ${s(d.stars)}★ review${s(d.reason) ? `: ${s(d.reason)}` : ''}`;
    case 'review_shown':
      return `Showed a ${s(d.stars)}★ review again`;
    default:
      return a.action.replace(/_/g, ' ');
  }
}

// ---------------------------------------------------------------- admin buyers
export type AdminBuyerRow = {
  id: string;
  name: string;
  deleted: boolean;
  created_at: string;
  phone_masked: string | null;
  societies: string[];
  orders: number;
  open_orders: number;
  last_order_at: string | null;
  reports_filed: number;
  reviews: number;
};
