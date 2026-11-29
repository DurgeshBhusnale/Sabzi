import { addDays } from '@sabzi/shared/format';
import { orderStatusLabel, type OrderStatus } from '@sabzi/shared/orders';

/** Admin Orders page (spec §7): read-only list for support. Pure helpers tested in test/orders.test.ts. */

export const ADMIN_ORDER_STATUSES: OrderStatus[] = ['placed', 'price_changed', 'confirmed', 'delivered', 'not_delivered', 'rejected', 'cancelled', 'expired'];

export type OrderFilters = { from: string; to: string; status: OrderStatus | ''; vendor: string; society: string };

/** Last 7 days to 3 days ahead (matches admin_orders' own default). */
export const defaultOrderFilters = (today: string): OrderFilters => ({ from: addDays(today, -7), to: addDays(today, 3), status: '', vendor: '', society: '' });

export const MAX_RANGE_DAYS = 92;

export function rangeError(f: Pick<OrderFilters, 'from' | 'to'>): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.from) || !/^\d{4}-\d{2}-\d{2}$/.test(f.to)) return 'Pick both dates';
  if (f.from > f.to) return '"From" must be on or before "To"';
  const days = (Date.parse(`${f.to}T00:00:00Z`) - Date.parse(`${f.from}T00:00:00Z`)) / 86_400_000;
  if (days > MAX_RANGE_DAYS) return `Pick at most ${MAX_RANGE_DAYS} days`;
  return null;
}

/** RPC arguments for admin_orders: empty filters are null. */
export const orderArgs = (f: OrderFilters) => ({
  p_from: f.from,
  p_to: f.to,
  p_status: f.status || null,
  p_vendor: f.vendor || null,
  p_society: f.society || null,
});

/** Admin wording: the buyer-facing label, but "Waiting for vendor" for placed. */
export const adminStatusLabel = (s: OrderStatus) => (s === 'placed' ? 'Waiting for vendor' : s === 'price_changed' ? 'New price sent to buyer' : orderStatusLabel(s));

export const statusTone = (s: OrderStatus): 'neutral' | 'green' | 'amber' | 'red' | 'blue' =>
  s === 'delivered' ? 'green' : s === 'confirmed' ? 'blue' : s === 'placed' || s === 'price_changed' ? 'amber' : s === 'not_delivered' || s === 'rejected' ? 'red' : 'neutral';

/** Placed / accepted / delivered counts for the pilot dashboard (metrics_orders). */
export type OrderMetrics = { from: string; to: string; placed: number; accepted: number; delivered: number; rejected: number; buyers: number };

export const rate = (n: number, of: number) => (of > 0 ? `${Math.round((100 * n) / of)}%` : '—');

/** Vendor and buyer pages: order counts for one person (vendor catalogue, 2026-11-29). */
export type OrderStats = { total: number; answered: number; accepted: number; rejected: number; delivered: number; notDelivered: number; cancelled: number; expired: number; open: number; deliveredValue: number };

export function orderStats(orders: { status: OrderStatus; total: number | string; final_amount: number | string | null }[]): OrderStats {
  const s: OrderStats = { total: orders.length, answered: 0, accepted: 0, rejected: 0, delivered: 0, notDelivered: 0, cancelled: 0, expired: 0, open: 0, deliveredValue: 0 };
  for (const o of orders) {
    if (o.status === 'delivered') {
      s.delivered++;
      s.deliveredValue += Number(o.final_amount ?? o.total);
    }
    if (o.status === 'not_delivered') s.notDelivered++;
    if (o.status === 'rejected') s.rejected++;
    if (o.status === 'cancelled') s.cancelled++;
    if (o.status === 'expired') s.expired++;
    if (o.status === 'placed' || o.status === 'price_changed' || o.status === 'confirmed') s.open++;
    if (o.status === 'confirmed' || o.status === 'delivered' || o.status === 'not_delivered') s.accepted++;
  }
  s.answered = s.accepted + s.rejected;
  return s;
}
