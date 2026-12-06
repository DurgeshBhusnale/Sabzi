import { formatQty, lineTotal, type OrderLine, type OrderStatus, type VendorOrder } from './orders.ts';
import { toIstDate } from './format.ts';
import { canMarkDelivery, deliveryDeadline } from './visits.ts';
import type { PriceUnit } from './constants.ts';

/**
 * Vendor order rules shared by the vendor app and the vendor web portal (2026-11-29). Orders arrive from
 * `vendor_orders` with the effective status (a `placed` order whose visit has started already reads `expired`).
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

/** Accepted orders (to deliver, or already marked): the visit's hand-over list. */
export function acceptedOrders(orders: VendorOrder[]): VendorOrder[] {
  return orders.filter((o) => ACCEPTED.includes(o.status));
}

/**
 * Confirmed segment: accepted orders not marked yet whose marking window hasn't closed. A marked order moves to Past
 * straight away; one never marked moves there when its window closes.
 */
export function toDeliverOrders(orders: VendorOrder[], now: Date = new Date()): VendorOrder[] {
  return orders.filter((o) => o.status === 'confirmed' && now.getTime() < markClosesAt(o).getTime());
}

/** When marking closes: the end of the next day, or 24 h after an undo if later. */
export const markClosesAt = (o: Pick<VendorOrder, 'slot_start' | 'mark_until'>): Date =>
  new Date(Math.max(deliveryDeadline(o.slot_start).getTime(), o.mark_until ? Date.parse(o.mark_until) : 0));

/** Can this order be marked now (30 min before the visit until its deadline)? */
export const canMarkOrder = (o: Pick<VendorOrder, 'slot_start' | 'mark_until'>, now: Date = new Date()) => canMarkDelivery(o.slot_start, now, o.mark_until);

const UNDO_MS = 24 * 3_600_000;

/** Marked orders can be undone ("Not yet delivered") for 24 hours after marking. */
export function canUndoMark(o: Pick<VendorOrder, 'status' | 'delivered_at' | 'undo_until'>, now: Date = new Date()): boolean {
  if (o.status !== 'delivered' && o.status !== 'not_delivered') return false;
  const until = o.undo_until ? Date.parse(o.undo_until) : o.delivered_at ? Date.parse(o.delivered_at) + UNDO_MS : 0;
  return now.getTime() < until;
}

/** The buyer wrote a note: accept, change price and reject all need a reply from the vendor. */
export const replyRequired = (o: Pick<VendorOrder, 'buyer_note'>) => !!o.buyer_note?.trim();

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
  return orders.filter((o) => o.status === 'confirmed' && Date.parse(o.slot_end) <= now.getTime() && canMarkOrder(o, now)).length;
}

/** The visit's orders to mark now (At the stop, "Hand over these orders?"). */
export function visitForStop(orders: VendorOrder[], stopId: string, date: string = toIstDate()): VendorOrder[] {
  return acceptedOrders(orders).filter((o) => o.stop_id === stopId && o.slot_date === date);
}

/** Price the buyer currently pays for a line (the vendor's new price if he changed it). */
export const linePrice = (l: OrderLine) => Number(l.vendor_price ?? l.unit_price);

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


// ---------------------------------------------------------------- Past orders (vendor catalogue, 2026-11-29)
export type PastDay = { date: string; orders: VendorOrder[]; delivered: number; total: number };

const PAST_FINAL = new Set(['delivered', 'not_delivered', 'rejected', 'cancelled', 'expired']);

/**
 * Closed orders (marked, rejected, cancelled, expired) as soon as they close, plus older orders that can no longer be
 * marked: newest day first. Totals count delivered orders only. Orders still to deliver stay in Confirmed.
 */
export function pastDays(orders: VendorOrder[], today: string = toIstDate(), now: Date = new Date()): PastDay[] {
  const past = orders.filter((o) => PAST_FINAL.has(o.status) || (o.slot_date < today && !(o.status === 'confirmed' && canMarkOrder(o, now))));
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

// ---------------------------------------------------------------- monthly report (vendor web portal)
export type MonthTotals = { sales: number; delivered: number; accepted: number; rejected: number; placed: number; avg_order: number };

/** vendor_month_report(p_month): a month by visit date; sales = delivered orders at the final amount. */
export type VendorMonthReport = {
  month: string;
  prev_month: string;
  current: MonthTotals;
  previous: MonthTotals;
  days: { date: string; sales: number; orders: number }[];
  societies: { society_id: string; name: string; sales: number; orders: number }[];
  items: { item_id: string; name: string; unit: PriceUnit; qty: number; orders: number; sales: number; prev_sales: number }[];
  not_delivered: { buyer_not_there: number; vendor_unavailable: number; other: number };
  rejected: number;
};

// ---------------------------------------------------------------- Vendor revamp (2026-12-06)

export type TodayTakings = {
  /** Σ final amount (else total) of today's delivered orders. */
  delivered: number;
  deliveredCount: number;
  /** Σ total of today's accepted orders not handed over yet. */
  expected: number;
  toHandOver: number;
  /** Every order for today's visits that is or was live (not cancelled, rejected or expired). */
  orders: number;
};

/** Home takings card: today's visits in IST. Pheri never holds the money; this is what buyers pay the vendor. */
export function todayTakings(orders: VendorOrder[], today: string = toIstDate()): TodayTakings {
  const t: TodayTakings = { delivered: 0, deliveredCount: 0, expected: 0, toHandOver: 0, orders: 0 };
  for (const o of orders) {
    if (o.slot_date !== today) continue;
    if (o.status === 'delivered') {
      t.delivered += Number(o.final_amount ?? o.total);
      t.deliveredCount += 1;
    } else if (o.status === 'confirmed') {
      t.expected += Number(o.total);
      t.toHandOver += 1;
    }
    if (['delivered', 'not_delivered', 'confirmed', 'placed', 'price_changed'].includes(o.status)) t.orders += 1;
  }
  t.delivered = Math.round(t.delivered);
  t.expected = Math.round(t.expected);
  return t;
}

/** Accept all: only orders waiting for the vendor whose buyer wrote no note (a note needs the vendor's own reply). */
export function bulkAcceptable(orders: VendorOrder[], now: Date = new Date()): { accept: VendorOrder[]; skipped: VendorOrder[] } {
  const accept: VendorOrder[] = [];
  const skipped: VendorOrder[] = [];
  for (const o of newOrders(orders, now)) {
    if (o.status === 'placed' && !replyRequired(o)) accept.push(o);
    else if (o.status === 'placed') skipped.push(o);
  }
  return { accept, skipped };
}

/** Natural compare: "B-2" before "B-10"; empty last. */
export function naturalCompare(a: string | null | undefined, b: string | null | undefined): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });
}

export type HandOverGroup = { key: string; kind: 'pickup' | 'tower'; tower: string | null; orders: VendorOrder[] };

/** Hand over: gate pickups first, then door orders by tower (natural), flats in natural order; no tower last. */
export function handOverGroups(orders: VendorOrder[]): HandOverGroup[] {
  const pickup = orders.filter((o) => o.fulfilment === 'pickup');
  const door = orders.filter((o) => o.fulfilment !== 'pickup');
  const towers = new Map<string, VendorOrder[]>();
  for (const o of door) {
    const k = o.address.tower?.trim() || '';
    towers.set(k, [...(towers.get(k) ?? []), o]);
  }
  const groups: HandOverGroup[] = [];
  if (pickup.length) groups.push({ key: 'pickup', kind: 'pickup', tower: null, orders: [...pickup].sort((a, b) => naturalCompare(a.buyer_name, b.buyer_name)) });
  const keys = [...towers.keys()].sort(naturalCompare);
  for (const k of keys) {
    groups.push({ key: `tower:${k}`, kind: 'tower', tower: k || null, orders: [...towers.get(k)!].sort((a, b) => naturalCompare(a.address.flat_no, b.address.flat_no)) });
  }
  return groups;
}

export type OrderSegment = 'new' | 'pack' | 'handover' | 'past';

/** Orders tab segments: New (waiting on someone), Pack (accepted, visit not open for marking), Hand over (markable now). */
export function segmentOf(o: VendorOrder, now: Date = new Date()): OrderSegment | null {
  if (NEW.includes(o.status)) return Date.parse(o.slot_start) > now.getTime() ? 'new' : null;
  if (o.status === 'confirmed') {
    if (now.getTime() >= markClosesAt(o).getTime()) return null;
    return canMarkOrder(o, now) ? 'handover' : 'pack';
  }
  return null;
}

export function segmentCounts(orders: VendorOrder[], now: Date = new Date()): Record<Exclude<OrderSegment, 'past'>, number> {
  const c = { new: 0, pack: 0, handover: 0 };
  for (const o of orders) {
    const s = segmentOf(o, now);
    if (s === 'new' && o.status === 'placed') c.new += 1;
    else if (s === 'pack') c.pack += 1;
    else if (s === 'handover') c.handover += 1;
  }
  return c;
}
