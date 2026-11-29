import { ADDRESS_LABEL_NAMES, formatQty, type OrderLine, type VendorOrder } from '@sabzi/shared/orders';

/** Vendor web portal Orders: pure helpers (tested in test/vendor-orders.test.tsx). */

/** Runs an action for each order; one failure (e.g. `order_closed`) never stops the rest. */
export async function runBulk(ids: string[], fn: (id: string) => Promise<unknown>): Promise<{ ok: string[]; failed: { id: string; code: string }[] }> {
  const ok: string[] = [];
  const failed: { id: string; code: string }[] = [];
  for (const id of ids) {
    try {
      await fn(id);
      ok.push(id);
    } catch (e) {
      failed.push({ id, code: e instanceof Error ? e.message : 'unknown' });
    }
  }
  return { ok, failed };
}

export type KeyAction = 'next' | 'prev' | 'select' | 'accept' | 'reject' | 'delivered' | 'help';
const KEYS: Record<string, KeyAction> = { j: 'next', k: 'prev', x: 'select', a: 'accept', r: 'reject', d: 'delivered', '?': 'help' };
export const keyAction = (key: string): KeyAction | null => KEYS[key.toLowerCase()] ?? null;

/** "Door · B-304", "Door" or "Gate pickup". The vendor sees the flat, never a phone number. */
export function handover(o: Pick<VendorOrder, 'fulfilment' | 'address'>): string {
  if (o.fulfilment === 'pickup') return 'Gate pickup';
  const flat = [o.address.tower, o.address.flat_no].filter(Boolean).join('-');
  return flat ? `Door · ${flat}${o.address.label && o.address.label !== 'home' ? ` (${ADDRESS_LABEL_NAMES[o.address.label]})` : ''}` : 'Door';
}

export const lineLabel = (l: Pick<OrderLine, 'qty' | 'unit' | 'name'>) => `${formatQty(Number(l.qty), l.unit)} ${l.name}`;

export const REJECT_CHIPS = ['Not coming that day', 'Out of stock', 'Too far'];
export const MISS_REASONS = [
  { value: 'buyer_not_there', label: "Buyer wasn't there" },
  { value: 'vendor_unavailable', label: "I couldn't get it" },
  { value: 'other', label: 'Other reason' },
] as const;

export function bulkMessage(verb: 'accepted' | 'rejected' | 'repriced', r: { ok: string[]; failed: unknown[] }): string {
  const changed = r.failed.length ? ` ${r.failed.length} changed meanwhile and ${r.failed.length === 1 ? 'was' : 'were'} left as ${r.failed.length === 1 ? 'it is' : 'they are'}.` : '';
  return `${r.ok.length} ${verb}.${changed}`;
}
