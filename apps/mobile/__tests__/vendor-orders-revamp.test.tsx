import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { useState } from 'react';
import { Pressable } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { OrderLine, VendorOrder } from '@sabzi/shared';
import { renderUi } from '../src/test/render';
import { VendorOrdersView, segmentFromParam } from '../src/features/vendor-orders/VendorOrdersView';
import { runAcceptAll } from '../src/features/vendor-orders/AcceptAll';
import { packKey } from '../src/features/vendor-orders/packTicks';
import { OrderDetailView, orderTimeline } from '../src/features/vendor-orders/OrderDetailView';
import { NewOrderAlert, arrivedOrders } from '../src/features/vendor-orders/NewOrderAlert';

jest.setTimeout(20_000);

// Saturday 21 Nov 2026, 7:30 PM IST. Visit: tomorrow (Sunday) 8:00–8:45 AM IST at Green Park, Gate 1.
const evening = new Date('2026-11-21T14:00:00Z');
const duringVisit = new Date('2026-11-22T02:40:00Z');
const VISIT = { slot_date: '2026-11-22', slot_start: '2026-11-22T02:30:00Z', slot_end: '2026-11-22T03:15:00Z', cutoff_at: '2026-11-21T17:00:00Z' };
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const T = U(901);
const C = U(902);
const line = (o: Partial<OrderLine> = {}): OrderLine => ({ item_id: T, name: 'Tomato', image_path: null, unit: 'kg', qty: 1.5, unit_price: 40, vendor_price: null, line_total: 60, ...o });
const coriander = (qty = 2) => line({ item_id: C, name: 'Coriander', unit: 'bunch', qty, unit_price: 10, line_total: 10 * qty });

let seq = 0;
const order = (o: Partial<VendorOrder> = {}): VendorOrder => ({
  id: U(++seq), number: `K7Q2M${seq}`, status: 'placed', buyer_name: 'Priya Kulkarni', buyer_ref: 'b1',
  society_id: 'gp', society_name: 'Green Park Residency', stop_id: 'stop-gp', gate_name: 'Gate 1',
  fulfilment: 'door', address: { label: 'home', tower: 'B', flat_no: '304' }, ...VISIT,
  buyer_note: null, vendor_note: null, total: 80, final_amount: null, created_at: '2026-11-21T10:00:00Z',
  answered_at: null, delivered_at: null, missed_reason: null, last_actor: 'buyer', lines: [line(), coriander()], ...o,
});

const view = (orders: VendorOrder[], o: Partial<Parameters<typeof VendorOrdersView>[0]> = {}) => (
  <VendorOrdersView orders={orders} loading={false} now={evening} segment="new" onSegment={jest.fn()} onAnswer={jest.fn(async () => ({ status: 'confirmed' }))} onMark={jest.fn(async () => undefined)} onShareQr={jest.fn()} {...o} />
);

beforeEach(async () => {
  seq = 0;
  await AsyncStorage.clear();
});

describe('Orders segments', () => {
  it('deep links map old and new tab names', () => {
    expect(segmentFromParam(undefined)).toBe('new');
    expect(segmentFromParam('confirmed')).toBe('handover');
    expect(segmentFromParam('handover')).toBe('handover');
    expect(segmentFromParam('pack')).toBe('pack');
    expect(segmentFromParam('past')).toBe('past');
    expect(segmentFromParam('nonsense')).toBe('new');
  });

  it('the segment control switches segment', async () => {
    const onSegment = jest.fn();
    await renderUi(view([order()], { onSegment }), { mode: 'vendor' });
    await fireEvent.press(screen.getByTestId('vo-segments-pack'));
    expect(onSegment).toHaveBeenCalledWith('pack');
  });
});

describe('Accept all', () => {
  it('runs every order and returns only the failures', async () => {
    const orders = [order(), order(), order()];
    const answer = jest.fn(async (p: { order_id: string }) => {
      if (p.order_id === U(2)) throw new Error('This order is closed.');
      return { status: 'confirmed' };
    });
    const progress: number[] = [];
    const failed = await runAcceptAll(orders, answer as never, (n) => progress.push(n));
    expect(answer).toHaveBeenCalledTimes(3);
    expect(answer).toHaveBeenCalledWith({ order_id: U(1), action: 'accept', note: null });
    expect(progress).toEqual([1, 2, 3]);
    expect(failed.map((f) => [f.order.id, f.message])).toEqual([[U(2), 'This order is closed.']]);
  });

  it('hidden with fewer than 2 orders that need no reply', async () => {
    await renderUi(view([order(), order({ buyer_note: 'Ring twice' }), order({ status: 'price_changed' })]), { mode: 'vendor' });
    expect(screen.queryByText(/Accept all/)).toBeNull();
  });

  it('leaves out orders with a buyer note, says so, accepts the rest', async () => {
    const onAnswer = jest.fn(async () => ({ status: 'confirmed' }));
    const orders = [order(), order({ total: 1200 }), order({ buyer_note: 'Fresh spinach?' })];
    await renderUi(view(orders, { onAnswer }), { mode: 'vendor' });
    const btn = screen.getByText('Accept all 2 · ₹1,280');
    await fireEvent.press(btn);
    expect(screen.getByText('2 orders will be accepted. Buyers are told straight away.')).toBeTruthy();
    expect(screen.getByText('1 order has a note that needs your reply. Answer it yourself.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Accept 2 orders'));
    await waitFor(() => expect(onAnswer).toHaveBeenCalledTimes(2));
    expect(onAnswer).not.toHaveBeenCalledWith(expect.objectContaining({ order_id: U(3) }));
    expect(await screen.findByText('2 orders accepted. Buyers have been told.')).toBeTruthy();
  });

  it('a failure keeps the sheet open and retries only the failed order', async () => {
    let fail = true;
    const onAnswer = jest.fn(async (p: { order_id: string }) => {
      if (p.order_id === U(2) && fail) throw new Error('Network down');
      return { status: 'confirmed' };
    });
    await renderUi(view([order(), order({ buyer_name: 'Arjun Mehta' })], { onAnswer: onAnswer as never }), { mode: 'vendor' });
    await fireEvent.press(screen.getByText(/Accept all 2/));
    await fireEvent.press(screen.getByText('Accept 2 orders'));
    expect(await screen.findByText("1 order couldn't be accepted:")).toBeTruthy();
    expect(screen.getByText('Arjun · ₹80: Network down')).toBeTruthy();
    fail = false;
    onAnswer.mockClear();
    await fireEvent.press(screen.getByText('Try these again'));
    await waitFor(() => expect(onAnswer).toHaveBeenCalledTimes(1));
    expect(onAnswer).toHaveBeenCalledWith({ order_id: U(2), action: 'accept', note: null });
  });
});

describe('Pack checklist', () => {
  it('ticks lines, shows progress and keeps ticks on this phone', async () => {
    const orders = [order({ status: 'confirmed' }), order({ status: 'confirmed', lines: [line({ qty: 1 })] })];
    const r = await renderUi(view(orders, { segment: 'pack' }), { mode: 'vendor' });
    const card = screen.getByTestId(/^carry-progress-/);
    expect(card.props.children).toBe('0 of 2 packed');
    expect(screen.getByTestId('carry-qty-Tomato').props.children).toBe('2.5 kg');
    await fireEvent.press(screen.getByTestId('carry-line-Tomato'));
    expect(screen.getByTestId('carry-ticked-Tomato')).toBeTruthy();
    expect(screen.getByTestId('carry-line-Tomato').props.accessibilityState.checked).toBe(true);
    expect(screen.getByTestId(/^carry-progress-/).props.children).toBe('1 of 2 packed');
    const keys = await AsyncStorage.getAllKeys();
    const k = keys.find((x) => x.startsWith('pheri.vendor.pack.'))!;
    expect(JSON.parse((await AsyncStorage.getItem(k))!)).toHaveLength(1);
    await r.unmount();
    // reopen: the tick is still there
    await renderUi(view(orders, { segment: 'pack' }), { mode: 'vendor' });
    expect(await screen.findByTestId('carry-ticked-Tomato')).toBeTruthy();
    // untick
    await fireEvent.press(screen.getByTestId('carry-line-Tomato'));
    expect(screen.queryByTestId('carry-ticked-Tomato')).toBeNull();
    expect(packKey('x')).toBe('pheri.vendor.pack.x');
  });

  it('every checklist row is a 56 dp target', async () => {
    await renderUi(view([order({ status: 'confirmed' })], { segment: 'pack' }), { mode: 'vendor' });
    const { flat } = jest.requireActual('../src/test/render');
    const style = screen.getByTestId('carry-line-Tomato').props.style;
    expect(flat(typeof style === 'function' ? style({ pressed: false }) : style).minHeight).toBeGreaterThanOrEqual(56);
  });
});

describe('Hand over', () => {
  it('pickups first, then towers in natural order, then doors with no tower', async () => {
    const orders = [
      order({ status: 'confirmed', address: { label: null, tower: 'B-10', flat_no: '1' } }),
      order({ status: 'confirmed', address: { label: null, tower: null, flat_no: '7' } }),
      order({ status: 'confirmed', fulfilment: 'pickup' }),
      order({ status: 'confirmed', address: { label: null, tower: 'B-2', flat_no: '5' } }),
    ];
    await renderUi(view(orders, { segment: 'handover', now: duringVisit }), { mode: 'vendor' });
    const groups = screen.getAllByTestId(/^handover-group-/).map((g) => g.props.testID);
    expect(groups).toEqual(['handover-group-pickup', 'handover-group-tower:B-2', 'handover-group-tower:B-10', 'handover-group-tower:']);
    expect(within(screen.getByTestId('handover-group-pickup')).getByText('Pick up at gate')).toBeTruthy();
    expect(within(screen.getByTestId('handover-group-tower:B-2')).getByText('Tower B-2')).toBeTruthy();
    expect(screen.getByText('Door, no tower')).toBeTruthy();
  });

  it('tapping a row opens the order', async () => {
    const onOpen = jest.fn();
    await renderUi(view([order({ status: 'confirmed' })], { segment: 'handover', now: duringVisit, onOpen }), { mode: 'vendor' });
    await fireEvent.press(screen.getByTestId(`open-order-${U(1)}`));
    expect(onOpen).toHaveBeenCalledWith(U(1));
  });
});

describe('Order detail', () => {
  const detail = (o: VendorOrder, now: Date, extra: Partial<Parameters<typeof OrderDetailView>[0]> = {}) => (
    <OrderDetailView o={o} now={now} onAnswer={jest.fn(async () => ({ status: 'confirmed' }))} onMark={jest.fn(async () => undefined)} onDone={jest.fn()} {...extra} />
  );

  it('new order: number, status, first name only, note, lines, pay reminder, Accept', async () => {
    const onAnswer = jest.fn(async () => ({ status: 'confirmed' }));
    const onDone = jest.fn();
    await renderUi(detail(order({ buyer_note: 'Ring the bell' }), evening, { onAnswer, onDone }), { mode: 'vendor' });
    expect(screen.getByText('#K7Q2M1')).toBeTruthy();
    expect(screen.getByTestId('detail-status').props.children).toBe('New');
    expect(screen.getByText('Priya')).toBeTruthy();
    expect(screen.queryByText(/Kulkarni/)).toBeNull();
    expect(within(screen.getByTestId('detail-note')).getByText('“Ring the bell”')).toBeTruthy();
    expect(screen.getByText('1.5 kg × Tomato')).toBeTruthy();
    expect(screen.getByText('The buyer pays you in cash or UPI on delivery.')).toBeTruthy();
    // a buyer note: Accept asks for a reply first
    await fireEvent.press(screen.getByTestId(`accept-${U(1)}`));
    expect(screen.getByTestId(`accept-sheet-${U(1)}`)).toBeTruthy();
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it('accepted before the visit: says when it can be marked', async () => {
    await renderUi(detail(order({ status: 'confirmed', answered_at: '2026-11-21T10:30:00Z' }), evening), { mode: 'vendor' });
    expect(screen.getByTestId('detail-status').props.children).toBe('Accepted');
    expect(screen.getByTestId('detail-mark-later')).toBeTruthy();
    expect(screen.queryByTestId(`deliver-${U(1)}`)).toBeNull();
  });

  it('accepted during the visit: Delivered and Not delivered', async () => {
    const onMark = jest.fn(async () => undefined);
    await renderUi(detail(order({ status: 'confirmed' }), duringVisit, { onMark }), { mode: 'vendor' });
    await fireEvent.press(screen.getByTestId(`deliver-${U(1)}`));
    expect(onMark).toHaveBeenCalledWith([U(1)], 'delivered', undefined);
  });

  it('delivered: undo within 24 h', async () => {
    const onMark = jest.fn(async () => undefined);
    await renderUi(detail(order({ status: 'delivered', delivered_at: '2026-11-22T02:50:00Z' }), duringVisit, { onMark }), { mode: 'vendor' });
    await fireEvent.press(screen.getByTestId(`past-undo-btn-${U(1)}`));
    expect(onMark).toHaveBeenCalledWith([U(1)], 'reset');
  });

  it('timeline: placed, answered, delivered in IST', () => {
    const o = order({ status: 'delivered', created_at: '2026-11-21T03:42:00Z', answered_at: '2026-11-21T04:10:00Z', delivered_at: '2026-11-22T02:50:00Z' });
    const rows = orderTimeline(o, evening);
    expect(rows.map((r) => r.label)).toEqual(['Placed', 'Accepted', 'Delivered']);
    expect(rows[0]!.at).toContain('9:12 AM');
    expect(rows[2]!.at).toContain('8:20 AM');
    expect(orderTimeline(order({ status: 'rejected', answered_at: '2026-11-21T04:10:00Z' }), evening).map((r) => r.label)).toEqual(['Placed', 'Rejected']);
    expect(orderTimeline(order(), evening)).toHaveLength(1);
  });
});

describe('In-app new order alert', () => {
  it('the first list alerts nothing; a new placed order alerts', () => {
    const a = order();
    const b = order({ created_at: '2026-11-21T11:00:00Z' });
    expect(arrivedOrders(null, [a])).toEqual([]);
    expect(arrivedOrders(new Set([a.id]), [a, b]).map((o) => o.id)).toEqual([b.id]);
    expect(arrivedOrders(new Set([a.id]), [a, order({ status: 'confirmed' })])).toEqual([]);
  });

  it('shows a banner for a new order, opens it, and hides after 8 s', async () => {
    jest.useFakeTimers();
    try {
      const onView = jest.fn();
      const a = order();
      const b = order({ buyer_name: 'Arjun Mehta', total: 240 });
      const c = order({ buyer_name: 'Meera Joshi' });
      const queue = [b, c];
      function Harness() {
        const [list, setList] = useState<VendorOrder[]>([a]);
        return (
          <>
            <Pressable testID="add" onPress={() => setList((l) => [...l, queue[l.length - 1]!])} />
            <NewOrderAlert orders={list} onView={onView} />
          </>
        );
      }
      await renderUi(<Harness />, { mode: 'vendor' });
      expect(screen.queryByTestId('new-order-alert')).toBeNull();
      await fireEvent.press(screen.getByTestId('add'));
      expect(screen.getByText('New order from Arjun · ₹240 · Green Park 8:00 AM')).toBeTruthy();
      await fireEvent.press(screen.getByTestId('new-order-alert'));
      expect(onView).toHaveBeenCalledWith(b.id);
      expect(screen.queryByTestId('new-order-alert')).toBeNull();
      await fireEvent.press(screen.getByTestId('add'));
      expect(screen.getByTestId('new-order-alert')).toBeTruthy();
      await act(async () => {
        jest.advanceTimersByTime(8000);
      });
      expect(screen.queryByTestId('new-order-alert')).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('New order push (revamp 4/4)', () => {
  it('a tap opens that order; without an id, the Orders tab', () => {
    const { notificationTarget } = jest.requireActual('../src/features/buyer/notificationCopy') as typeof import('../src/features/buyer/notificationCopy');
    const n = (payload: Record<string, string>) => ({ id: 'n', type: 'vendor_new_order', payload, sent_at: '', opened_at: null }) as never;
    expect(notificationTarget(n({ order_id: 'o1' }))).toEqual({ pathname: '/vendor/order/[id]', params: { id: 'o1' } });
    expect(notificationTarget(n({}))).toEqual({ pathname: '/(vendor)/orders' });
  });

  it('only a signed-in vendor follows the tap', () => {
    const { tapDecision } = jest.requireActual('../src/features/notifications/notificationTap') as typeof import('../src/features/notifications/notificationTap');
    const data = { type: 'vendor_new_order', order_id: 'o1' };
    expect(tapDecision(data, { status: 'signedIn', role: 'vendor' })).toEqual({ kind: 'go' });
    expect(tapDecision(data, { status: 'signedIn', role: 'buyer' })).toEqual({ kind: 'ignore' });
    expect(tapDecision(data, { status: 'signedOut', role: null })).toEqual({ kind: 'ignore' });
  });

  it('an order the push banner announced is not announced again by the in-app banner', () => {
    const { markOrderAnnounced } = jest.requireActual('../src/features/vendor-orders/NewOrderAlert') as typeof import('../src/features/vendor-orders/NewOrderAlert');
    const a = order();
    const b = order();
    markOrderAnnounced(b.id);
    expect(arrivedOrders(new Set([a.id]), [a, b])).toEqual([]);
  });
});
