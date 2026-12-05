import { ADDRESS_LABEL_NAMES, formatQty, openOrdersForStop, shortSociety, toIstDate, type OrderLine, type VendorOrder, type Visit } from '@sabzi/shared';
import { en } from '../../i18n/en';

/**
 * Vendor Orders tab (spec §7). The pure order rules live in `packages/shared/src/vendorOrders.ts` (shared with the
 * vendor web portal); this file keeps the ones that use the app's strings and re-exports the rest.
 */
export {
  acceptedOrders,
  canMarkOrder,
  canUndoMark,
  firstName,
  groupByVisit,
  linePrice,
  newOrders,
  openOrdersForStop,
  pastDays,
  repriceEffect,
  replyRequired,
  repricePayload,
  repriceTotal,
  toAnswerCount,
  toDeliverOrders,
  unmarkedCount,
  visitForStop,
  visitKey,
  whatToCarry,
  type CarryLine,
  type PastDay,
  type RepriceEffect,
  type Visit,
} from '@sabzi/shared';

/** "Pick up at gate" or "Door: B-304 (Home)". */
export function handoverText(o: Pick<VendorOrder, 'fulfilment' | 'address'>): string {
  if (o.fulfilment === 'pickup') return en.vendorOrders.pickup;
  const flat = [o.address.tower, o.address.flat_no].filter(Boolean).join('-');
  if (!flat) return en.vendorOrders.doorNoFlat;
  return en.vendorOrders.door(flat, o.address.label ? ADDRESS_LABEL_NAMES[o.address.label] : null);
}

/** `2 bunches × Coriander` */
export const lineText = (l: Pick<OrderLine, 'qty' | 'unit' | 'name'>) => en.vendorOrders.line(formatQty(Number(l.qty), l.unit), l.name);

/** Short label for a visit filter chip: "Green Park · Tomorrow morning" */
export const societiesLabel = (v: Pick<Visit, 'societies'>) => v.societies.map(shortSociety).join(', ');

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
