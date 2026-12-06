import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { VendorMonthReport, VendorOrder } from '@sabzi/shared';
import { renderUi } from '../src/test/render';
import { HomeView, clockLabel, type HomeActions } from '../src/features/vendor/HomeView';
import { arriveStopFor, attentionItems, dealOpen, istMinutes } from '../src/features/vendor/homeLogic';
import { LiveBar } from '../src/features/vendor/LiveBar';
import { AccountView, type AccountActions } from '../src/features/vendor/AccountView';
import { InsightsView } from '../src/features/vendor/InsightsView';
import { monthName, monthStart, pctChange } from '../src/features/vendor/insights';
import { ArriveSheet, type ArriveDeps } from '../src/features/vendor/ArriveSheet';
import { setVendorToggles, type DayMenu, type MyVendor, type VendorStats } from '../src/features/vendor/api';
import type { TodayStop } from '../src/features/vendor/arrival';
import type { Client } from '../src/lib/supabase';
import { Banner } from '../src/ui';

jest.mock('../src/lib/storage', () => ({ publicUrl: (_b: string, path?: string | null) => (path ? `https://cdn.test/${path}` : null) }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true }, useLocalSearchParams: () => ({}) }));

// The first render in a file loads every screen module; on a busy machine that alone can pass 5 s.
jest.setTimeout(20_000);

// Vendor app revamp (docs/superpowers/specs/2026-12-06-vendor-app-revamp-design.md): Home, live bar, Account, Insights.
const vendor: MyVendor = {
  user_id: 'v', display_name: 'Ramesh Sabzi', photo_path: null, vehicle: 'tempo', vehicle_no: null, pmc_vendor_id: null, pmc_doc_path: null,
  delivery_available: true, allow_calls: false, status: 'verified', status_reason: null, verified_seen_at: '2026-11-01T00:00:00Z', code: 'RMSH4K7P',
};
const stats: VendorStats = { followers: 186, followers_week_change: 6, alert_opens_today: 3, profile_views_week: 40, avg_rating: 4.4, rating_count: 128 };
const at = (ist: string) => new Date(`2026-11-05T${ist}:00+05:30`);
const stop = (o: Partial<TodayStop> = {}): TodayStop => ({
  stopId: 'gp', gateId: 'gp1', gateName: 'Gate 1', societyName: 'Green Park', lat: 18.4895, lng: 73.8215, windowStart: '08:00', windowEnd: '08:45',
  followers: 42, skipped: false, arrivedAt: null, leftAt: null, leavingAt: null, lastArrivalAt: null, arrivalEventId: null, ...o,
});
const sahyadri = stop({ stopId: 'sh', gateId: 'sh1', gateName: 'Main Gate', societyName: 'Sahyadri Heights', lat: 18.4935, lng: 73.8186, followers: 54, windowStart: '09:00', windowEnd: '09:40' });
const menu: DayMenu = {
  id: 'm', date: '2026-11-05', publishedAt: '2026-11-05T01:12:00Z', updatedAt: '2026-11-05T01:12:00Z', stockPhotoPath: null, stockPhotoAt: null,
  lines: [{ itemId: 't', price: 40, unit: 'kg', name: 'Tomato', dealPrice: null, soldOut: false }, { itemId: 'o', price: 30, unit: 'kg', name: 'Onion', dealPrice: null, soldOut: true }],
};
let seq = 0;
const order = (o: Partial<VendorOrder> = {}): VendorOrder => ({
  id: `o${++seq}`, number: 'K7Q2M9', status: 'confirmed', buyer_name: 'Priya', buyer_ref: 'b1', society_id: 'gps', society_name: 'Green Park Residency',
  stop_id: 'gp', gate_name: 'Gate 1', fulfilment: 'pickup', address: { label: null, tower: null, flat_no: null }, slot_date: '2026-11-05',
  slot_start: '2026-11-05T02:30:00Z', slot_end: '2026-11-05T03:15:00Z', cutoff_at: '2026-11-05T01:30:00Z', buyer_note: null, vendor_note: null, total: 120,
  final_amount: null, created_at: '2026-11-04T10:00:00Z', answered_at: null, delivered_at: null, missed_reason: null, last_actor: 'vendor', lines: [], ...o,
});
const actions = (): HomeActions => ({
  onSetMenu: jest.fn(), onEditMenu: jest.fn(), onAddPhoto: jest.fn(), onOpenLive: jest.fn(), onSendDeal: jest.fn(), onOrders: jest.fn(), onArrive: jest.fn(), onStopMenu: jest.fn(),
  onWeek: jest.fn(), onInsights: jest.fn(), onShareQr: jest.fn(), onTogglePause: jest.fn(), onToggleHide: jest.fn(),
});

describe('home rules', () => {
  it('IST minutes and clock labels', () => {
    expect(istMinutes(at('07:35'))).toBe(7 * 60 + 35);
    expect(istMinutes(new Date('2026-11-05T20:00:00Z'))).toBe(90); // 1:30 AM IST next day
    expect(clockLabel('13:05:00')).toBe('1:05 PM');
    expect(clockLabel('00:30')).toBe('12:30 AM');
  });
  it("I've arrived shows from 30 minutes before a stop until its window ends", () => {
    expect(arriveStopFor([stop(), sahyadri], at('07:29'))).toBeNull();
    expect(arriveStopFor([stop(), sahyadri], at('07:30'))?.stopId).toBe('gp');
    expect(arriveStopFor([stop(), sahyadri], at('08:44'))?.stopId).toBe('gp');
    // Green Park's window is over: the next stop is offered once it is within 30 minutes
    expect(arriveStopFor([stop(), sahyadri], at('08:45'))?.stopId).toBe('sh');
    expect(arriveStopFor([stop({ skipped: true }), sahyadri], at('08:00'))).toBeNull();
    expect(arriveStopFor([stop({ arrivedAt: at('08:01').toISOString() }), sahyadri], at('08:40'))?.stopId).toBe('sh');
    expect(arriveStopFor([], at('08:00'))).toBeNull();
  });
  it('evening deal opens at 4 PM IST or when every stop is done', () => {
    expect(dealOpen(false, at('15:59'))).toBe(false);
    expect(dealOpen(false, at('16:00'))).toBe(true);
    expect(dealOpen(true, at('09:00'))).toBe(true);
  });
  it('attention: most important first', () => {
    expect(attentionItems({ notifications_blocked: true, unmarked: true, not_verified: true, offline: true })).toEqual(['not_verified', 'offline', 'unmarked', 'notifications_blocked']);
    expect(attentionItems({})).toEqual([]);
  });
});

describe('Home (spec §6.2)', () => {
  it("next stop: I've arrived appears 30 minutes before, once, as a 56 dp button", async () => {
    const a = actions();
    await renderUi(<HomeView vendor={vendor} menu={menu} stops={[stop(), sahyadri]} stats={stats} orders={[order()]} loading={false} now={at('07:40')} actions={a} />, { mode: 'vendor' });
    expect(screen.getByText('Green Park, Gate 1 at 8:00 AM')).toBeTruthy();
    expect(screen.getByText('Next stop · in 20 min')).toBeTruthy();
    expect(screen.getByText('1 order to hand over · 42 followers will be told')).toBeTruthy();
    expect(screen.getAllByText("I've arrived")).toHaveLength(1);
    expect(screen.getByTestId('home-step-next-stop-cta')).toHaveStyle({ minHeight: 56 });
    await fireEvent.press(screen.getByTestId('home-step-next-stop-cta'));
    expect(a.onArrive).toHaveBeenCalledWith(expect.objectContaining({ stopId: 'gp' }));
  });
  it('earlier in the morning there is no arrive button yet', async () => {
    await renderUi(<HomeView vendor={vendor} menu={menu} stops={[stop()]} stats={stats} orders={[]} loading={false} now={at('06:30')} actions={actions()} />, { mode: 'vendor' });
    expect(screen.queryByText("I've arrived")).toBeNull();
    expect(screen.getByText('Tap “I’ve arrived” on the route when you reach the gate.')).toBeTruthy();
  });
  it('new orders come first, with the reply-by time', async () => {
    await renderUi(<HomeView vendor={vendor} menu={menu} stops={[stop()]} stats={stats} orders={[order({ status: 'placed' })]} newOrders={1} loading={false} now={at('06:30')} actions={actions()} />, { mode: 'vendor' });
    expect(screen.getByText('1 new order for Green Park')).toBeTruthy();
    expect(screen.getByText('Reply before 7:00 AM, or they expire')).toBeTruthy();
  });
  it('takings: delivered amount, the line and the expected amount; hide shows dots', async () => {
    const a = actions();
    const orders = [order({ status: 'delivered', final_amount: 110 }), order({ status: 'delivered', total: 80 }), order({ total: 60 })];
    const r = await renderUi(<HomeView vendor={vendor} menu={menu} stops={[stop()]} stats={stats} orders={orders} loading={false} now={at('10:00')} actions={a} />, { mode: 'vendor' });
    expect(screen.getByTestId('home-takings-amount')).toHaveTextContent('₹190');
    expect(screen.getByText('3 orders · 2 delivered · 1 to hand over')).toBeTruthy();
    expect(screen.getByText('₹60 more to collect when you hand over')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('home-hide-amounts'));
    expect(a.onToggleHide).toHaveBeenCalled();
    await r.rerender(<HomeView vendor={vendor} menu={menu} stops={[stop()]} stats={stats} orders={orders} loading={false} now={at('10:00')} hideAmounts actions={a} />);
    expect(screen.getByTestId('home-takings-amount')).toHaveTextContent('₹ •••');
    expect(screen.queryByText(/₹190/)).toBeNull();
    expect(screen.getByLabelText('Show amounts')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('home-takings'));
    expect(a.onInsights).toHaveBeenCalled();
  });
  it('no orders yet: share QR instead of zeros', async () => {
    const a = actions();
    await renderUi(<HomeView vendor={vendor} menu={menu} stops={[stop()]} stats={stats} orders={[]} loading={false} now={at('10:00')} actions={a} />, { mode: 'vendor' });
    expect(screen.getByText('No orders yet today. Share your QR so more buyers follow you.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('home-share-qr'));
    expect(a.onShareQr).toHaveBeenCalled();
  });
  it('route: done, now, skipped and upcoming rows; the ⋮ on an upcoming stop asks to skip it', async () => {
    const a = actions();
    const stops = [
      stop({ arrivedAt: at('08:02').toISOString(), leftAt: at('08:40').toISOString() }),
      sahyadri,
      stop({ stopId: 'sa', gateName: 'Gate 2', societyName: 'Sai Residency', windowStart: '11:00', windowEnd: '11:30', skipped: true }),
    ];
    await renderUi(<HomeView vendor={vendor} menu={menu} stops={stops} stats={stats} orders={[order({ status: 'delivered' })]} loading={false} now={at('09:00')} actions={a} />, { mode: 'vendor' });
    expect(screen.getByText('Done · 1 handed over')).toBeTruthy();
    expect(screen.getByText('Not going today')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('route-menu-sh'));
    expect(a.onStopMenu).toHaveBeenCalledWith(expect.objectContaining({ stopId: 'sh' }));
    expect(screen.queryByTestId('route-menu-gp')).toBeNull();
  });
  it('attention: one banner, the rest behind "+n more"', async () => {
    const attention = [
      { key: 'offline', node: <Banner kind="offline" message="You're offline" testID="b1" /> },
      { key: 'unmarked', node: <Banner kind="info" message="2 orders not marked" testID="b2" /> },
      { key: 'membership', node: <Banner kind="info" message="Membership ends soon" testID="b3" /> },
    ];
    await renderUi(<HomeView vendor={vendor} menu={menu} stops={[]} stats={stats} orders={[]} loading={false} now={at('10:00')} attention={attention} actions={actions()} />, { mode: 'vendor' });
    expect(screen.getByTestId('b1')).toBeTruthy();
    expect(screen.queryByTestId('b2')).toBeNull();
    await fireEvent.press(screen.getByText('+2 more'));
    await waitFor(() => expect(screen.getByTestId('b2')).toBeTruthy());
    expect(screen.getByTestId('b3')).toBeTruthy();
  });
  it('header pill: Taking orders, 48 dp, a switch for screen readers', async () => {
    const a = actions();
    await renderUi(<HomeView vendor={vendor} menu={menu} stops={[]} stats={stats} orders={[]} loading={false} now={at('10:00')} actions={a} />, { mode: 'vendor' });
    const pill = screen.getByTestId('taking-orders-pill');
    expect(pill).toHaveStyle({ minHeight: 48 });
    expect(pill.props.accessibilityState.checked).toBe(true);
    expect(screen.getByText('Taking orders')).toBeTruthy();
    await fireEvent.press(pill);
    expect(a.onTogglePause).toHaveBeenCalled();
  });
  it('fresh photo: tile until added, then the thumbnail changes it', async () => {
    const a = actions();
    await renderUi(<HomeView vendor={vendor} menu={{ ...menu, stockPhotoPath: 'v/p.jpg' }} stops={[]} stats={stats} orders={[]} loading={false} now={at('10:00')} actions={a} />, { mode: 'vendor' });
    expect(screen.queryByTestId('home-photo')).toBeNull();
    await fireEvent.press(screen.getByTestId('home-photo-change'));
    expect(a.onAddPhoto).toHaveBeenCalled();
    expect(screen.getByText('1 sold out · updated 6:42 AM')).toBeTruthy();
  });
});

describe('live bar (spec §6.3)', () => {
  it('shows where, opens and orders to hand over, and opens live mode', async () => {
    const onOpen = jest.fn();
    await renderUi(<LiveBar stop={stop()} opens={18} toHandOver={3} onOpen={onOpen} />, { mode: 'vendor' });
    expect(screen.getByText('At Green Park · 18 opened')).toBeTruthy();
    expect(screen.getByText('Hand over (3)')).toBeTruthy();
    expect(screen.getByTestId('live-bar')).toHaveStyle({ minHeight: 56 });
    await fireEvent.press(screen.getByTestId('live-bar'));
    expect(onOpen).toHaveBeenCalled();
  });
});

describe('Account (spec §6.6)', () => {
  const acts = (): AccountActions => ({
    onQr: jest.fn(), onReviews: jest.fn(), onInsights: jest.fn(), onEditShop: jest.fn(), onStops: jest.fn(), onProducts: jest.fn(), onMembership: jest.fn(),
    onNotifications: jest.fn(), onSettings: jest.fn(), onHelp: jest.fn(), onProfile: jest.fn(), onToggle: jest.fn(),
  });
  it('header, tiles, switches and stops per week', async () => {
    const a = acts();
    await renderUi(<AccountView vendor={vendor} stats={stats} stopsPerWeek={12} actions={a} />, { mode: 'vendor' });
    expect(screen.getByText('★ 4.4 (128) · Tempo · Delivers home')).toBeTruthy();
    expect(screen.getByText('12 stops a week')).toBeTruthy();
    expect(screen.getByTestId('account-delivery').props.accessibilityState.checked).toBe(true);
    expect(screen.getByTestId('account-calls').props.accessibilityState.checked).toBe(false);
    await fireEvent.press(screen.getByTestId('account-calls'));
    expect(a.onToggle).toHaveBeenCalledWith('allow_calls', true);
    await fireEvent.press(screen.getByTestId('account-insights'));
    await fireEvent.press(screen.getByTestId('account-stops'));
    expect(a.onInsights).toHaveBeenCalled();
    expect(a.onStops).toHaveBeenCalled();
    expect(screen.queryByTestId('account-membership')).toBeNull();
  });
  it('a failed switch shows its message right there', async () => {
    await renderUi(<AccountView vendor={vendor} stats={undefined} stopsPerWeek={0} toggleError="Couldn't save that. Check your internet and try again." actions={acts()} />, { mode: 'vendor' });
    expect(screen.getByTestId('account-toggle-error')).toBeTruthy();
    expect(screen.getByText('No ratings yet', { exact: false })).toBeTruthy();
    expect(screen.getByText('Our team adds them after verification')).toBeTruthy();
  });
  it('setVendorToggles updates only the switch columns', async () => {
    const eq = jest.fn(async () => ({ error: null }));
    const update = jest.fn(() => ({ eq }));
    const c = { auth: { getUser: async () => ({ data: { user: { id: 'v' } } }) }, from: jest.fn(() => ({ update })) } as unknown as Client;
    await setVendorToggles({ allow_calls: true }, c);
    expect(update).toHaveBeenCalledWith({ allow_calls: true });
    expect(eq).toHaveBeenCalledWith('user_id', 'v');
    await setVendorToggles({ delivery_available: false, display_name: 'X' } as never, c);
    expect(update).toHaveBeenLastCalledWith({ delivery_available: false });
  });
});

describe('Insights (spec §6.7)', () => {
  const report: VendorMonthReport = {
    month: '2026-11-01', prev_month: '2026-10-01',
    current: { sales: 12400, delivered: 96, accepted: 100, rejected: 2, placed: 104, avg_order: 129 },
    previous: { sales: 10000, delivered: 80, accepted: 82, rejected: 1, placed: 85, avg_order: 125 },
    days: [{ date: '2026-11-01', sales: 400, orders: 4 }, { date: '2026-11-02', sales: 800, orders: 7 }],
    societies: [{ society_id: 's1', name: 'Green Park Residency', sales: 8000, orders: 60 }],
    items: [{ item_id: 't', name: 'Tomato', unit: 'kg', qty: 42.5, orders: 50, sales: 1700, prev_sales: 1500 }],
    not_delivered: { buyer_not_there: 0, vendor_unavailable: 0, other: 0 }, rejected: 2,
  };
  it('month helpers', () => {
    expect(monthStart(0, '2026-01-15')).toBe('2026-01-01');
    expect(monthStart(1, '2026-01-15')).toBe('2025-12-01');
    expect(monthName('2026-10-01')).toBe('October');
    expect(pctChange(12400, 10000)).toBe(24);
    expect(pctChange(100, 0)).toBeNull();
  });
  it('sales, change vs last month, societies, items and followers', async () => {
    const onWhich = jest.fn();
    await renderUi(<InsightsView which={0} onWhich={onWhich} report={report} loading={false} error={false} stats={stats} followers={[{ society_id: 's1', society_name: 'Green Park Residency', followers: 120 }]} />, { mode: 'vendor' });
    expect(screen.getByText('₹12,400')).toBeTruthy();
    expect(screen.getByText('▲ 24% vs October')).toBeTruthy();
    expect(screen.getByText('Tomato · 42.5 kg')).toBeTruthy();
    expect(screen.getByText('186 followers · +6 this week')).toBeTruthy();
    await fireEvent.press(screen.getByText('Last month'));
    expect(onWhich).toHaveBeenCalledWith(1);
  });
  it('empty month and error', async () => {
    const r = await renderUi(<InsightsView which={0} onWhich={jest.fn()} report={{ ...report, current: { ...report.current, delivered: 0, sales: 0 } }} loading={false} error={false} stats={undefined} followers={[]} />);
    expect(screen.getByTestId('insights-empty')).toBeTruthy();
    await r.rerender(<InsightsView which={0} onWhich={jest.fn()} report={undefined} loading={false} error stats={undefined} followers={[]} />);
    expect(screen.getByTestId('insights-error')).toBeTruthy();
  });
});

describe("I've arrived from Home picks that stop", () => {
  const deps = (o: Partial<ArriveDeps> = {}): ArriveDeps => ({
    locationAllowed: async () => true, getPosition: async () => ({ lat: 18.51, lng: 73.84 }), send: jest.fn(async () => ({ event_id: 'e', followers: 54 })),
    undo: jest.fn(), onDone: jest.fn(), openSettings: jest.fn(), ...o,
  });
  it('no GPS match: the tapped stop is selected', async () => {
    await renderUi(<ArriveSheet visible stops={[stop(), sahyadri]} preferStopId="sh" onClose={jest.fn()} deps={deps()} now={() => at('08:50')} />, { mode: 'vendor' });
    await waitFor(() => expect(screen.getByTestId('none-nearby')).toBeTruthy());
    expect(screen.getByTestId('send-arrival').props.accessibilityState.disabled).toBe(false);
    expect(screen.getByTestId('arrive-stop-sh').props.accessibilityState.selected).toBe(true);
  });
  it('GPS finds a stop: GPS wins', async () => {
    await renderUi(<ArriveSheet visible stops={[stop(), sahyadri]} preferStopId="sh" onClose={jest.fn()} deps={deps({ getPosition: async () => ({ lat: 18.4895, lng: 73.8215 }) })} now={() => at('08:10')} />, { mode: 'vendor' });
    await waitFor(() => expect(screen.getByText('Where are you?')).toBeTruthy());
    expect(screen.getByTestId('arrive-stop-gp').props.accessibilityState.selected).toBe(true);
  });
});
