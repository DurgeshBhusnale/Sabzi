import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AdminBuyerRow } from '@sabzi/shared/catalogue';
import { countBuyers, filterBuyers, VENDOR_TABS } from '../lib/people';
import { orderStats } from '../lib/orders';
import { adminItemError, parseAdminPrice } from '../lib/catalog';

// Vendor catalogue (2026-11-29): admin vendor page tabs, buyers list, item prices and review.
const buyer = (o: Partial<AdminBuyerRow> = {}): AdminBuyerRow => ({
  id: 'b1', name: 'Priya Kulkarni', deleted: false, created_at: '2026-11-01T00:00:00Z', phone_masked: '+91 ••••• •0001',
  societies: ['Green Park Residency'], orders: 0, open_orders: 0, last_order_at: null, reports_filed: 0, reviews: 0, ...o,
});

describe('buyers list', () => {
  const rows = [buyer(), buyer({ id: 'b2', orders: 3 }), buyer({ id: 'b3', reports_filed: 1, societies: ['Sahyadri Heights'] }), buyer({ id: 'b4', deleted: true, orders: 1 })];
  it('filters and counts', () => {
    expect(countBuyers(rows)).toEqual({ all: 3, ordered: 1, reported: 1, deleted: 1 });
    expect(filterBuyers(rows, 'all', 'sahyadri').map((r) => r.id)).toEqual(['b3']);
  });
});

describe('vendor page', () => {
  it('has every tab the owner asked for', () => {
    expect(VENDOR_TABS.map((t) => t.label)).toEqual(['Overview', 'Items', 'Orders', 'Ratings', 'Reports', 'Notes & history']);
  });
  it('order numbers: accept rate counts only answered orders; delivered value uses the final amount', () => {
    const s = orderStats([
      { status: 'delivered', total: 100, final_amount: 90 },
      { status: 'not_delivered', total: 50, final_amount: null },
      { status: 'rejected', total: 40, final_amount: null },
      { status: 'placed', total: 30, final_amount: null },
      { status: 'expired', total: 20, final_amount: null },
    ]);
    expect(s).toMatchObject({ total: 5, accepted: 2, answered: 3, delivered: 1, deliveredValue: 90, notDelivered: 1, rejected: 1, open: 1, expired: 1 });
  });
  it('prices: whole rupees ₹1–₹999; a default price may be empty', () => {
    expect(parseAdminPrice('45', false)).toEqual({ ok: true, price: 45 });
    expect(parseAdminPrice('₹45', false)).toEqual({ ok: true, price: 45 });
    expect(parseAdminPrice('', true)).toEqual({ ok: true, price: null });
    expect(parseAdminPrice('', false).ok).toBe(false);
    expect(parseAdminPrice('0', false).ok).toBe(false);
    expect(parseAdminPrice('1000', false).ok).toBe(false);
    expect(parseAdminPrice('4.5', false).ok).toBe(false);
    expect(adminItemError('reason_required')).toBe('Please write a reason.');
  });
  it('the buyers list shows masked phones only; the buyer page shows the full number for disputes', () => {
    const list = readFileSync(join(__dirname, '..', 'app/(panel)/buyers/page.tsx'), 'utf8');
    const detail = readFileSync(join(__dirname, '..', 'app/(panel)/buyers/[id]/page.tsx'), 'utf8');
    expect(list).not.toMatch(/user_phone|profile_phones|tel:|\.phone\b/);
    expect(detail).toMatch(/href=\{`tel:\$\{b\.phone\}`\}/);
  });
});
