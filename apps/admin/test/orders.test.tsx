import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { adminStatusLabel, defaultOrderFilters, orderArgs, rangeError, rate, statusTone } from '../lib/orders';

describe('Orders page logic', () => {
  it('default range: last 7 days to 3 days ahead, no other filters', () => {
    expect(defaultOrderFilters('2026-11-30')).toEqual({ from: '2026-11-23', to: '2026-12-03', status: '', vendor: '', society: '' });
  });
  it('empty filters are sent as null', () => {
    expect(orderArgs({ from: '2026-11-23', to: '2026-12-03', status: '', vendor: '', society: '' })).toEqual({ p_from: '2026-11-23', p_to: '2026-12-03', p_status: null, p_vendor: null, p_society: null });
    expect(orderArgs({ from: '2026-11-23', to: '2026-12-03', status: 'delivered', vendor: 'v1', society: 's1' })).toEqual({ p_from: '2026-11-23', p_to: '2026-12-03', p_status: 'delivered', p_vendor: 'v1', p_society: 's1' });
  });
  it('date range is checked', () => {
    expect(rangeError({ from: '2026-11-23', to: '2026-12-03' })).toBeNull();
    expect(rangeError({ from: '2026-12-04', to: '2026-12-03' })).toBe('"From" must be on or before "To"');
    expect(rangeError({ from: '', to: '2026-12-03' })).toBe('Pick both dates');
    expect(rangeError({ from: '2026-01-01', to: '2026-12-03' })).toBe('Pick at most 92 days');
  });
  it('status labels and tones', () => {
    expect(adminStatusLabel('placed')).toBe('Waiting for vendor');
    expect(adminStatusLabel('price_changed')).toBe('New price sent to buyer');
    expect(adminStatusLabel('not_delivered')).toBe('Not delivered');
    expect(statusTone('delivered')).toBe('green');
    expect(statusTone('rejected')).toBe('red');
    expect(statusTone('expired')).toBe('neutral');
  });
  it('dashboard rates', () => {
    expect(rate(3, 4)).toBe('75%');
    expect(rate(0, 0)).toBe('—');
  });
  it('the orders table never shows a phone number', () => {
    const src = readFileSync(join(__dirname, '../app/(panel)/orders/page.tsx'), 'utf8');
    expect(src).not.toMatch(/\.\w*phone|phone_/i);
    expect(src).toContain('buyer_name');
  });
  it('dashboard shows orders placed / accepted / delivered after "Needs attention"', () => {
    const src = readFileSync(join(__dirname, '../app/(panel)/dashboard/page.tsx'), 'utf8');
    expect(src).toContain("rpc<OrderMetrics>('metrics_orders'");
    for (const l of ['Orders placed', 'Accepted by vendors', 'Delivered']) expect(src).toContain(l);
    expect(src.indexOf('order-metrics')).toBeGreaterThan(src.indexOf('needs-attention'));
  });
});
