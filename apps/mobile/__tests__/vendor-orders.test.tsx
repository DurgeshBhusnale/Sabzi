import { act, fireEvent, screen, within } from '@testing-library/react-native';
import type { Category, OrderLine, VendorOrder } from '@sabzi/shared';
import { renderUi } from '../src/test/render';
import { VendorOrdersView } from '../src/features/vendor-orders/VendorOrdersView';
import { UnmarkedOrdersCard } from '../src/features/vendor-orders/UnmarkedOrdersCard';
import { SkipStopDialog } from '../src/features/vendor-orders/SkipStopDialog';
import { VendorTabBar } from '../src/features/vendor-orders/VendorTabBar';
import { parseFinalAmount } from '../src/features/vendor-orders/DeliveryList';
import {
  groupByVisit,
  handoverText,
  openOrdersForStop,
  repriceEffect,
  repricePayload,
  repriceTotal,
  skipAllWarning,
  skipWarning,
  toAnswerCount,
  unmarkedCount,
  visitForStop,
  whatToCarry,
} from '../src/features/vendor-orders/logic';
import { HomeView, nextAction } from '../src/features/vendor/HomeView';
import type { TodayStop } from '../src/features/vendor/arrival';
import type { MyVendor } from '../src/features/vendor/api';
import { Home } from 'lucide-react-native';

// Saturday 21 Nov 2026, 7:30 PM IST. Visit: tomorrow (Sunday) 8:00–8:45 AM IST at Green Park, Gate 1.
const evening = new Date('2026-11-21T14:00:00Z');
const duringVisit = new Date('2026-11-22T02:40:00Z'); // 8:10 AM IST Sunday
const VISIT = { slot_date: '2026-11-22', slot_start: '2026-11-22T02:30:00Z', slot_end: '2026-11-22T03:15:00Z', cutoff_at: '2026-11-21T17:00:00Z' };

/** Order and item ids are UUIDs (the Zod schema checks them). */
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const T = U(901);
const C = U(902);
const line = (o: Partial<OrderLine> = {}): OrderLine => ({ item_id: T, name: 'Tomato', image_path: null, unit: 'kg', qty: 1.5, unit_price: 40, vendor_price: null, line_total: 60, ...o });
const coriander = (qty = 2) => line({ item_id: C, name: 'Coriander', unit: 'bunch', qty, unit_price: 10, line_total: 10 * qty });

let seq = 0;
const order = (o: Partial<VendorOrder> = {}): VendorOrder => ({
  id: U(++seq), number: 'K7Q2M9', status: 'placed', buyer_name: 'Priya Kulkarni', buyer_ref: 'b1',
  society_id: 'gp', society_name: 'Green Park Residency', stop_id: 'stop-gp', gate_name: 'Gate 1',
  fulfilment: 'door', address: { label: 'home', tower: 'B', flat_no: '304' }, ...VISIT,
  buyer_note: 'Ring the bell', vendor_note: null, total: 80, final_amount: null, created_at: '2026-11-21T10:00:00Z',
  answered_at: null, delivered_at: null, missed_reason: null, last_actor: 'buyer', lines: [line(), coriander()], ...o,
});

const view = (orders: VendorOrder[] | undefined, o: Partial<Parameters<typeof VendorOrdersView>[0]> = {}) => (
  <VendorOrdersView orders={orders} loading={false} now={evening} segment="new" onSegment={jest.fn()} onAnswer={jest.fn(async () => ({ status: 'confirmed' }))} onMark={jest.fn(async () => undefined)} onShareQr={jest.fn()} {...o} />
);

beforeEach(() => {
  seq = 0;
});

// ---------------------------------------------------------------- rules
describe('vendor orders rules', () => {
  it('groups orders by visit (society + day + time), in time order', () => {
    const later = { slot_date: '2026-11-23', slot_start: '2026-11-23T02:30:00Z', slot_end: '2026-11-23T03:15:00Z' };
    const visits = groupByVisit([order({ ...later }), order(), order({ society_name: 'Sahyadri Heights', stop_id: 'stop-sh', society_id: 'sh' }), order()]);
    expect(visits.map((v) => [v.stop_id, v.slot_date, v.orders.length])).toEqual([
      ['stop-gp', '2026-11-22', 2],
      ['stop-sh', '2026-11-22', 1],
      ['stop-gp', '2026-11-23', 1],
    ]);
  });

  it('what to carry: quantities summed per item over accepted orders only', () => {
    const carry = whatToCarry([
      order({ status: 'confirmed', lines: [line({ qty: 1.5 }), coriander(2)] }),
      order({ status: 'delivered', lines: [line({ qty: 0.75, line_total: 30 }), coriander(1)] }),
      order({ status: 'placed', lines: [line({ qty: 5 })] }),
      order({ status: 'rejected', lines: [coriander(9)] }),
    ]);
    expect(carry.map((c) => [c.name, c.label, c.orders])).toEqual([
      ['Coriander', '3 bunches', 2],
      ['Tomato', '2.25 kg', 2],
    ]);
  });

  it('pick up or door with flat and label', () => {
    expect(handoverText(order({ fulfilment: 'pickup' }))).toBe('Pick up at gate');
    expect(handoverText(order())).toBe('Door: B-304 (Home)');
    expect(handoverText(order({ address: { label: null, tower: null, flat_no: '12' } }))).toBe('Door: 12');
  });

  it('a higher price asks the buyer again; lower prices confirm', () => {
    const lines = [line(), coriander()];
    expect(repriceEffect(lines, { [T]: 45, [C]: 10 })).toBe('raise');
    expect(repriceEffect(lines, { [T]: 35, [C]: 12 })).toBe('raise');
    expect(repriceEffect(lines, { [T]: 35, [C]: 10 })).toBe('lower');
    expect(repriceEffect(lines, { [T]: 40, [C]: 10 })).toBe('none');
    expect(repriceTotal(lines, { [T]: 45, [C]: 10 })).toBe(Math.round(45 * 1.5) + 20);
    expect(repricePayload(lines, { [T]: 45 })).toEqual([{ item_id: T, price: 45 }, { item_id: C, price: 10 }]);
  });

  it('counts: to answer, open for a stop, unmarked after the visit', () => {
    const orders = [order(), order({ status: 'price_changed' }), order({ status: 'confirmed' }), order({ status: 'rejected' }), order({ stop_id: 'other' })];
    expect(toAnswerCount(orders, evening)).toBe(3 - 1); // placed only (two placed at stop-gp/other), not price_changed
    expect(toAnswerCount(orders, duringVisit)).toBe(0); // the visit started: they are no longer answerable
    expect(openOrdersForStop(orders, 'stop-gp', '2026-11-22')).toBe(3);
    expect(openOrdersForStop(orders, 'stop-gp', '2026-11-23')).toBe(0);
    const afterVisit = new Date('2026-11-22T05:00:00Z');
    expect(unmarkedCount([order({ status: 'confirmed' }), order({ status: 'delivered' })], afterVisit)).toBe(1);
    expect(unmarkedCount([order({ status: 'confirmed' })], duringVisit)).toBe(0); // visit not over yet
    expect(unmarkedCount([order({ status: 'confirmed' })], new Date('2026-11-24T00:00:00Z'))).toBe(0); // window closed
    expect(visitForStop([order({ status: 'confirmed' }), order(), order({ status: 'confirmed', stop_id: 'x' })], 'stop-gp', '2026-11-22')).toHaveLength(1);
  });

  it('final amount: whole rupees only', () => {
    expect(parseFinalAmount(' 112 ')).toBe(112);
    expect(parseFinalAmount('11.5')).toBeNull();
    expect(parseFinalAmount('abc')).toBeNull();
    expect(parseFinalAmount('123456')).toBeNull();
  });
});

// ---------------------------------------------------------------- states
describe('V-13 Orders: states', () => {
  it('loading skeleton', async () => {
    await renderUi(view(undefined, { loading: true }), { mode: 'vendor' });
    expect(screen.getByTestId('vo-loading')).toBeTruthy();
  });
  it('error with retry', async () => {
    const onRetry = jest.fn();
    await renderUi(view(undefined, { error: true, onRetry }));
    expect(screen.getByText("Couldn't load your orders.")).toBeTruthy();
    await fireEvent.press(screen.getByText('Retry'));
    expect(onRetry).toHaveBeenCalled();
  });
  it('offline without saved data', async () => {
    await renderUi(view(undefined, { offline: true }));
    expect(screen.getByTestId('vo-offline')).toBeTruthy();
    expect(screen.getByText('Connect to the internet to see new orders.')).toBeTruthy();
  });
  it('empty New offers the QR code; empty Pack and Hand over explain', async () => {
    const onShareQr = jest.fn();
    await renderUi(view([], { onShareQr }));
    expect(screen.getByText('No new orders')).toBeTruthy();
    await fireEvent.press(screen.getByText('Share my QR code'));
    expect(onShareQr).toHaveBeenCalled();
    expect(screen.getByText("No new orders. We'll ring you when one comes in.")).toBeTruthy();
    await renderUi(view([], { segment: 'pack' }));
    expect(screen.getByTestId('vo-pack-empty')).toBeTruthy();
    await renderUi(view([], { segment: 'handover' }));
    expect(screen.getByTestId('vo-handover-empty')).toBeTruthy();
  });
  it('saved data with a failed refresh shows a banner, not an error screen', async () => {
    await renderUi(view([order()], { error: true }));
    expect(screen.getByTestId('vo-error-banner')).toBeTruthy();
    expect(screen.getByTestId(`new-order-${U(1)}`)).toBeTruthy();
  });
});

// ---------------------------------------------------------------- New
describe('V-13 Orders: New', () => {
  it('compact card: first name, hand-over, items and total, first lines, note chip, reply by; segment counts', async () => {
    await renderUi(view([order(), order({ status: 'price_changed', buyer_name: 'Arjun Mehta', vendor_note: 'Tomatoes went up' })]), { mode: 'vendor' });
    expect(screen.getByText('New (1)')).toBeTruthy();
    expect(screen.getByText('Tomorrow morning')).toBeTruthy();
    expect(screen.getByText('8:00–8:45 AM · Gate 1 · Green Park')).toBeTruthy();
    expect(screen.getByText(/Reply before 8:00 AM tomorrow/)).toBeTruthy();
    const card = within(screen.getByTestId(`new-order-${U(1)}`));
    expect(card.getByText('Priya')).toBeTruthy();
    expect(card.queryByText('Priya Kulkarni')).toBeNull();
    expect(card.getByText('Door: B-304 (Home)')).toBeTruthy();
    expect(card.getByText('2 items · ₹80')).toBeTruthy();
    expect(card.getByTestId(`order-lines-${U(1)}`).props.children).toBe('1.5 kg × Tomato · 2 bunches × Coriander');
    expect(card.getByTestId(`note-chip-${U(1)}`)).toBeTruthy();
    expect(card.getByText('Reply by 10:30 PM')).toBeTruthy();
    // price raised: waiting for the buyer, no Accept, can still say no
    const waiting = within(screen.getByTestId(`new-order-${U(2)}`));
    expect(waiting.getByText('Waiting for Arjun to accept the new price')).toBeTruthy();
    expect(waiting.queryByTestId(`accept-${U(2)}`)).toBeNull();
    expect(waiting.getByText('Your note: “Tomatoes went up”')).toBeTruthy();
    expect(waiting.getByTestId(`reject-${U(2)}`)).toBeTruthy();
  });

  it('no Note chip without a buyer note; tapping the card opens the order', async () => {
    const onOpen = jest.fn();
    await renderUi(view([order({ buyer_note: null })], { onOpen }), { mode: 'vendor' });
    expect(screen.queryByTestId(`note-chip-${U(1)}`)).toBeNull();
    await fireEvent.press(screen.getByTestId(`open-order-${U(1)}`));
    expect(onOpen).toHaveBeenCalledWith(U(1));
  });

  it('vendor primary buttons are 56 dp', async () => {
    await renderUi(view([order()]), { mode: 'vendor' });
    const { flat } = jest.requireActual('../src/test/render');
    expect(flat(screen.getByTestId(`accept-${U(1)}`).props.style).minHeight).toBeGreaterThanOrEqual(56);
    const more = flat(screen.getByTestId(`more-${U(1)}`).props.style);
    expect(more.width).toBeGreaterThanOrEqual(56);
    expect(more.height).toBeGreaterThanOrEqual(56);
  });

  it('accept with a note is behind ⋯ (no buyer note)', async () => {
    const onAnswer = jest.fn(async () => ({ status: 'confirmed' }));
    await renderUi(view([order({ buyer_note: null })], { onAnswer }), { mode: 'vendor' });
    await fireEvent.press(screen.getByTestId(`more-${U(1)}`));
    expect(screen.getByText("Priya's order")).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`action-accept-note-${U(1)}`));
    expect(screen.getByText("Accept Priya's order?")).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId(`accept-note-${U(1)}`), 'Coriander is small today');
    await fireEvent.press(screen.getByTestId(`accept-send-${U(1)}`));
    expect(onAnswer).toHaveBeenCalledWith({ order_id: U(1), action: 'accept', note: 'Coriander is small today' });
    expect(await screen.findByText('Order accepted. Priya has been told.')).toBeTruthy();
  });

  it('Accept is one tap when the buyer left no note', async () => {
    const onAnswer = jest.fn(async () => ({ status: 'confirmed' }));
    await renderUi(view([order({ buyer_note: null })], { onAnswer }), { mode: 'vendor' });
    await fireEvent.press(screen.getByTestId(`accept-${U(1)}`));
    expect(screen.queryByTestId(`accept-sheet-${U(1)}`)).toBeNull();
    expect(onAnswer).toHaveBeenCalledWith({ order_id: U(1), action: 'accept', note: null });
    expect(await screen.findByText('Order accepted. Priya has been told.')).toBeTruthy();
  });

  it('a failed one-tap accept shows the error inside that card', async () => {
    const onAnswer = jest.fn(async () => {
      throw new Error('This order is closed.');
    });
    await renderUi(view([order({ buyer_note: null }), order({ buyer_note: null, buyer_name: 'Arjun Mehta' })], { onAnswer }), { mode: 'vendor' });
    await fireEvent.press(screen.getByTestId(`accept-${U(2)}`));
    const card = within(screen.getByTestId(`new-order-${U(2)}`));
    expect(await card.findByText('This order is closed.')).toBeTruthy();
    expect(within(screen.getByTestId(`new-order-${U(1)}`)).queryByText('This order is closed.')).toBeNull();
  });

  it('a buyer note shows in the accept sheet and needs a reply', async () => {
    const onAnswer = jest.fn(async () => ({ status: 'confirmed' }));
    await renderUi(view([order({ buyer_note: 'Is the spinach fresh?' })], { onAnswer }), { mode: 'vendor' });
    await fireEvent.press(screen.getByTestId(`accept-${U(1)}`));
    expect(within(screen.getByTestId(`buyer-note-${U(1)}`)).getByText('“Is the spinach fresh?”')).toBeTruthy();
    expect(screen.getByText('Reply to the buyer')).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`accept-send-${U(1)}`));
    expect(onAnswer).not.toHaveBeenCalled();
    expect(screen.getByText('The buyer asked something. Write a reply first.')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId(`accept-note-${U(1)}`), 'Yes, picked this morning');
    await fireEvent.press(screen.getByTestId(`accept-send-${U(1)}`));
    expect(onAnswer).toHaveBeenCalledWith({ order_id: U(1), action: 'accept', note: 'Yes, picked this morning' });
  });

  it('a buyer note shows in the reject and change price sheets; change price needs a reply too', async () => {
    const onAnswer = jest.fn(async () => ({ status: 'confirmed' }));
    await renderUi(view([order()], { onAnswer }), { mode: 'vendor' });
    await fireEvent.press(screen.getByTestId(`more-${U(1)}`));
    await fireEvent.press(screen.getByTestId(`reject-${U(1)}`));
    expect(screen.getByTestId(`buyer-note-${U(1)}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`more-${U(1)}`));
    await fireEvent.press(screen.getByTestId(`reprice-${U(1)}`));
    expect(screen.getByTestId(`buyer-note-${U(1)}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('reprice-open-Tomato'));
    await fireEvent.press(screen.getByTestId('reprice-stepper-wheel-row-30'));
    await fireEvent.press(screen.getByTestId('reprice-use'));
    await fireEvent.press(screen.getByTestId(`reprice-send-${U(1)}`));
    expect(onAnswer).not.toHaveBeenCalled();
    expect(screen.getByText('The buyer asked something. Write a reply first.')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId(`reprice-note-${U(1)}`), 'Will ring the bell');
    await fireEvent.press(screen.getByTestId(`reprice-send-${U(1)}`));
    expect(onAnswer).toHaveBeenCalledWith({ order_id: U(1), action: 'reprice', note: 'Will ring the bell', prices: [{ item_id: T, price: 30 }, { item_id: C, price: 10 }] });
  });

  it('reject needs a note; a quick chip fills it', async () => {
    const onAnswer = jest.fn(async () => ({ status: 'rejected' }));
    await renderUi(view([order()], { onAnswer }), { mode: 'vendor' });
    await fireEvent.press(screen.getByTestId(`more-${U(1)}`));
    await fireEvent.press(screen.getByTestId(`reject-${U(1)}`));
    await fireEvent.press(screen.getByTestId(`reject-send-${U(1)}`));
    expect(onAnswer).not.toHaveBeenCalled();
    expect(screen.getByText('Tell the buyer why, or tap a reason.')).toBeTruthy();
    expect(screen.getByText('Not coming that day')).toBeTruthy();
    expect(screen.getByText('Too far')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('reject-chip-Out of stock'));
    await fireEvent.press(screen.getByTestId(`reject-send-${U(1)}`));
    expect(onAnswer).toHaveBeenCalledWith({ order_id: U(1), action: 'reject', note: 'Out of stock' });
    expect(await screen.findByText('Order rejected. The buyer has been told.')).toBeTruthy();
  });

  it('reject shows the server error and keeps the sheet open', async () => {
    const onAnswer = jest.fn(async () => {
      throw new Error('This order is closed.');
    });
    await renderUi(view([order()], { onAnswer }), { mode: 'vendor' });
    await fireEvent.press(screen.getByTestId(`more-${U(1)}`));
    await fireEvent.press(screen.getByTestId(`reject-${U(1)}`));
    await fireEvent.changeText(screen.getByTestId(`reject-note-${U(1)}`), 'Sorry, out of tomatoes');
    await fireEvent.press(screen.getByTestId(`reject-send-${U(1)}`));
    expect(await screen.findByText('This order is closed.')).toBeTruthy();
    expect(screen.getByTestId(`reject-sheet-${U(1)}`)).toBeTruthy();
  });

  it('change price: raising a price says the buyer must accept it again', async () => {
    const onAnswer = jest.fn(async () => ({ status: 'price_changed' }));
    await renderUi(view([order({ buyer_note: null })], { onAnswer }), { mode: 'vendor' });
    await fireEvent.press(screen.getByTestId(`more-${U(1)}`));
    await fireEvent.press(screen.getByTestId(`reprice-${U(1)}`));
    expect(screen.getByText('Tomato · 1.5 kg')).toBeTruthy();
    expect(screen.getByText('Listed at ₹40 / kg')).toBeTruthy();
    expect(screen.getByTestId(`reprice-send-${U(1)}`).props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(screen.getByTestId('reprice-open-Tomato'));
    await fireEvent.press(screen.getByTestId('reprice-stepper-wheel-row-45'));
    await fireEvent.press(screen.getByTestId('reprice-use'));
    expect(screen.getByTestId('reprice-value-Tomato').props.children).toBe('₹45');
    expect(screen.getByText('You raised a price, so Priya must accept the new price before the order is confirmed.')).toBeTruthy();
    expect(screen.getByText('Ask buyer · ₹88')).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`reprice-send-${U(1)}`));
    expect(onAnswer).toHaveBeenCalledWith({ order_id: U(1), action: 'reprice', note: null, prices: [{ item_id: T, price: 45 }, { item_id: C, price: 10 }] });
    expect(await screen.findByText('New price sent. Waiting for Priya to accept.')).toBeTruthy();
  });

  it('change price: lowering confirms straight away, with an optional note', async () => {
    const onAnswer = jest.fn(async () => ({ status: 'confirmed' }));
    await renderUi(view([order({ buyer_note: null })], { onAnswer }), { mode: 'vendor' });
    await fireEvent.press(screen.getByTestId(`more-${U(1)}`));
    await fireEvent.press(screen.getByTestId(`reprice-${U(1)}`));
    await fireEvent.press(screen.getByTestId('reprice-open-Tomato'));
    await fireEvent.press(screen.getByTestId('reprice-stepper-wheel-row-30'));
    await fireEvent.press(screen.getByTestId('reprice-use'));
    expect(screen.getByTestId('reprice-lower')).toBeTruthy();
    expect(screen.queryByTestId('reprice-raise')).toBeNull();
    expect(screen.getByText('Accept at ₹65')).toBeTruthy();
    expect(screen.getByText('Note for the buyer (optional)')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId(`reprice-note-${U(1)}`), 'Tomatoes are cheaper today');
    await fireEvent.press(screen.getByTestId(`reprice-send-${U(1)}`));
    expect(onAnswer).toHaveBeenCalledWith({ order_id: U(1), action: 'reprice', note: 'Tomatoes are cheaper today', prices: [{ item_id: T, price: 30 }, { item_id: C, price: 10 }] });
    expect(await screen.findByText('Order accepted at the new price.')).toBeTruthy();
  });
});

// ---------------------------------------------------------------- Pack and Hand over
describe('V-13 Orders: Pack and Hand over', () => {
  const confirmed = () => [
    order({ status: 'confirmed', lines: [line({ qty: 1.5 }), coriander(2)] }),
    order({ status: 'confirmed', buyer_name: 'Arjun Mehta', fulfilment: 'pickup', lines: [line({ qty: 1, line_total: 40 })], total: 40 }),
    order({ status: 'placed', buyer_name: 'Meera Joshi' }),
  ];

  it('Pack before the visit: what to carry and a bag per order; Hand over during the visit', async () => {
    await renderUi(view(confirmed(), { segment: 'pack', now: evening }), { mode: 'vendor' });
    expect(screen.getByText('Pack (2)')).toBeTruthy();
    expect(screen.getByText('Hand over')).toBeTruthy();
    expect(screen.getByTestId('carry-qty-Tomato').props.children).toBe('2.5 kg');
    expect(screen.getByTestId('carry-qty-Coriander').props.children).toBe('2 bunches');
    expect(screen.getByTestId(`bag-${U(1)}`)).toBeTruthy();
    expect(screen.getByTestId(`bag-${U(2)}`)).toBeTruthy();
    expect(screen.queryByText('Meera')).toBeNull(); // still waiting: New only
    expect(screen.getByText('Hand over opens at 7:30 AM')).toBeTruthy();
    await renderUi(view(confirmed(), { segment: 'handover', now: duringVisit }), { mode: 'vendor' });
    expect(screen.getByText('Hand over (2)')).toBeTruthy();
    expect(screen.getByTestId(`deliver-row-${U(4)}`)).toBeTruthy();
    expect(screen.getByText('Green Park · Pick up at gate')).toBeTruthy();
  });

  it('Delivered with a 5 s undo (reset)', async () => {
    const onMark = jest.fn(async () => undefined);
    await renderUi(view(confirmed(), { segment: 'handover', now: duringVisit, onMark }), { mode: 'vendor' });
    await fireEvent.press(screen.getByTestId(`deliver-${U(1)}`));
    expect(onMark).toHaveBeenCalledWith([U(1)], 'delivered', undefined);
    expect(await screen.findByText('1 order marked delivered')).toBeTruthy();
    expect(screen.getByTestId('snackbar-countdown').props.children).toBe('5');
    await fireEvent.press(screen.getByText('Undo'));
    expect(onMark).toHaveBeenLastCalledWith([U(1)], 'reset', undefined);
  });

  it('Not delivered asks the reason in one tap', async () => {
    const onMark = jest.fn(async () => undefined);
    await renderUi(view(confirmed(), { segment: 'handover', now: duringVisit, onMark }), { mode: 'vendor' });
    await fireEvent.press(screen.getByTestId(`not-deliver-${U(1)}`));
    expect(screen.getByText("I couldn't get it")).toBeTruthy();
    expect(screen.getByText('Other reason')).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`reason-buyer_not_there-${U(1)}`));
    expect(onMark).toHaveBeenCalledWith([U(1)], 'not_delivered', { reason: 'buyer_not_there' });
    expect(await screen.findByText('Marked not delivered')).toBeTruthy();
  });

  it('Mark all delivered sends every pending order of the visit', async () => {
    const onMark = jest.fn(async () => undefined);
    await renderUi(view(confirmed(), { segment: 'handover', now: duringVisit, onMark }), { mode: 'vendor' });
    await fireEvent.press(screen.getByText('Mark all 2 delivered'));
    expect(onMark).toHaveBeenCalledWith([U(1), U(2)], 'delivered', undefined);
    expect(await screen.findByText('2 orders marked delivered')).toBeTruthy();
  });

  it('marked orders leave Confirmed straight away', async () => {
    const orders = [order({ status: 'confirmed' }), order({ status: 'delivered', delivered_at: '2026-11-22T02:50:00Z', buyer_name: 'Arjun Mehta' }),
      order({ status: 'not_delivered', delivered_at: '2026-11-22T02:50:00Z', missed_reason: 'other', buyer_name: 'Meera Joshi' })];
    await renderUi(view(orders, { segment: 'handover', now: duringVisit }), { mode: 'vendor' });
    expect(screen.getByTestId(`deliver-row-${U(1)}`)).toBeTruthy();
    expect(screen.queryByText('Arjun Mehta')).toBeNull();
    expect(screen.queryByText('Meera Joshi')).toBeNull();
  });

  it('Past: marked orders show at once, can be undone for 24 h, and weighed ones take a final amount', async () => {
    const onMark = jest.fn(async () => undefined);
    const past = [
      order({ status: 'delivered', delivered_at: '2026-11-22T02:50:00Z' }),
      order({ status: 'not_delivered', delivered_at: '2026-11-22T02:55:00Z', missed_reason: 'buyer_not_there', buyer_name: 'Arjun Mehta' }),
      order({ status: 'delivered', delivered_at: '2026-11-22T02:50:00Z', buyer_name: 'Meera Joshi', lines: [coriander(2)] }),
    ];
    await renderUi(view([], { segment: 'past', past, now: duringVisit, onMark }), { mode: 'vendor' });
    expect(screen.getByTestId(`past-${U(1)}`)).toBeTruthy();
    expect(screen.getByTestId(`past-${U(2)}`)).toBeTruthy();
    expect(screen.queryByTestId(`final-open-${U(3)}`)).toBeNull(); // bunches only: nothing to weigh
    await fireEvent.press(screen.getByTestId(`final-open-${U(1)}`));
    await fireEvent.changeText(screen.getByTestId(`final-input-${U(1)}`), 'abc');
    await fireEvent.press(screen.getByTestId(`final-save-${U(1)}`));
    expect(screen.getByText('Enter an amount in rupees.')).toBeTruthy();
    expect(onMark).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByTestId(`final-input-${U(1)}`), '112');
    await fireEvent.press(screen.getByTestId(`final-save-${U(1)}`));
    expect(onMark).toHaveBeenCalledWith([U(1)], 'delivered', { finalAmount: 112 });
    expect(within(screen.getByTestId(`past-${U(1)}`)).getByText('Not yet delivered')).toBeTruthy();
    expect(within(screen.getByTestId(`past-${U(2)}`)).getByText('Undo “Not delivered”')).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`past-undo-btn-${U(2)}`));
    expect(onMark).toHaveBeenLastCalledWith([U(2)], 'reset');
    expect(await screen.findByText('Moved back to Hand over. Mark it again when you hand it over.')).toBeTruthy();
  });

  it('Past: no undo after 24 hours', async () => {
    const past = [order({ status: 'delivered', delivered_at: '2026-11-22T02:50:00Z' })];
    await renderUi(view([], { segment: 'past', past, now: new Date('2026-11-23T03:00:00Z') }), { mode: 'vendor' });
    expect(screen.getByTestId(`past-${U(1)}`)).toBeTruthy();
    expect(screen.queryByTestId(`past-undo-btn-${U(1)}`)).toBeNull();
  });

  it('before the delivery window: nothing in Hand over yet, no buttons', async () => {
    await renderUi(view(confirmed(), { segment: 'handover', now: evening }), { mode: 'vendor' });
    expect(screen.getByTestId('vo-handover-empty')).toBeTruthy();
    expect(screen.getByText('Hand over opens 30 minutes before the visit.')).toBeTruthy();
    expect(screen.queryByTestId(`deliver-${U(1)}`)).toBeNull();
  });

  it('visit chips: Pack defaults to the next visit, All shows every visit', async () => {
    const later = { slot_date: '2026-11-23', slot_start: '2026-11-23T02:30:00Z', slot_end: '2026-11-23T03:15:00Z' };
    await renderUi(view([order({ status: 'confirmed' }), order({ status: 'confirmed', ...later, buyer_name: 'Arjun Mehta' })], { segment: 'pack', now: evening }), { mode: 'vendor' });
    expect(screen.getByTestId(`bag-${U(1)}`)).toBeTruthy();
    expect(screen.queryByTestId(`bag-${U(2)}`)).toBeNull();
    await fireEvent.press(screen.getByTestId('vo-filter-all'));
    expect(screen.getByTestId(`bag-${U(2)}`)).toBeTruthy();
  });

  it('New shows every visit by default; a visit chip narrows it', async () => {
    const later = { slot_date: '2026-11-23', slot_start: '2026-11-23T02:30:00Z', slot_end: '2026-11-23T03:15:00Z', cutoff_at: '2026-11-22T17:00:00Z' };
    await renderUi(view([order(), order({ ...later, buyer_name: 'Arjun Mehta' })]), { mode: 'vendor' });
    expect(screen.getByTestId(`new-order-${U(1)}`)).toBeTruthy();
    expect(screen.getByTestId(`new-order-${U(2)}`)).toBeTruthy();
    expect(screen.getByText('Tomorrow morning 8:00–8:45 AM · Green Park (1)')).toBeTruthy();
    await fireEvent.press(screen.getByText('Tomorrow morning 8:00–8:45 AM · Green Park (1)'));
    expect(screen.queryByTestId(`new-order-${U(2)}`)).toBeNull();
  });
});

// ---------------------------------------------------------------- Today, skip, tab badge
describe('Today, skip warning and tab badge use orders', () => {
  const vendor = { status: 'verified' } as MyVendor;
  const stop = { stopId: 'stop-gp', gateId: 'g', gateName: 'Gate 1', societyName: 'Green Park', lat: 0, lng: 0, windowStart: '08:00', windowEnd: '08:45', followers: 42, skipped: false, arrivedAt: null, leftAt: null, leavingAt: null, lastArrivalAt: null, arrivalEventId: null } as TodayStop;

  it('next action: new orders right after being live', () => {
    expect(nextAction({ published: false, live: false, done: false, newOrders: 2 })).toBe('orders');
    expect(nextAction({ published: true, live: true, done: false, newOrders: 2 })).toBe('live');
    expect(nextAction({ published: true, live: false, done: false, newOrders: 0 })).toBe('next_stop');
  });

  it('Home next step opens Orders when orders wait for an answer', async () => {
    const onOrders = jest.fn();
    await renderUi(<HomeView vendor={vendor} menu={null} stops={[stop]} stats={undefined} orders={[]} loading={false} now={evening} newOrders={2}
      actions={{ onSetMenu: jest.fn(), onEditMenu: jest.fn(), onAddPhoto: jest.fn(), onOpenLive: jest.fn(), onSendDeal: jest.fn(), onOrders, onArrive: jest.fn(), onStopMenu: jest.fn(), onWeek: jest.fn(), onInsights: jest.fn(), onShareQr: jest.fn(), onTogglePause: jest.fn(), onToggleHide: jest.fn() }} />, { mode: 'vendor' });
    expect(screen.getByText('2 new orders to answer')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('home-step-orders-cta'));
    expect(onOrders).toHaveBeenCalledTimes(1);
  });

  it('unmarked orders reminder counts orders, not requests', async () => {
    const onOpen = jest.fn();
    const after = new Date('2026-11-22T05:00:00Z');
    await renderUi(<UnmarkedOrdersCard orders={[order({ status: 'confirmed' }), order({ status: 'confirmed' }), order({ status: 'delivered' })]} now={after} onOpen={onOpen} />, { mode: 'vendor' });
    expect(screen.getByText('2 orders not marked yet')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('unmarked-orders-open'));
    expect(onOpen).toHaveBeenCalled();
    await renderUi(<UnmarkedOrdersCard orders={[order({ status: 'delivered' })]} now={after} onOpen={onOpen} />);
    expect(screen.queryByTestId('unmarked-orders')).toBeNull();
  });

  it('skipping a stop warns first when the visit has open orders', async () => {
    const orders = [order(), order({ status: 'confirmed' }), order({ status: 'rejected' }), order({ stop_id: 'other' })];
    expect(skipWarning(orders, 'stop-gp', '2026-11-22')).toBe('2 orders for this visit will be rejected.');
    expect(skipWarning([], 'stop-gp', '2026-11-22')).toBeNull();
    expect(skipAllWarning(orders, ['stop-gp', 'other'], '2026-11-22')).toBe('3 orders for your remaining stops will be rejected.');
    await renderUi(<SkipStopDialog stop={stop} orders={orders} date="2026-11-22" onConfirm={jest.fn()} onCancel={jest.fn()} />, { mode: 'vendor' });
    expect(screen.getByText('Not going to Green Park today?')).toBeTruthy();
    expect(screen.getByText("2 orders for this visit will be rejected. 42 followers will be told you're not coming.")).toBeTruthy();
    await renderUi(<SkipStopDialog stop={stop} orders={[]} date="2026-11-22" onConfirm={jest.fn()} onCancel={jest.fn()} />);
    expect(screen.getByText("42 followers will be told you're not coming.")).toBeTruthy();
  });

  it('Orders tab shows the badge of new orders', async () => {
    const navigateToTab = jest.fn();
    const state = { index: 0, routes: [{ name: 'today', key: 't' }, { name: 'orders', key: 'o' }] };
    await renderUi(<VendorTabBar {...({ state, navigateToTab } as unknown as Parameters<typeof VendorTabBar>[0])} items={[{ key: 'today', label: 'Today', icon: Home }, { key: 'orders', label: 'Orders', icon: Home }]} badges={{ orders: 3 }} />);
    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.getByTestId('tab-orders').props.accessibilityLabel).toBe('Orders, 3 new');
    await act(async () => fireEvent.press(screen.getByTestId('tab-orders')));
    expect(navigateToTab).toHaveBeenCalledWith('o');
  });
});

// keep the Category import used for type checks of fixtures elsewhere
export type _C = Category;
