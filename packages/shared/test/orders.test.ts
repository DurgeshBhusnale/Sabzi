import { describe, expect, it } from 'vitest';
import {
  addressLine,
  canBuyerCancel,
  canDisputeOrder,
  formatQty,
  hasWeighedItems,
  isValidQty,
  lineTotal,
  matchesOrderFilter,
  orderFilterOf,
  orderStatusLabel,
  orderTotal,
  qtyDefault,
  stepQty,
} from '../src/orders.ts';
import { answerOrderSchema, placeOrderSchema } from '../src/schemas.ts';

const id = '70000000-0000-4000-8000-000000000001';

describe('quantities (spec §5.4)', () => {
  it('kg in 250 g steps from 250 g to 20 kg; counts are whole 1–50', () => {
    expect(isValidQty('kg', 0.25)).toBe(true);
    expect(isValidQty('kg', 1.75)).toBe(true);
    expect(isValidQty('kg', 0.3)).toBe(false);
    expect(isValidQty('kg', 20.25)).toBe(false);
    expect(isValidQty('bunch', 2)).toBe(true);
    expect(isValidQty('pack', 1.5)).toBe(false);
    expect(isValidQty('piece', 0)).toBe(false);
    expect(isValidQty('g500', 51)).toBe(false);
  });
  it('stepper', () => {
    expect(qtyDefault('kg')).toBe(0.5);
    expect(qtyDefault('bunch')).toBe(1);
    expect(stepQty('kg', 0.5, 1)).toBe(0.75);
    expect(stepQty('kg', 0.25, -1)).toBe(0);
    expect(stepQty('bunch', 1, -1)).toBe(0);
    expect(stepQty('kg', 20, 1)).toBe(20);
  });
  it('labels', () => {
    expect(formatQty(0.5, 'kg')).toBe('500 g');
    expect(formatQty(0.75, 'kg')).toBe('750 g');
    expect(formatQty(1.5, 'kg')).toBe('1.5 kg');
    expect(formatQty(1.25, 'kg')).toBe('1.25 kg');
    expect(formatQty(2, 'kg')).toBe('2 kg');
    expect(formatQty(1, 'g500')).toBe('500 g');
    expect(formatQty(2, 'g500')).toBe('2 × 500 g');
    expect(formatQty(3, 'bunch')).toBe('3 bunches');
    expect(formatQty(1, 'pack')).toBe('1 pack');
    expect(formatQty(2, 'box')).toBe('2 boxes');
  });
});

describe('money', () => {
  it('rounds each line to the rupee like the database', () => {
    expect(lineTotal(40, 0.75)).toBe(30);
    expect(lineTotal(33, 0.25)).toBe(8);
    expect(lineTotal(33, 0.5)).toBe(17);
    expect(orderTotal([{ price: 40, qty: 1.5 }, { price: 20, qty: 2 }])).toBe(100);
  });
  it('weighed items', () => {
    expect(hasWeighedItems([{ unit: 'bunch' }, { unit: 'pack' }])).toBe(false);
    expect(hasWeighedItems([{ unit: 'kg' }])).toBe(true);
  });
});

describe('order status', () => {
  it('filters: rejected covers cancelled and expired', () => {
    expect(orderFilterOf('placed')).toBe('waiting');
    expect(orderFilterOf('price_changed')).toBe('waiting');
    expect(orderFilterOf('not_delivered')).toBe('delivered');
    expect(orderFilterOf('expired')).toBe('rejected');
    expect(orderFilterOf('cancelled')).toBe('rejected');
    expect(matchesOrderFilter('confirmed', 'all')).toBe(true);
    expect(matchesOrderFilter('confirmed', 'waiting')).toBe(false);
  });
  it('labels', () => {
    expect(orderStatusLabel('placed', 'Ramesh')).toBe('Waiting for Ramesh');
    expect(orderStatusLabel('price_changed')).toBe('New price: please review');
  });
  it('cancel window: waiting until the visit, confirmed until the cutoff', () => {
    const now = new Date('2026-11-29T12:00:00Z');
    const o = { slot_start: '2026-11-30T02:30:00Z', cutoff_at: '2026-11-29T17:00:00Z' };
    expect(canBuyerCancel({ ...o, status: 'placed' }, now)).toBe(true);
    expect(canBuyerCancel({ ...o, status: 'confirmed' }, now)).toBe(true);
    expect(canBuyerCancel({ ...o, status: 'confirmed' }, new Date('2026-11-29T18:00:00Z'))).toBe(false);
    expect(canBuyerCancel({ ...o, status: 'price_changed' }, new Date('2026-11-29T18:00:00Z'))).toBe(true);
    expect(canBuyerCancel({ ...o, status: 'delivered' }, now)).toBe(false);
  });
  it('dispute within 24 h of delivery', () => {
    const now = new Date('2026-11-30T12:00:00Z');
    expect(canDisputeOrder({ status: 'delivered', delivered_at: '2026-11-30T03:00:00Z', buyer_disputed_at: null }, now)).toBe(true);
    expect(canDisputeOrder({ status: 'delivered', delivered_at: '2026-11-29T03:00:00Z', buyer_disputed_at: null }, now)).toBe(false);
    expect(canDisputeOrder({ status: 'delivered', delivered_at: '2026-11-30T03:00:00Z', buyer_disputed_at: '2026-11-30T04:00:00Z' }, now)).toBe(false);
  });
});

describe('schemas', () => {
  const base = { vendor_id: id, society_id: id, stop_id: id, date: '2026-11-30', fulfilment: 'pickup' as const };
  it('place order', () => {
    expect(placeOrderSchema.safeParse({ ...base, items: [{ item_id: id, unit: 'kg', qty: 0.75 }] }).success).toBe(true);
    expect(placeOrderSchema.safeParse({ ...base, items: [{ item_id: id, unit: 'kg', qty: 0.3 }] }).success).toBe(false);
    expect(placeOrderSchema.safeParse({ ...base, items: [] }).success).toBe(false);
  });
  it('answer order: reject needs a note, reprice needs prices', () => {
    expect(answerOrderSchema.safeParse({ order_id: id, action: 'reject' }).success).toBe(false);
    expect(answerOrderSchema.safeParse({ order_id: id, action: 'reject', note: 'Not coming' }).success).toBe(true);
    expect(answerOrderSchema.safeParse({ order_id: id, action: 'reprice' }).success).toBe(false);
    expect(answerOrderSchema.safeParse({ order_id: id, action: 'reprice', prices: [{ item_id: id, price: 44 }] }).success).toBe(true);
  });
  it('address line', () => {
    expect(addressLine({ tower: 'B', flat_no: '304', society_name: 'Green Park Residency' })).toBe('B-304, Green Park Residency');
    expect(addressLine({ tower: null, flat_no: null, society_name: 'Green Park Residency' })).toBe('Green Park Residency');
  });
});
