import { describe, expect, it } from 'vitest';
import { canUndoMark, groupByVisit, newOrders, pastDays, replyRequired, toDeliverOrders, repriceEffect, repriceTotal, toAnswerCount, unmarkedCount, whatToCarry, type OrderLine, type VendorOrder } from '../src/index.ts';

// Vendor order rules shared by the app and the vendor web portal (2026-11-29).
let seq = 0;
const line = (o: Partial<OrderLine> = {}): OrderLine => ({ item_id: 't', name: 'Tomato', image_path: null, unit: 'kg', qty: 1, unit_price: 40, vendor_price: null, line_total: 40, ...o });
const order = (o: Partial<VendorOrder> = {}): VendorOrder => ({
  id: `o${++seq}`, number: 'K7Q2M9', status: 'confirmed', buyer_name: 'Priya Kulkarni', buyer_ref: 'b1', society_id: 'gp', society_name: 'Green Park Residency',
  stop_id: 's', gate_name: 'Gate 1', fulfilment: 'pickup', address: { label: null, tower: null, flat_no: null }, slot_date: '2026-11-29',
  slot_start: '2026-11-29T12:30:00Z', slot_end: '2026-11-29T14:30:00Z', cutoff_at: '2026-11-29T07:30:00Z', buyer_note: null, vendor_note: null, total: 40,
  final_amount: null, created_at: '2026-11-29T05:00:00Z', answered_at: null, delivered_at: null, missed_reason: null, last_actor: 'vendor', lines: [line()], ...o,
});

describe('shared vendor order rules', () => {
  it('whatToCarry sums each item over accepted orders only', () => {
    const carry = whatToCarry([order({ lines: [line({ qty: 1.5 })] }), order({ lines: [line({ qty: 2 })] }), order({ status: 'placed', lines: [line({ qty: 9 })] })]);
    expect(carry.map((c) => [c.name, c.qty, c.orders, c.label])).toEqual([['Tomato', 3.5, 2, '3.5 kg']]);
  });
  it('groups by visit, counts orders to answer, and new orders exclude started visits', () => {
    const now = new Date('2026-11-29T05:00:00Z');
    const os = [order({ status: 'placed' }), order({ status: 'price_changed' }), order({ status: 'placed', slot_start: '2026-11-29T04:00:00Z', slot_date: '2026-11-29' })];
    expect(groupByVisit(os)).toHaveLength(2);
    expect(newOrders(os, now)).toHaveLength(2);
    expect(toAnswerCount(os, now)).toBe(1);
  });
  it('unmarked: confirmed orders whose visit has ended', () => {
    expect(unmarkedCount([order(), order({ status: 'delivered' })], new Date('2026-11-29T15:00:00Z'))).toBe(1);
  });
  it('reprice: a raise asks the buyer again; totals use the new prices', () => {
    expect(repriceEffect([line()], { t: 45 })).toBe('raise');
    expect(repriceEffect([line()], { t: 35 })).toBe('lower');
    expect(repriceTotal([line({ qty: 2 })], { t: 35 })).toBe(70);
  });
  it('pastDays: newest first with delivered money', () => {
    const d = pastDays([order({ status: 'delivered', slot_date: '2026-11-27', final_amount: 38 }), order({ status: 'rejected', slot_date: '2026-11-27' })], '2026-11-29');
    expect(d.map((x) => [x.date, x.delivered, x.total])).toEqual([['2026-11-27', 1, 38]]);
  });
  it('a marked order leaves Confirmed and shows in Past straight away', () => {
    const now = new Date('2026-11-29T13:00:00Z');
    const delivered = order({ status: 'delivered', delivered_at: '2026-11-29T12:50:00Z' });
    const os = [order(), delivered, order({ status: 'not_delivered', delivered_at: '2026-11-29T12:55:00Z' })];
    expect(toDeliverOrders(os, now)).toHaveLength(1);
    expect(pastDays(os, '2026-11-29', now)[0]!.orders).toHaveLength(2);
  });
  it('an unmarked order leaves Confirmed when its window closes; an undone one stays until mark_until', () => {
    const later = new Date('2026-12-01T05:00:00Z');
    expect(toDeliverOrders([order()], later)).toHaveLength(0);
    expect(pastDays([order()], '2026-12-01', later)).toHaveLength(1);
    const undone = order({ mark_until: '2026-12-01T10:00:00Z' });
    expect(toDeliverOrders([undone], later)).toHaveLength(1);
    expect(pastDays([undone], '2026-12-01', later)).toHaveLength(0);
  });
  it('undo ("Not yet delivered") for 24 hours after marking', () => {
    const o = order({ status: 'delivered', delivered_at: '2026-11-29T13:00:00Z' });
    expect(canUndoMark(o, new Date('2026-11-30T12:59:00Z'))).toBe(true);
    expect(canUndoMark(o, new Date('2026-11-30T13:01:00Z'))).toBe(false);
    expect(canUndoMark(order({ status: 'not_delivered', undo_until: '2026-11-30T13:00:00Z' }), new Date('2026-11-30T12:00:00Z'))).toBe(true);
    expect(canUndoMark(order(), new Date('2026-11-29T13:00:00Z'))).toBe(false);
  });
  it('a buyer note needs a reply', () => {
    expect(replyRequired(order({ buyer_note: 'Is the spinach fresh?' }))).toBe(true);
    expect(replyRequired(order({ buyer_note: '   ' }))).toBe(false);
    expect(replyRequired(order())).toBe(false);
  });
});
