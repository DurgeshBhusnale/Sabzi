import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { VENDOR_NAV } from '../lib/vendor/nav';
import { nextAction, stopPhase, type StopRow } from '../lib/vendor/today';
import { PortalSidebar } from '../components/vendor/PortalSidebar';
import { TodayView } from '../components/vendor/TodayView';

// Vendor web portal (2026-11-29): shell and Today. Gate actions stay on the phone.
afterEach(cleanup);
const NOW = new Date('2026-11-29T12:00:00Z'); // 5:30 PM IST
const stop = (o: Partial<StopRow> = {}): StopRow => ({
  stop_id: 's1', gate_id: 'g1', gate_name: 'Gate 1', society_name: 'Green Park Residency', window_start: '18:00:00', window_end: '20:00:00',
  followers: 42, skipped: false, arrived_at: null, left_at: null, leaving_at: null, ...o,
});
const vendor = (o: Record<string, unknown> = {}) => ({ user_id: 'v', display_name: 'Ramesh Sabzi', status: 'verified', status_reason: null, orders_paused_on: null, ...o }) as never;

describe('portal navigation', () => {
  it('has every section in the agreed order', () => {
    expect(VENDOR_NAV.map((n) => n.label)).toEqual(["Today", 'Orders', "Today's menu", 'My items', 'Stops', 'Reports', 'Reviews', 'QR code', 'Membership', 'Profile']);
  });
  it('sidebar shows the new-orders count and marks the current page', () => {
    render(<PortalSidebar pathname="/vendor/orders" vendorName="Ramesh Sabzi" status="verified" rating="4.6★ (23)" newOrders={7} onSignOut={() => undefined} />);
    const orders = screen.getByRole('link', { name: /Orders/ });
    expect(orders.getAttribute('aria-current')).toBe('page');
    expect(within(orders).getByText('7')).toBeTruthy();
  });
});

describe('Today rules', () => {
  it('stop phase from the day\'s events', () => {
    expect(stopPhase(stop(), NOW)).toBe('upcoming');
    expect(stopPhase(stop({ skipped: true }), NOW)).toBe('skipped');
    expect(stopPhase(stop({ arrived_at: '2026-11-29T11:50:00Z' }), NOW)).toBe('at_gate');
    expect(stopPhase(stop({ arrived_at: '2026-11-29T11:50:00Z', leaving_at: '2026-11-29T11:58:00Z' }), NOW)).toBe('leaving_soon');
    expect(stopPhase(stop({ arrived_at: '2026-11-29T10:00:00Z', left_at: '2026-11-29T11:00:00Z' }), NOW)).toBe('left');
  });
  it('next action: answer orders first, then set the menu, then done', () => {
    expect(nextAction({ published: false, newOrders: 3, done: false })).toBe('orders');
    expect(nextAction({ published: false, newOrders: 0, done: false })).toBe('set_menu');
    expect(nextAction({ published: true, newOrders: 0, done: true })).toBe('done');
    expect(nextAction({ published: true, newOrders: 0, done: false })).toBe('next_stop');
  });
});

describe('Today page', () => {
  const base = { stops: [stop(), stop({ stop_id: 's2', gate_name: 'Main gate', society_name: 'Sahyadri Heights', arrived_at: '2026-11-29T11:50:00Z' })], published: true, newOrders: 0, unmarked: 0, stats: { followers: 120, followers_week_change: 4, alert_opens_today: 31, profile_views_week: 56, avg_rating: 4.6, rating_count: 23 }, now: NOW };
  it('stops with live status and no arrival buttons (phone only)', () => {
    render(<TodayView vendor={vendor()} {...base} />);
    expect(screen.getByText('At the gate')).toBeTruthy();
    expect(screen.getByText(/Tap “I’ve arrived” in the phone app/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /arrived/i })).toBeNull();
  });
  it('banners: not verified, suspended, not taking orders today', () => {
    const r = render(<TodayView vendor={vendor({ status: 'pending' })} {...base} />);
    expect(screen.getByText('Buyers will see you after our team verifies you.')).toBeTruthy();
    r.rerender(<TodayView vendor={vendor({ status: 'suspended', status_reason: 'Complaints' })} {...base} />);
    expect(screen.getByText(/Your account is paused/)).toBeTruthy();
    r.rerender(<TodayView vendor={vendor({ orders_paused_on: '2026-11-29' })} {...base} />);
    expect(screen.getByText("You're not taking orders for today's visits")).toBeTruthy();
  });
  it('next action card links to the orders waiting', () => {
    render(<TodayView vendor={vendor()} {...base} newOrders={3} />);
    expect(screen.getByRole('link', { name: 'Answer 3 orders' }).getAttribute('href')).toBe('/vendor/orders');
  });
});
