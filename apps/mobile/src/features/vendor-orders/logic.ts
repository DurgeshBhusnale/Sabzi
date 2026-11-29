import { ADDRESS_LABEL_NAMES, canMarkDelivery, formatQty, lineTotal, shortSociety, toIstDate, type OrderLine, type OrderStatus, type PriceUnit, type VendorOrder } from '@sabzi/shared';
import { en } from '../../i18n/en';

/**
 * Vendor Orders tab (spec §7): pure rules for tests. Orders arrive from `vendor_orders` with the effective status
 * (a `placed` order whose visit has started already reads `expired`).
 */

const OPEN: OrderStatus[] = ['placed', 'price_changed', 'confirmed'];
const NEW: OrderStatus[] = ['placed', 'price_changed'];
const ACCEPTED: OrderStatus[] = ['confirmed', 'delivered', 'not_delivered'];

/** One society visit on one day at one time. */
export type Visit = {
  key: string;
  stop_id: string | null;
  slot_date: string;
  slot_start: string;
  slot_end: string;
  gate_name: string | null;
  societies: string[];
  orders: VendorOrder[];
};

export const visitKey = (o: Pick<VendorOrder, 'stop_id' | 'society_id' | 'slot_date' | 'slot_start'>) => `${o.stop_id ?? o.society_id}|${o.slot_date}|${o.slot_start}`;

/** Groups orders by visit (society + day + time), visits in time order, orders oldest first. */
export function groupByVisit(orders: VendorOrder[]): Visit[] {
  const map = new Map<string, Visit>();
  for (const o of orders) {
    const k = visitKey(o);
    let v = map.get(k);
    if (!v) {
      v = { key: k, stop_id: o.stop_id, slot_date: o.slot_date, slot_start: o.slot_start, slot_end: o.slot_end, gate_name: o.gate_name, societies: [], orders: [] };
      map.set(k, v);
    }
    if (!v.societies.includes(o.society_name)) v.societies.push(o.society_name);
    v.orders.push(o);
  }
  const visits = [...map.values()].sort((a, b) => Date.parse(a.slot_start) - Date.parse(b.slot_start));
  for (const v of visits) v.orders.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  return visits;
}

/** New segment: orders waiting for the vendor (placed) or for the buyer (price_changed) on visits still ahead. */
export function newOrders(orders: VendorOrder[], now: Date = new Date()): VendorOrder[] {
  return orders.filter((o) => NEW.includes(o.status) && Date.parse(o.slot_start) > now.getTime());
}

/** Badge count and Today card: only the ones the vendor has to answer. */
export function toAnswerCount(orders: VendorOrder[], now: Date = new Date()): number {
  return newOrders(orders, now).filter((o) => o.status === 'placed').length;
}

/** Confirmed segment: accepted orders (to deliver, or already marked). */
export function acceptedOrders(orders: VendorOrder[]): VendorOrder[] {
  return orders.filter((o) => ACCEPTED.includes(o.status));
}

export type CarryLine = { key: string; name: string; unit: PriceUnit; qty: number; label: string; orders: number };

/** "What to carry": quantity per item summed over the visit's accepted orders. */
export function whatToCarry(orders: VendorOrder[]): CarryLine[] {
  const map = new Map<string, CarryLine>();
  for (const o of acceptedOrders(orders)) {
    for (const l of o.lines) {
      const k = `${l.item_id}|${l.unit}`;
      const cur = map.get(k) ?? { key: k, name: l.name, unit: l.unit, qty: 0, label: '', orders: 0 };
      cur.qty = Math.round((cur.qty + Number(l.qty)) * 100) / 100;
      cur.orders += 1;
      map.set(k, cur);
    }
  }
  return [...map.values()].map((c) => ({ ...c, label: formatQty(c.qty, c.unit) })).sort((a, b) => a.name.localeCompare(b.name));
}

/** Orders still open for a visit of this stop on this day: these are rejected if the vendor skips the stop. */
export function openOrdersForStop(orders: VendorOrder[], stopId: string, date: string = toIstDate()): number {
  return orders.filter((o) => o.stop_id === stopId && o.slot_date === date && OPEN.includes(o.status)).length;
}

/** Accepted orders whose visit is over and that can still be marked (Today reminder card). */
export function unmarkedCount(orders: VendorOrder[], now: Date = new Date()): number {
  return orders.filter((o) => o.status === 'confirmed' && Date.parse(o.slot_end) <= now.getTime() && canMarkDelivery(o.slot_start, now)).length;
}

/** The visit's orders to mark now (At the stop, "Hand over these orders?"). */
export function visitForStop(orders: VendorOrder[], stopId: string, date: string = toIstDate()): VendorOrder[] {
  return acceptedOrders(orders).filter((o) => o.stop_id === stopId && o.slot_date === date);
}

/** "Pick up at gate" or "Door: B-304 (Home)". */
export function handoverText(o: Pick<VendorOrder, 'fulfilment' | 'address'>): string {
  if (o.fulfilment === 'pickup') return en.vendorOrders.pickup;
  const flat = [o.address.tower, o.address.flat_no].filter(Boolean).join('-');
  if (!flat) return en.vendorOrders.doorNoFlat;
  return en.vendorOrders.door(flat, o.address.label ? ADDRESS_LABEL_NAMES[o.address.label] : null);
}

/** Price the buyer currently pays for a line (the vendor's new price if he changed it). */
export const linePrice = (l: OrderLine) => Number(l.vendor_price ?? l.unit_price);

/** `2 bunches × Coriander` */
export const lineText = (l: Pick<OrderLine, 'qty' | 'unit' | 'name'>) => en.vendorOrders.line(formatQty(Number(l.qty), l.unit), l.name);

export type RepriceEffect = 'raise' | 'lower' | 'none';

/** Any price above the listed one asks the buyer again (price_changed); otherwise the order is confirmed. */
export function repriceEffect(lines: OrderLine[], prices: Record<string, number>): RepriceEffect {
  let changed = false;
  for (const l of lines) {
    const p = prices[l.item_id];
    if (p == null || p === linePrice(l)) continue;
    changed = true;
    if (p > Number(l.unit_price)) return 'raise';
  }
  return changed ? 'lower' : 'none';
}

/** New order total after a price change (same rounding as the database). */
export function repriceTotal(lines: OrderLine[], prices: Record<string, number>): number {
  return lines.reduce((n, l) => n + lineTotal(prices[l.item_id] ?? linePrice(l), Number(l.qty)), 0);
}

/** Payload for answerOrder({action:'reprice'}): every line with its new price. */
export const repricePayload = (lines: OrderLine[], prices: Record<string, number>) =>
  lines.map((l) => ({ item_id: l.item_id, price: prices[l.item_id] ?? linePrice(l) }));

/** Short label for a visit filter chip: "Green Park · Tomorrow morning" */
export const societiesLabel = (v: Pick<Visit, 'societies'>) => v.societies.map(shortSociety).join(', ');

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** Skipping a stop rejects its open orders for today: the warning line for the confirm dialog, or null. */
export function skipWarning(orders: VendorOrder[] | undefined, stopId: string, date: string = toIstDate()): string | null {
  const n = openOrdersForStop(orders ?? [], stopId, date);
  return n ? en.vendorOrders.skipWarn(n) : null;
}

/** "Mark today as done" skips every remaining stop: warning for all their open orders, or null. */
export function skipAllWarning(orders: VendorOrder[] | undefined, stopIds: string[], date: string = toIstDate()): string | null {
  const n = stopIds.reduce((sum, id) => sum + openOrdersForStop(orders ?? [], id, date), 0);
  return n ? en.vendorOrders.skipWarnRemaining(n) : null;
}

// ---------------------------------------------------------------- Past orders (vendor catalogue, 2026-11-29)
export type PastDay = { date: string; orders: VendorOrder[]; delivered: number; total: number };

const PAST_FINAL = new Set(['delivered', 'not_delivered', 'rejected', 'cancelled', 'expired']);

/** Orders whose visit is before today, or that are closed: newest day first. Totals count delivered orders only. */
export function pastDays(orders: VendorOrder[], today: string = toIstDate()): PastDay[] {
  const past = orders.filter((o) => o.slot_date < today || (o.slot_date === today && PAST_FINAL.has(o.status)));
  const days = new Map<string, VendorOrder[]>();
  for (const o of past) days.set(o.slot_date, [...(days.get(o.slot_date) ?? []), o]);
  return [...days.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([date, os]) => {
      const sorted = [...os].sort((a, b) => (a.slot_start < b.slot_start ? 1 : -1));
      const done = sorted.filter((o) => o.status === 'delivered');
      return { date, orders: sorted, delivered: done.length, total: done.reduce((n, o) => n + Number(o.final_amount ?? o.total), 0) };
    });
}
