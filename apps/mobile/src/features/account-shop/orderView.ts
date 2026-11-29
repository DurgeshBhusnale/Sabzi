import {
  addDays,
  canBuyerCancel,
  canDisputeOrder,
  formatAmount,
  formatIstTime,
  orderStatusLabel,
  slotDayLabel,
  slotPhrase,
  slotWindowLabel,
  toIstDate,
  type OrderDetail,
  type OrderStatus,
  type OrderSummary,
} from '@sabzi/shared';
import type { PillStatus } from '../../ui';
import { en } from '../../i18n/en';

/**
 * Buyer shop revamp (spec §4.10, §5.1 buyer side): what the Orders tab and order detail show for each order state.
 * Pure functions so every state and rule is easy to test.
 */
const t = () => en.account;
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

export const isClosed = (s: OrderStatus) => s === 'delivered' || s === 'not_delivered' || s === 'rejected' || s === 'cancelled' || s === 'expired';

/** Status chip colour per order status. */
export function orderPill(s: OrderStatus): PillStatus {
  switch (s) {
    case 'placed':
      return 'waiting';
    case 'price_changed':
      return 'deal';
    case 'confirmed':
      return 'verified';
    case 'delivered':
      return 'will_bring';
    case 'not_delivered':
    case 'rejected':
      return 'cant_bring';
    default:
      return 'left';
  }
}

export const orderChipLabel = (o: Pick<OrderSummary, 'status' | 'vendor_name'>) => orderStatusLabel(o.status, firstName(o.vendor_name));

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "3 Dec" from an IST calendar date "2026-12-03". */
export function shortDate(isoDate: string): string {
  const [, m, d] = isoDate.split('-').map(Number);
  return `${d} ${MONTHS[(m ?? 1) - 1]}`;
}

/** "Tomorrow morning · 8:00–8:45 AM" for this week's visits, "3 Dec · 8:00–8:45 AM" for older or later ones. */
export function visitLabel(o: Pick<OrderSummary, 'slot_start' | 'slot_end'>, now: Date = new Date()): string {
  const day = toIstDate(new Date(o.slot_start));
  const today = toIstDate(now);
  const near = day >= today && day <= addDays(today, 6);
  return t().orders.visit(near ? slotDayLabel(o.slot_start, now) : shortDate(day), slotWindowLabel(o.slot_start, o.slot_end));
}

/** "on 3 Dec, 8:55 AM" style time for a past event (IST). */
export function eventTime(at: string, now: Date = new Date()): string {
  const day = toIstDate(new Date(at));
  const today = toIstDate(now);
  const time = formatIstTime(at);
  if (day === today) return `today, ${time}`;
  if (day === addDays(today, -1)) return `yesterday, ${time}`;
  return `on ${shortDate(day)}, ${time}`;
}

/** Same time as a caption: "Today, 8:55 AM", "Yesterday, 6:10 PM", "3 Dec, 8:55 AM". */
export function eventCaption(at: string, now: Date = new Date()): string {
  const s = eventTime(at, now).replace(/^on /, '');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** The amount the buyer pays: the vendor's final amount when he recorded one, else the order total. */
export const payable = (o: Pick<OrderSummary, 'total' | 'final_amount'>) => (o.final_amount != null ? Number(o.final_amount) : Number(o.total));

// ------------------------------------------------------------ Orders tab card actions
export type CardAction = 'cancel' | 'review' | 'reorder' | 'rate';

/**
 * Card buttons (spec §4.10): Waiting → Cancel; Price changed → Review; Delivered → Reorder and Rate (Rate only when the
 * 3-day follow rule allows it). Closed orders that never reached the buyer can be reordered too.
 */
export function cardActions(o: Pick<OrderSummary, 'status' | 'slot_start' | 'cutoff_at'>, opts: { canRate: boolean; now?: Date }): CardAction[] {
  const now = opts.now ?? new Date();
  switch (o.status) {
    case 'placed':
      return canBuyerCancel(o, now) ? ['cancel'] : [];
    case 'price_changed':
      return ['review'];
    case 'confirmed':
      return [];
    case 'delivered':
      return opts.canRate ? ['reorder', 'rate'] : ['reorder'];
    default:
      return ['reorder'];
  }
}

// ------------------------------------------------------------ Order detail
export type FooterAction = 'cancel' | 'accept_price' | 'dispute' | 'reorder';

/** Footer buttons by state: Cancel; Accept new price + Cancel; "I didn't get it" (24 h) + Reorder; Reorder. */
export function footerActions(o: Pick<OrderSummary, 'status' | 'slot_start' | 'cutoff_at' | 'delivered_at' | 'buyer_disputed_at'>, now: Date = new Date()): FooterAction[] {
  switch (o.status) {
    case 'placed':
    case 'confirmed':
      return canBuyerCancel(o, now) ? ['cancel'] : [];
    case 'price_changed':
      return canBuyerCancel(o, now) ? ['accept_price', 'cancel'] : [];
    case 'delivered':
      return canDisputeOrder(o, now) ? ['reorder', 'dispute'] : ['reorder'];
    default:
      return ['reorder'];
  }
}

/** One line under the order number: where the order stands right now. */
export function statusLine(o: OrderDetail, now: Date = new Date()): string {
  const s = t().detail.status;
  switch (o.status) {
    case 'placed':
      return s.placed(o.vendor_name);
    case 'price_changed':
      return s.price_changed(o.vendor_name);
    case 'confirmed':
      return s.confirmed(o.vendor_name, slotPhrase(o.slot_start, now));
    case 'delivered':
      return o.delivered_at ? s.delivered(eventTime(o.delivered_at, now)) : orderStatusLabel('delivered');
    case 'not_delivered':
      return s.not_delivered(o.vendor_name);
    case 'rejected':
      return s.rejected(o.vendor_name);
    case 'cancelled':
      return o.last_actor === 'buyer' ? s.cancelledBuyer : s.cancelledOther;
    case 'expired':
      return s.expired(o.vendor_name);
  }
}

export type StepState = 'done' | 'current' | 'todo' | 'failed';
export type TimelineStep = { key: string; label: string; at: string | null; state: StepState; note?: string | null };

/** Placed → Accepted → Delivered, or the step where the order stopped (Rejected / Expired / Cancelled / Not delivered). */
export function orderTimeline(o: OrderDetail): TimelineStep[] {
  const d = t().detail;
  const v = o.vendor_name;
  const steps: TimelineStep[] = [{ key: 'placed', label: d.stepPlaced, at: o.created_at, state: 'done' }];
  const answered = o.answered_at ?? null;
  const closed = o.closed_at ?? null;
  switch (o.status) {
    case 'placed':
      steps.push({ key: 'accepted', label: d.stepAccepted(v), at: null, state: 'current' }, { key: 'delivered', label: d.stepDelivered, at: null, state: 'todo' });
      break;
    case 'price_changed':
      steps.push(
        { key: 'price', label: d.stepPriceChanged(v), at: answered, state: 'current', note: o.vendor_note },
        { key: 'accepted', label: d.stepAccepted(v), at: null, state: 'todo' },
        { key: 'delivered', label: d.stepDelivered, at: null, state: 'todo' },
      );
      break;
    case 'confirmed':
      steps.push({ key: 'accepted', label: d.stepAccepted(v), at: o.confirmed_at ?? answered, state: 'done', note: o.vendor_note }, { key: 'delivered', label: d.stepDelivered, at: null, state: 'current' });
      break;
    case 'delivered':
      steps.push({ key: 'accepted', label: d.stepAccepted(v), at: o.confirmed_at ?? answered, state: 'done' }, { key: 'delivered', label: d.stepDelivered, at: o.delivered_at, state: 'done' });
      break;
    case 'not_delivered':
      steps.push(
        { key: 'accepted', label: d.stepAccepted(v), at: o.confirmed_at ?? answered, state: 'done' },
        { key: 'not_delivered', label: d.stepNotDelivered, at: o.delivered_at ?? closed, state: 'failed', note: o.missed_reason ? d.missed[o.missed_reason] : null },
      );
      break;
    case 'rejected':
      steps.push({ key: 'rejected', label: d.stepRejected(v), at: answered ?? closed, state: 'failed', note: o.vendor_note });
      break;
    case 'expired':
      steps.push({ key: 'expired', label: d.stepExpired, at: closed, state: 'failed' });
      break;
    case 'cancelled':
      if (o.confirmed_at) steps.push({ key: 'accepted', label: d.stepAccepted(v), at: o.confirmed_at, state: 'done' });
      steps.push({ key: 'cancelled', label: o.last_actor === 'buyer' ? d.stepCancelledBuyer : d.stepCancelledOther, at: closed, state: 'failed', note: o.last_actor === 'buyer' ? null : o.vendor_note });
      break;
  }
  return steps;
}

export const money = (n: number) => formatAmount(Math.round(Number(n)));
