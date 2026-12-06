import { describe, expect, it } from 'vitest';
import { bulkAcceptable, handOverGroups, naturalCompare, segmentCounts, segmentOf, todayTakings, type OrderLine, type VendorOrder } from '../src/index.ts';

// Vendor app revamp (2026-12-06): Home takings, Accept all, hand-over order, Orders segments.
let seq = 0;
const line = (o: Partial<OrderLine> = {}): OrderLine => ({ item_id: 't', name: 'Tomato', image_path: null, unit: 'kg', qty: 1, unit_price: 40, vendor_price: null, line_total: 40, ...o });
const order = (o: Partial<VendorOrder> = {}): VendorOrder => ({
  id: `o${++seq}`, number: 'K7Q2M9', status: 'confirmed', buyer_name: 'Priya Kulkarni', buyer_ref: 'b1', society_id: 'gp', society_name: 'Green Park Residency',
  stop_id: 's', gate_name: 'Gate 1', fulfilment: 'pickup', address: { label: null, tower: null, flat_no: null }, slot_date: '2026-11-29',
  slot_start: '2026-11-29T12:30:00Z', slot_end: '2026-11-29T14:30:00Z', cutoff_at: '2026-11-29T07:30:00Z', buyer_note: null, vendor_note: null, total: 40,
  final_amount: null, created_at: '2026-11-29T05:00:00Z', answered_at: null, delivered_at: null, missed_reason: null, last_actor: 'vendor', lines: [line()], ...o,
});

describe('todayTakings', () => {
  it('sums delivered at the final amount, expected from accepted, only for today', () => {
    const k = todayTakings(
      [
        order({ status: 'delivered', total: 120, final_amount: 110 }),
        order({ status: 'delivered', total: 80 }),
        order({ status: 'confirmed', total: 60 }),
        order({ status: 'placed', total: 50 }),
        order({ status: 'rejected', total: 999 }),
        order({ status: 'expired', total: 999 }),
        order({ status: 'delivered', total: 999, slot_date: '2026-11-28' }),
      ],
      '2026-11-29',
    );
    expect(k).toEqual({ delivered: 190, deliveredCount: 2, expected: 60, toHandOver: 1, orders: 4 });
  });
  it('is all zero with no orders', () => {
    expect(todayTakings([], '2026-11-29')).toEqual({ delivered: 0, deliveredCount: 0, expected: 0, toHandOver: 0, orders: 0 });
  });
  it('handles amounts that arrive as strings from Postgres numeric', () => {
    expect(todayTakings([order({ status: 'delivered', total: '45.50' as unknown as number })], '2026-11-29').delivered).toBe(46);
  });
});

describe('bulkAcceptable', () => {
  const now = new Date('2026-11-29T05:00:00Z');
  it('accepts placed orders without a note; a note or a price change is left for the vendor', () => {
    const a = order({ status: 'placed' });
    const noted = order({ status: 'placed', buyer_note: 'Ring twice' });
    const priced = order({ status: 'price_changed' });
    const started = order({ status: 'placed', slot_start: '2026-11-29T04:00:00Z' });
    const r = bulkAcceptable([a, noted, priced, started, order()], now);
    expect(r.accept.map((o) => o.id)).toEqual([a.id]);
    expect(r.skipped.map((o) => o.id)).toEqual([noted.id]);
  });
  it('a blank note does not block', () => {
    expect(bulkAcceptable([order({ status: 'placed', buyer_note: '   ' })], now).accept).toHaveLength(1);
  });
});

describe('hand over order', () => {
  it('natural compare puts B-2 before B-10 and empty last', () => {
    expect(['B-10', '', 'B-2', 'A-1'].sort(naturalCompare)).toEqual(['A-1', 'B-2', 'B-10', '']);
  });
  it('pickups first, then towers in order, flats in order, no tower last', () => {
    const door = (tower: string | null, flat: string | null) => order({ fulfilment: 'door', address: { label: null, tower, flat_no: flat } });
    const g = handOverGroups([door('B', '1002'), door('A', '302'), order({ buyer_name: 'Zara' }), door(null, '5'), door('B', '201'), order({ buyer_name: 'Amit' })]);
    expect(g.map((x) => x.key)).toEqual(['pickup', 'tower:A', 'tower:B', 'tower:']);
    expect(g[0]!.orders.map((o) => o.buyer_name)).toEqual(['Amit', 'Zara']);
    expect(g[2]!.orders.map((o) => o.address.flat_no)).toEqual(['201', '1002']);
    expect(g[3]!.tower).toBeNull();
  });
  it('no orders, no groups', () => {
    expect(handOverGroups([])).toEqual([]);
  });
});

describe('Orders segments', () => {
  const before = new Date('2026-11-29T05:00:00Z');
  const during = new Date('2026-11-29T13:00:00Z');
  it('new until the visit starts, then gone', () => {
    expect(segmentOf(order({ status: 'placed' }), before)).toBe('new');
    expect(segmentOf(order({ status: 'price_changed' }), before)).toBe('new');
    expect(segmentOf(order({ status: 'placed' }), during)).toBeNull();
  });
  it('accepted orders: pack before marking opens, hand over once it does, gone after it closes', () => {
    expect(segmentOf(order(), before)).toBe('pack');
    expect(segmentOf(order(), during)).toBe('handover');
    expect(segmentOf(order(), new Date('2026-12-02T00:00:00Z'))).toBeNull();
  });
  it('counts: New counts only orders the vendor must answer', () => {
    expect(segmentCounts([order({ status: 'placed' }), order({ status: 'price_changed' }), order(), order({ status: 'delivered' })], before)).toEqual({ new: 1, pack: 1, handover: 0 });
  });
});

describe('formatRupees', () => {
  it('groups the Indian way and rounds to whole rupees', async () => {
    const { formatRupees } = await import('../src/index.ts');
    expect(formatRupees(0)).toBe('₹0');
    expect(formatRupees(999)).toBe('₹999');
    expect(formatRupees(12400)).toBe('₹12,400');
    expect(formatRupees(124500)).toBe('₹1,24,500');
    expect(formatRupees(12345678.6)).toBe('₹1,23,45,679');
    expect(formatRupees(-1500)).toBe('-₹1,500');
  });
});
