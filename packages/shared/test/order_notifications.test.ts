import { describe, expect, it } from 'vitest';
import {
  channelFor,
  orderArrivalMessage,
  orderUpdateMessage,
  pushAllowedNow,
  vendorNewOrdersMessage,
  vendorOrderUpdateMessage,
} from '../src/notifications.ts';

// 9 PM IST on 29 Nov; the visit is tomorrow 8 AM IST.
const now = new Date('2026-11-29T15:30:00Z');
const slot = '2026-11-30T02:30:00Z';

describe('order copy (buyer shop revamp)', () => {
  it('accepted, with and without a note', () => {
    expect(orderUpdateMessage('Ramesh Sabzi', { status: 'confirmed', number: 'K7Q2M9', total: 100, slot_start: slot }, now)).toEqual({
      title: 'Ramesh accepted your order',
      body: 'Order #K7Q2M9 · ₹100 for tomorrow morning. Pay at handover.',
    });
    expect(orderUpdateMessage('Ramesh Sabzi', { status: 'confirmed', number: 'K7Q2M9', total: 100, slot_start: slot, vendor_note: 'No coriander' }, now).body).toBe(
      '"No coriander" · ₹100 for tomorrow morning.',
    );
  });

  it('price changed, rejected, expired, delivered, not delivered', () => {
    expect(orderUpdateMessage('Ramesh Sabzi', { status: 'price_changed', number: 'K7Q2M9', total: 106 }, now)).toEqual({
      title: 'Ramesh changed a price on your order',
      body: 'New total ₹106. Tap to accept or cancel.',
    });
    expect(orderUpdateMessage('Ramesh Sabzi', { status: 'rejected', number: 'K7Q2M9', total: 0, vendor_note: 'Not coming tomorrow' }, now).body).toBe('"Not coming tomorrow"');
    expect(orderUpdateMessage('Ramesh Sabzi', { status: 'rejected', number: 'K7Q2M9', total: 0 }, now).body).toBe("Order #K7Q2M9 wasn't accepted.");
    expect(orderUpdateMessage('Ramesh Sabzi', { status: 'expired', number: 'K7Q2M9', total: 0 }, now).title).toBe("Ramesh didn't answer your order");
    expect(orderUpdateMessage('Ramesh Sabzi', { status: 'delivered', number: 'K7Q2M9', total: 100 }, now).title).toBe('Order delivered');
    expect(orderUpdateMessage('Ramesh Sabzi', { status: 'not_delivered', number: 'K7Q2M9', total: 100, slot_start: slot, missed_reason: 'buyer_not_there' }, now).body).toBe(
      'Ramesh says no one was at the gate tomorrow morning.',
    );
  });

  it('vendor side', () => {
    expect(vendorOrderUpdateMessage('Priya Kulkarni', 'cancelled', 'K7Q2M9')).toEqual({
      title: 'Priya cancelled an order',
      body: 'Order #K7Q2M9 is cancelled. No need to bring it.',
    });
    expect(vendorOrderUpdateMessage('Priya Kulkarni', 'price_accepted', 'K7Q2M9').title).toBe('Priya accepted your new price');
    expect(vendorOrderUpdateMessage('Priya Kulkarni', 'price_declined', 'K7Q2M9').body).toBe('Order #K7Q2M9 is cancelled.');
    expect(vendorNewOrdersMessage(1).title).toBe('New order waiting');
    expect(vendorNewOrdersMessage(3).title).toBe('3 new orders waiting');
  });

  it('arrival with your order', () => {
    expect(orderArrivalMessage('Ramesh Sabzi', 'Gate 1', 'pickup')).toEqual({
      title: 'Ramesh is at Gate 1 with your order',
      body: 'Go down to collect it. Pay in cash or UPI.',
    });
    expect(orderArrivalMessage('Ramesh Sabzi', 'Gate 1', 'door').body).toContain('to your door');
  });

  it('order pushes are transactional: allowed during quiet hours; arrival channel for order arrivals', () => {
    const late = new Date('2026-11-29T17:30:00Z'); // 11 PM IST
    for (const k of ['order_update', 'vendor_order_update', 'vendor_new_orders', 'order_arrival'] as const) expect(pushAllowedNow(k, late)).toBe(true);
    expect(channelFor('order_arrival')).toBe('arrivals');
    expect(channelFor('order_update')).toBe('alerts');
  });
});

describe('vendor revamp: one push per new order (2026-12-06)', () => {
  it('names the buyer, total, place and time', async () => {
    const { vendorNewOrderMessage } = await import('../src/notifications.ts');
    const m = vendorNewOrderMessage('Priya Kulkarni', 240, '2026-11-30T02:30:00Z', 'Green Park Residency', now);
    expect(m.title).toBe('New order from Priya · ₹240');
    expect(m.body).toBe('Green Park, tomorrow morning (8:00 AM). Accept it before your visit.');
  });
  it('works without a place or slot', async () => {
    const { vendorNewOrderMessage } = await import('../src/notifications.ts');
    expect(vendorNewOrderMessage('', 80, null, null, now)).toEqual({ title: 'New order from a buyer · ₹80', body: 'Accept it before your visit.' });
  });
  it('rings on its own channel and is never held for quiet hours', () => {
    expect(channelFor('vendor_new_order')).toBe('orders');
    expect(channelFor('vendor_new_orders')).toBe('alerts');
    expect(pushAllowedNow('vendor_new_order', new Date('2026-11-29T18:30:00Z'))).toBe(true); // midnight IST
  });
});
