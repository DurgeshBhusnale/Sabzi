import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OrderLine, VendorOrder } from '@sabzi/shared/orders';
import { keyAction, runBulk } from '../lib/vendor/orders';
import { newOrderIds } from '../lib/vendor/ordersStore';
import { alertNewOrders } from '../lib/vendor/alerts';
import { OrdersWorkspace, type OrdersDeps } from '../components/vendor/orders/OrdersWorkspace';

// Vendor web portal (2026-11-29): orders built for speed.
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const NOW = new Date('2026-11-29T04:30:00Z'); // 10:00 AM IST; visit today 6–8 PM
let seq = 0;
const line = (o: Partial<OrderLine> = {}): OrderLine => ({ item_id: 't', name: 'Tomato', image_path: null, unit: 'kg', qty: 1.5, unit_price: 40, vendor_price: null, line_total: 60, ...o });
const order = (o: Partial<VendorOrder> = {}): VendorOrder => ({
  id: `o${++seq}`, number: `K7Q2M${seq}`, status: 'placed', buyer_name: 'Priya Kulkarni', buyer_ref: 'b1', society_id: 'gp', society_name: 'Green Park Residency',
  stop_id: 's1', gate_name: 'Gate 1', fulfilment: 'door', address: { label: 'home', tower: 'B', flat_no: '304' }, slot_date: '2026-11-29',
  slot_start: '2026-11-29T12:30:00Z', slot_end: '2026-11-29T14:30:00Z', cutoff_at: '2026-11-29T07:30:00Z', buyer_note: 'Ring the bell', vendor_note: null, total: 60,
  final_amount: null, created_at: '2026-11-29T04:00:00Z', answered_at: null, delivered_at: null, missed_reason: null, last_actor: 'buyer', lines: [line()], ...o,
});
const deps = (o: Partial<OrdersDeps> = {}): OrdersDeps => ({
  answer: vi.fn(async () => ({ status: 'confirmed' })), mark: vi.fn(async () => 1), setPaused: vi.fn(async () => undefined), refresh: vi.fn(async () => undefined), ...o,
});
const view = (orders: VendorOrder[], d: OrdersDeps, o: Partial<Parameters<typeof OrdersWorkspace>[0]> = {}) =>
  render(<OrdersWorkspace orders={orders} past={[]} pastLoading={false} paused={false} now={NOW} tab="new" onTab={vi.fn()} deps={d} {...o} />);

describe('rules', () => {
  it('runBulk keeps going and reports what failed', async () => {
    const r = await runBulk(['a', 'b', 'c'], async (id) => {
      if (id === 'b') throw new Error('order_closed');
    });
    expect(r).toEqual({ ok: ['a', 'c'], failed: [{ id: 'b', code: 'order_closed' }] });
  });
  it('keyboard shortcuts', () => {
    expect(['j', 'k', 'x', 'a', 'r', 'd', '?', 'q'].map(keyAction)).toEqual(['next', 'prev', 'select', 'accept', 'reject', 'delivered', 'help', null]);
  });
  it('new order detection and alert', () => {
    const a = order({ id: 'a' });
    const b = order({ id: 'b', buyer_name: 'Arjun Mehta', total: 90 });
    expect(newOrderIds(null, [a])).toEqual([]);
    expect(newOrderIds(new Set(['a']), [a, b, order({ id: 'c', status: 'confirmed' })])).toEqual(['b']);
    const play = vi.fn();
    const notify = vi.fn();
    alertNewOrders(['b'], [a, b], { play, notify });
    expect(play).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith('New order', 'Arjun Mehta · ₹90');
  });
});

describe('New orders', () => {
  it('table per visit with buyer, flat, note and items; never a phone number', () => {
    view([order(), order({ buyer_name: 'Arjun Mehta', fulfilment: 'pickup' })], deps());
    const t = screen.getByRole('table');
    expect(within(t).getByText('Priya Kulkarni')).toBeTruthy();
    expect(within(t).getAllByText('“Ring the bell”').length).toBe(2);
    expect(within(t).getByText('Door · B-304')).toBeTruthy();
    expect(within(t).getByText('Gate pickup')).toBeTruthy();
    expect(within(t).getAllByText('1.5 kg Tomato').length).toBe(2);
    expect(document.body.textContent).not.toMatch(/\+91|\d{10}/);
  });
  it('select all in a visit → Accept all answers each order; a changed order is reported, the rest go through', async () => {
    const answer = vi.fn(async (id: string) => {
      if (id === 'o2x') throw new Error('order_closed');
      return { status: 'confirmed' };
    });
    const d = deps({ answer: answer as never });
    view([order({ id: 'o1x', buyer_note: null }), order({ id: 'o2x', buyer_note: null }), order({ id: 'o3x', buyer_note: null })], d);
    fireEvent.click(screen.getByLabelText('Select all orders in this visit'));
    fireEvent.click(screen.getByRole('button', { name: 'Accept 3' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Accept orders' }));
    await waitFor(() => expect(answer).toHaveBeenCalledTimes(3));
    expect(await screen.findByText('2 accepted. 1 changed meanwhile and was left as it is.')).toBeTruthy();
    expect(d.refresh).toHaveBeenCalled();
  });
  it('reject needs a note; quick chips fill it', async () => {
    const d = deps();
    view([order({ id: 'r1' })], d);
    fireEvent.click(screen.getByRole('button', { name: 'Reject order K7Q2M' + seq }));
    fireEvent.click(await screen.findByRole('button', { name: 'Reject orders' }));
    expect(await screen.findByText('Tell the buyer why.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Out of stock' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reject orders' }));
    await waitFor(() => expect(d.answer).toHaveBeenCalledWith('r1', 'reject', 'Out of stock', undefined));
  });
  it('change price: a raise asks the buyer again', async () => {
    const d = deps();
    view([order({ id: 'p1', buyer_note: null })], d);
    fireEvent.click(screen.getByRole('button', { name: /Change price/ }));
    fireEvent.change(await screen.findByLabelText('New price for Tomato'), { target: { value: '45' } });
    expect(screen.getByText(/asks the buyer to accept/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Send new price' }));
    await waitFor(() => expect(d.answer).toHaveBeenCalledWith('p1', 'reprice', undefined, [{ item_id: 't', price: 45 }]));
  });
  it('a buyer note shows in accept and change price, and needs a reply', async () => {
    const d = deps();
    view([order({ id: 'n1' })], d);
    fireEvent.click(screen.getByRole('button', { name: /Change price/ }));
    expect(await screen.findByTestId('buyer-note')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('New price for Tomato'), { target: { value: '45' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send new price' }));
    expect(await screen.findByText('The buyer asked something. Write a reply first.')).toBeTruthy();
    expect(d.answer).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Will ring the bell' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send new price' }));
    await waitFor(() => expect(d.answer).toHaveBeenCalledWith('n1', 'reprice', 'Will ring the bell', [{ item_id: 't', price: 45 }]));
  });
  it('bulk accept leaves out orders with a buyer note', async () => {
    const d = deps();
    view([order({ id: 'b1', buyer_note: null }), order({ id: 'b2' })], d);
    fireEvent.click(screen.getByLabelText('Select all orders in this visit'));
    fireEvent.click(screen.getByRole('button', { name: 'Accept 2' }));
    expect(await screen.findByText('1 order has a note from the buyer. Accept it one by one with a reply.')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Accept orders' }));
    await waitFor(() => expect(d.answer).toHaveBeenCalledTimes(1));
    expect(d.answer).toHaveBeenCalledWith('b1', 'accept', undefined, undefined);
    // After the accept, the left-out order is still selected and still named.
    expect(await screen.findByText(/accepted\. 1 order has a note from the buyer/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Accept 1' })).toBeTruthy();
  });
  it('keyboard: J moves, X selects, A opens accept for the selection', async () => {
    view([order({ id: 'k1' }), order({ id: 'k2' })], deps());
    fireEvent.keyDown(window, { key: 'j' });
    fireEvent.keyDown(window, { key: 'x' });
    expect(screen.getByRole('button', { name: 'Accept 1' })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'a' });
    expect(await screen.findByRole('button', { name: 'Accept orders' })).toBeTruthy();
  });
});

describe('Confirmed orders', () => {
  it('mark delivered with a 5 s undo', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const d = deps();
    view([order({ id: 'c1', status: 'confirmed' })], d, { tab: 'confirmed', now: new Date('2026-11-29T13:00:00Z') });
    fireEvent.click(screen.getByRole('button', { name: 'Delivered' }));
    await act(async () => undefined);
    expect(d.mark).toHaveBeenCalledWith(['c1'], 'delivered', {});
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await act(async () => undefined);
    expect(d.mark).toHaveBeenCalledWith(['c1'], 'reset', {});
  });
  it('not delivered needs a reason', async () => {
    const d = deps();
    view([order({ id: 'n1', status: 'confirmed' })], d, { tab: 'confirmed', now: new Date('2026-11-29T13:00:00Z') });
    fireEvent.click(screen.getByRole('button', { name: 'Not delivered' }));
    fireEvent.click(await screen.findByRole('button', { name: "Buyer wasn't there" }));
    await waitFor(() => expect(d.mark).toHaveBeenCalledWith(['n1'], 'not_delivered', { reason: 'buyer_not_there' }));
  });
  it('a marked order leaves Confirmed; Past offers "Not yet delivered" for 24 hours', async () => {
    const d = deps();
    const now = new Date('2026-11-29T13:00:00Z');
    const delivered = order({ id: 'd1', status: 'delivered', delivered_at: '2026-11-29T12:45:00Z', buyer_name: 'Arjun Mehta' });
    view([order({ id: 'c2', status: 'confirmed' }), delivered], d, { tab: 'confirmed', now });
    expect(screen.queryByText('Arjun Mehta')).toBeNull();
    cleanup();
    view([], d, { tab: 'past', past: [delivered, order({ id: 'd2', status: 'delivered', delivered_at: '2026-11-28T12:00:00Z', slot_date: '2026-11-28' })], now });
    expect(screen.getAllByRole('button', { name: 'Not yet delivered' })).toHaveLength(1); // the older one is past 24 h
    fireEvent.click(screen.getByRole('button', { name: 'Not yet delivered' }));
    await waitFor(() => expect(d.mark).toHaveBeenCalledWith(['d1'], 'reset', {}));
    expect(await screen.findByText(/moved back to Confirmed/)).toBeTruthy();
  });
  it('what to carry and printable packing list and slips', () => {
    view([order({ status: 'confirmed', lines: [line({ qty: 2 })] }), order({ status: 'confirmed', lines: [line({ qty: 1 })] })], deps(), { tab: 'confirmed' });
    expect(screen.getAllByText('Tomato 3 kg').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Print packing list' })).toBeTruthy();
    expect(screen.getByTestId('print-slips').textContent).toContain('B-304');
  });
});

describe('Taking orders switch', () => {
  it('asks before stopping today\'s orders', async () => {
    const d = deps();
    view([], d);
    fireEvent.click(screen.getByRole('switch', { name: 'Taking orders' }));
    expect(await screen.findByText("Buyers can't order for today's visits until midnight. They can still order for your later visits.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Stop orders' }));
    await waitFor(() => expect(d.setPaused).toHaveBeenCalledWith(true));
  });
});
