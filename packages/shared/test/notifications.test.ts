import { describe, expect, it } from 'vitest';
import { societyRequestSchema } from '../src/schemas.ts';
import {
  arrivalMessage,
  societyAddedMessage,
  dealMessage,
  leavingSoonMessage,
  notComingMessage,
  pushAllowedNow,
  channelFor,
  vendorRatingMessage,
  type MsgItem,
} from '../src/notifications.ts';

const menu: MsgItem[] = [
  { name: 'Tomato', price: 40, unit: 'kg', deal_price: 30 },
  { name: 'Onion', price: 30, unit: 'kg' },
  { name: 'Methi (fenugreek)', price: 15, unit: 'bunch' },
  { name: 'Bhindi (okra)', price: 60, unit: 'kg' },
  { name: 'Palak (spinach)', price: 15, unit: 'bunch' },
  { name: 'Coriander', price: 10, unit: 'bunch', sold_out: true, deal_price: 5 },
  ...['Potato', 'Cauliflower', 'Cabbage', 'Green chilli', 'Capsicum', 'Brinjal'].map((n) => ({ name: n, price: 30, unit: 'kg' as const })),
];

describe('push copy matches design brief §9.1', () => {
  it('arrival', () => {
    expect(arrivalMessage('Ramesh Sabzi', 'Gate 1', menu)).toEqual({
      title: 'Ramesh is at Gate 1 now',
      body: 'Tomato ₹40/kg · Onion ₹30/kg · Methi ₹15/bunch + 8 more',
    });
  });
  it('arrival with 12 available items says + 9 more', () => {
    const twelve = menu.map((m) => ({ ...m, sold_out: false }));
    expect(arrivalMessage('Ramesh Sabzi', 'Gate 1', twelve).body).toBe('Tomato ₹40/kg · Onion ₹30/kg · Methi ₹15/bunch + 9 more');
  });
  it('leaving soon', () => {
    expect(leavingSoonMessage('Ramesh Sabzi', 'Gate 1', [menu[0]!, menu[3]!, menu[4]!, menu[1]!])).toEqual({
      title: 'Ramesh leaves Gate 1 in 10 min',
      body: 'Still has tomato, bhindi, palak',
    });
  });
  it('evening deal', () => {
    const items: MsgItem[] = [
      { name: 'Tomato', price: 40, unit: 'kg', deal_price: 30 },
      { name: 'Coriander', price: 10, unit: 'bunch', deal_price: 5 },
    ];
    expect(dealMessage('Ramesh Sabzi', items)).toEqual({ title: 'Evening deal from Ramesh', body: 'Tomato now ₹30/kg (was ₹40) · Coriander ₹5/bunch' });
  });
  it('not coming', () => {
    expect(notComingMessage('Ramesh Sabzi', 'Green Park Residency')).toEqual({ title: "Ramesh isn't coming to Green Park today", body: "We'll tell you when he's back" });
  });
  it('vendor: new rating', () => {
    expect(vendorRatingMessage(5, 'Green Park Residency', null, ['Always fresh', 'correct weight'])).toEqual({
      title: 'New 5★ rating from Green Park',
      body: '"Always fresh, correct weight"',
    });
  });
});

describe('quiet hours (NOT-3)', () => {
  const night = new Date('2026-11-05T16:30:00Z'); // 22:00 IST
  const day = new Date('2026-11-05T06:30:00Z'); // 12:00 IST
  it('blocks deals and rating alerts at night', () => {
    expect(pushAllowedNow('deal', night)).toBe(false);
    expect(pushAllowedNow('vendor_new_rating', night)).toBe(false);
    expect(pushAllowedNow('deal', day)).toBe(true);
  });
  it('always allows order messages (transactional)', () => {
    expect(pushAllowedNow('order_update', night)).toBe(true);
    expect(pushAllowedNow('vendor_new_orders', night)).toBe(true);
  });
  it('routes every kind to a high-importance channel', () => {
    expect(channelFor('arrival')).toBe('arrivals');
    expect(channelFor('leaving_soon')).toBe('arrivals');
    expect(channelFor('order_update')).toBe('alerts');
    expect(channelFor('deal')).toBe('alerts');
  });
  it('always allows arrival alerts', () => {
    expect(pushAllowedNow('arrival', night)).toBe(true);
    expect(pushAllowedNow('leaving_soon', night)).toBe(true);
  });
});

describe('society added (owner review 2026-11-21)', () => {
  it('names the society and the app', () => {
    expect(societyAddedMessage('Suyash Towers').title).toBe('Suyash Towers is now on Pheri');
  });
  it('waits for the morning in quiet hours', () => {
    expect(pushAllowedNow('society_added', new Date('2026-11-05T17:00:00Z'))).toBe(false); // 10:30 PM IST
    expect(pushAllowedNow('society_added', new Date('2026-11-05T06:30:00Z'))).toBe(true);
  });
});

describe('society request schema', () => {
  it('a new society needs name and address; a listed one only the name', () => {
    expect(societyRequestSchema.safeParse({ name: 'Suyash Towers', address: '', society_id: null }).success).toBe(false);
    expect(societyRequestSchema.safeParse({ name: 'Suyash Towers', address: 'Paud Road, Pune', society_id: null }).success).toBe(true);
    expect(societyRequestSchema.safeParse({ name: 'Suyash Towers', address: '', society_id: '40000000-0000-4000-8000-000000000001' }).success).toBe(true);
  });
});
