import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Text } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { OrderFilter } from '@sabzi/shared';
import { renderUi } from '../src/test/render';
import { address, line, NOW, order, shop } from '../src/test/orderFixtures';

// Buyer shop revamp, lane 2 (spec §4.9–4.11, §5.1 buyer side).
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), navigate: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => ({}),
}));
const mockShopVendor = jest.fn();
jest.mock('../src/features/shop/api', () => ({
  ...jest.requireActual('../src/features/shop/api'),
  shopVendor: (...a: unknown[]) => mockShopVendor(...a),
}));

// eslint-disable-next-line import/first
import { router as mockRouter } from 'expo-router';
// eslint-disable-next-line import/first
import { BottomNav } from '../src/ui/BottomNav';
// eslint-disable-next-line import/first
import { BUYER_TABS } from '../src/features/account-shop/tabs';
// eslint-disable-next-line import/first
import { cardActions, footerActions, orderTimeline, statusLine, visitLabel } from '../src/features/account-shop/orderView';
// eslint-disable-next-line import/first
import { OrdersView } from '../src/features/account-shop/OrdersView';
// eslint-disable-next-line import/first
import { OrderCard } from '../src/features/account-shop/OrderCard';
// eslint-disable-next-line import/first
import { OrderDetailFooter, OrderDetailView } from '../src/features/account-shop/OrderDetailView';
// eslint-disable-next-line import/first
import { applyReorder, planReorder, replaceWithReorder } from '../src/features/account-shop/reorder';
// eslint-disable-next-line import/first
import { useReorder } from '../src/features/account-shop/useReorder';
// eslint-disable-next-line import/first
import { AddressesView, type AddressesHandlers } from '../src/features/account-shop/AddressesView';
// eslint-disable-next-line import/first
import { AddressEditView, validateAddress } from '../src/features/account-shop/AddressEditView';
// eslint-disable-next-line import/first
import { BuyerProfileView, type ProfileHandlers } from '../src/features/account-shop/BuyerProfileView';
// eslint-disable-next-line import/first
import { CartProvider, useCart, type CartApi } from '../src/features/cart/CartProvider';
// eslint-disable-next-line import/first
import { notificationTarget } from '../src/features/buyer/notificationCopy';
// eslint-disable-next-line import/first
import { tapDecision } from '../src/features/notifications/notificationTap';
// eslint-disable-next-line import/first
import { EditAccountView, emailField } from '../src/features/account/EditAccountView';
// eslint-disable-next-line import/first
import { setActiveSociety, useBuyer } from '../src/features/buyer/BuyerContext';

const handlers = () => ({ onOpen: jest.fn(), onCancel: jest.fn(), onReorder: jest.fn(), onRate: jest.fn() });

beforeEach(() => jest.clearAllMocks());

describe('§4.1 buyer tabs', () => {
  it('renders four tabs: Home · Categories · Orders · Profile', async () => {
    await renderUi(<BottomNav items={BUYER_TABS} selected="orders" onSelect={jest.fn()} />);
    expect(screen.getAllByRole('tab')).toHaveLength(4);
    for (const label of ['Home', 'Categories', 'Orders', 'Profile']) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByTestId('tab-orders').props.accessibilityState.selected).toBe(true);
    expect(screen.queryByText('Following')).toBeNull();
    expect(screen.queryByText('Requests')).toBeNull();
  });
});

describe('§4.10 order rules', () => {
  it('card actions by state (Waiting → Cancel, Price changed → Review, Delivered → Reorder + Rate)', () => {
    expect(cardActions(order({ status: 'placed' }), { canRate: false, now: NOW })).toEqual(['cancel']);
    expect(cardActions(order({ status: 'placed', slot_start: '2026-11-29T03:00:00Z' }), { canRate: false, now: NOW })).toEqual([]);
    expect(cardActions(order({ status: 'price_changed' }), { canRate: false, now: NOW })).toEqual(['review']);
    expect(cardActions(order({ status: 'confirmed' }), { canRate: false, now: NOW })).toEqual([]);
    expect(cardActions(order({ status: 'delivered' }), { canRate: true, now: NOW })).toEqual(['reorder', 'rate']);
    expect(cardActions(order({ status: 'delivered' }), { canRate: false, now: NOW })).toEqual(['reorder']);
    expect(cardActions(order({ status: 'rejected' }), { canRate: true, now: NOW })).toEqual(['reorder']);
  });
  it('detail footer: cancel until the cutoff, accept + cancel on a new price, dispute only within 24 h', () => {
    expect(footerActions(order({ status: 'confirmed' }), NOW)).toEqual(['cancel']);
    expect(footerActions(order({ status: 'confirmed' }), new Date('2026-11-29T18:00:00Z'))).toEqual([]);
    expect(footerActions(order({ status: 'price_changed' }), NOW)).toEqual(['accept_price', 'cancel']);
    const delivered = order({ status: 'delivered', delivered_at: '2026-11-28T10:00:00Z' });
    expect(footerActions(delivered, NOW)).toEqual(['reorder', 'dispute']);
    expect(footerActions(delivered, new Date('2026-11-29T10:30:00Z'))).toEqual(['reorder']);
    expect(footerActions({ ...delivered, buyer_disputed_at: '2026-11-28T12:00:00Z' }, NOW)).toEqual(['reorder']);
    expect(footerActions(order({ status: 'expired' }), NOW)).toEqual(['reorder']);
  });
  it('timeline: Placed → Accepted → Delivered, or where it stopped with the vendor note', () => {
    const steps = (o: Parameters<typeof orderTimeline>[0]) => orderTimeline(o).map((s) => `${s.key}:${s.state}`);
    expect(steps(order())).toEqual(['placed:done', 'accepted:current', 'delivered:todo']);
    expect(steps(order({ status: 'delivered', confirmed_at: '2026-11-29T03:10:00Z', delivered_at: '2026-11-29T03:20:00Z' }))).toEqual(['placed:done', 'accepted:done', 'delivered:done']);
    const rejected = orderTimeline(order({ status: 'rejected', vendor_note: 'Not coming that day', answered_at: '2026-11-29T03:30:00Z' }));
    expect(rejected.map((s) => `${s.key}:${s.state}`)).toEqual(['placed:done', 'rejected:failed']);
    expect(rejected[1]!.note).toBe('Not coming that day');
    expect(steps(order({ status: 'expired' }))).toEqual(['placed:done', 'expired:failed']);
    expect(orderTimeline(order({ status: 'cancelled', last_actor: 'buyer' }))[1]!.label).toBe('Cancelled by you');
  });
  it('status line and visit time in IST', () => {
    expect(statusLine(order(), NOW)).toBe('Waiting for Ramesh to accept');
    expect(statusLine(order({ status: 'confirmed' }), NOW)).toBe('Confirmed. Ramesh will bring it tomorrow morning.');
    expect(visitLabel(order(), NOW)).toBe('Tomorrow morning · 8:00–8:45 AM');
    expect(visitLabel(order({ slot_start: '2026-11-03T02:30:00Z', slot_end: '2026-11-03T03:15:00Z' }), NOW)).toBe('3 Nov · 8:00–8:45 AM');
  });
});

describe('§4.10 Orders tab', () => {
  const list = [
    order({ id: 'a', status: 'placed' }),
    order({ id: 'b', status: 'confirmed' }),
    order({ id: 'c', status: 'delivered', delivered_at: '2026-11-28T10:00:00Z' }),
    order({ id: 'd', status: 'cancelled' }),
    order({ id: 'e', status: 'expired' }),
  ];
  const view = (o: Partial<Parameters<typeof OrdersView>[0]> = {}) => (
    <OrdersView orders={list} loading={false} error={false} offline={false} filter="all" onFilter={jest.fn()} rateable={new Set()} now={NOW} handlers={handlers()} onRetry={jest.fn()} onShop={jest.fn()} {...o} />
  );
  it('filter chips change the list; Rejected also shows cancelled and expired', async () => {
    const onFilter = jest.fn();
    const r = await renderUi(view({ onFilter }));
    expect(screen.getAllByTestId(/^order-card-/)).toHaveLength(5);
    await fireEvent.press(screen.getByTestId('filter-waiting'));
    expect(onFilter).toHaveBeenCalledWith('waiting');
    const shown = async (f: OrderFilter) => {
      await r.rerender(view({ filter: f }));
      return screen.queryAllByTestId(/^order-card-/).map((n) => n.props.testID);
    };
    expect(await shown('waiting')).toEqual(['order-card-a']);
    expect(await shown('confirmed')).toEqual(['order-card-b']);
    expect(await shown('delivered')).toEqual(['order-card-c']);
    expect(await shown('rejected')).toEqual(['order-card-d', 'order-card-e']);
  });
  it('empty state per filter', async () => {
    const onFilter = jest.fn();
    await renderUi(view({ orders: [order({ status: 'placed' })], filter: 'delivered', onFilter }));
    expect(screen.getByTestId('orders-empty-delivered')).toBeTruthy();
    await fireEvent.press(screen.getByText('Show all orders'));
    expect(onFilter).toHaveBeenCalledWith('all');
  });
  it('no orders at all: start shopping', async () => {
    const onShop = jest.fn();
    await renderUi(view({ orders: [], onShop }));
    expect(screen.getByText('No orders yet')).toBeTruthy();
    await fireEvent.press(screen.getByText('Start shopping'));
    expect(onShop).toHaveBeenCalled();
  });
  it('loading skeleton, error with retry, offline', async () => {
    const r = await renderUi(view({ orders: undefined, loading: true }));
    expect(screen.getByTestId('orders-loading')).toBeTruthy();
    const onRetry = jest.fn();
    await r.rerender(view({ orders: undefined, error: true, onRetry }));
    await fireEvent.press(within(screen.getByTestId('orders-error')).getByText('Retry'));
    expect(onRetry).toHaveBeenCalled();
    await r.rerender(view({ orders: undefined, error: true, offline: true }));
    expect(screen.getByTestId('orders-offline')).toBeTruthy();
    await r.rerender(view({ error: true }));
    expect(screen.getByTestId('orders-error-banner')).toBeTruthy();
  });
});

describe('§4.10 order card', () => {
  it('waiting: vendor, society, chip, items, visit, total and Cancel', async () => {
    const h = handlers();
    const o = order();
    await renderUi(<OrderCard order={o} now={NOW} handlers={h} />);
    expect(screen.getByText('Ramesh Sabzi')).toBeTruthy();
    expect(screen.getByText('Green Park Residency')).toBeTruthy();
    expect(screen.getByText('Waiting for Ramesh')).toBeTruthy();
    expect(screen.getByText('1 kg')).toBeTruthy();
    expect(screen.getByText('2 bunches')).toBeTruthy();
    expect(screen.getByText('Tomorrow morning · 8:00–8:45 AM')).toBeTruthy();
    expect(screen.getByText('Total ₹70')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('order-cancel-o1'));
    expect(h.onCancel).toHaveBeenCalledWith(o);
    await fireEvent.press(screen.getByTestId('order-card-o1'));
    expect(h.onOpen).toHaveBeenCalled();
  });
  it('price changed: Review opens the order', async () => {
    const h = handlers();
    await renderUi(<OrderCard order={order({ status: 'price_changed' })} now={NOW} handlers={h} />);
    expect(screen.getByText('New price: please review')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('order-review-o1'));
    expect(h.onOpen).toHaveBeenCalled();
    expect(screen.queryByTestId('order-cancel-o1')).toBeNull();
  });
  it('confirmed: no buttons', async () => {
    await renderUi(<OrderCard order={order({ status: 'confirmed' })} now={NOW} handlers={handlers()} />);
    expect(screen.getByText('Confirmed')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^(Cancel|Reorder|Rate)$/ })).toBeNull();
  });
  it('delivered: Reorder, and Rate only when the follow rule allows', async () => {
    const h = handlers();
    const o = order({ status: 'delivered', final_amount: 75 });
    const r = await renderUi(<OrderCard order={o} now={NOW} canRate handlers={h} />);
    expect(screen.getByText('Total ₹75')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('order-reorder-o1'));
    expect(h.onReorder).toHaveBeenCalledWith(o);
    await fireEvent.press(screen.getByTestId('order-rate-o1'));
    expect(h.onRate).toHaveBeenCalledWith(o);
    await r.rerender(<OrderCard order={o} now={NOW} canRate={false} handlers={h} />);
    expect(screen.queryByTestId('order-rate-o1')).toBeNull();
  });
  it('rejected / cancelled / expired chips; more than 3 lines are summarised', async () => {
    const lines = ['Tomato', 'Onion', 'Potato', 'Carrot', 'Methi'].map((n) => line(n));
    const r = await renderUi(<OrderCard order={order({ status: 'rejected', lines })} now={NOW} handlers={handlers()} />);
    expect(screen.getByText('Rejected')).toBeTruthy();
    expect(screen.getByText('+ 2 more')).toBeTruthy();
    await r.rerender(<OrderCard order={order({ status: 'expired' })} now={NOW} handlers={handlers()} />);
    expect(screen.getByText('Expired')).toBeTruthy();
    await r.rerender(<OrderCard order={order({ status: 'cancelled' })} now={NOW} handlers={handlers()} />);
    expect(screen.getByText('Cancelled')).toBeTruthy();
  });
});

describe('§4.10 order detail', () => {
  const dh = () => ({ onCancel: jest.fn(), onAcceptPrice: jest.fn(), onDispute: jest.fn(), onReorder: jest.fn() });
  it('pickup: vendor → gate, visit, timeline, bill with free delivery, notes', async () => {
    await renderUi(<OrderDetailView order={order({ buyer_note: 'Also coriander if you have it', vendor_note: 'Will bring fresh methi' })} now={NOW} />);
    expect(screen.getByText('Waiting for Ramesh to accept')).toBeTruthy();
    expect(screen.getByText('Pick up at Gate 1')).toBeTruthy();
    expect(screen.getByText('Tomorrow morning · 8:00–8:45 AM')).toBeTruthy();
    expect(screen.getByTestId('step-accepted-current')).toBeTruthy();
    expect(within(screen.getByTestId('bill-items')).getByText('₹70')).toBeTruthy();
    expect(within(screen.getByTestId('bill-delivery')).getByText('Free')).toBeTruthy();
    expect(within(screen.getByTestId('bill-total')).getByText('₹70')).toBeTruthy();
    expect(screen.getByText('Final amount can change a little with actual weight.')).toBeTruthy();
    expect(screen.getByText('“Also coriander if you have it”')).toBeTruthy();
    expect(screen.getByTestId('vendor-note')).toBeTruthy();
  });
  it('door delivery shows the address; final amount when the vendor recorded one', async () => {
    await renderUi(<OrderDetailView order={order({ status: 'delivered', fulfilment: 'door', final_amount: 72, delivered_at: '2026-11-29T03:20:00Z' })} now={NOW} />);
    expect(screen.getByText('Home')).toBeTruthy();
    expect(screen.getByText('B-304, Green Park Residency')).toBeTruthy();
    expect(within(screen.getByTestId('bill-final')).getByText('₹72')).toBeTruthy();
    expect(screen.getByText('Delivered today, 8:50 AM')).toBeTruthy();
  });
  it('price review: old → new price on raised lines; Accept new price and Cancel', async () => {
    const o = order({ status: 'price_changed', total: 80, lines: [line('Tomato', { vendor_price: 50, line_total: 50 }), line('Methi', { unit: 'bunch', qty: 2, unit_price: 15, line_total: 30 })] });
    await renderUi(<OrderDetailView order={o} now={NOW} />);
    expect(screen.getByTestId('price-review')).toBeTruthy();
    expect(screen.getByText(/raised the price of 1 item. New total ₹80/)).toBeTruthy();
    expect(screen.getByTestId('old-price-i-tomato').props.children).toBe('₹40 / kg');
    expect(screen.getByTestId('new-price-i-tomato').props.children).toBe('₹50 / kg');
    expect(screen.queryByTestId('old-price-i-methi')).toBeNull();
    const h = dh();
    await renderUi(<OrderDetailFooter order={o} now={NOW} handlers={h} />);
    await fireEvent.press(screen.getByTestId('detail-accept-price'));
    expect(h.onAcceptPrice).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('detail-cancel'));
    expect(h.onCancel).toHaveBeenCalled();
  });
  it('rejected: vendor note in the timeline, Reorder in the footer', async () => {
    const o = order({ status: 'rejected', vendor_note: 'Not coming that day', answered_at: '2026-11-29T03:30:00Z' });
    await renderUi(<OrderDetailView order={o} now={NOW} />);
    expect(screen.getByText("Ramesh couldn't take this order")).toBeTruthy();
    expect(screen.getByTestId('step-rejected-failed')).toBeTruthy();
    const h = dh();
    await renderUi(<OrderDetailFooter order={o} now={NOW} handlers={h} />);
    await fireEvent.press(screen.getByTestId('detail-reorder'));
    expect(h.onReorder).toHaveBeenCalled();
    expect(screen.queryByTestId('detail-cancel')).toBeNull();
  });
  it('"I didn\'t get it" shows within 24 h of delivery only, and hides once sent', async () => {
    const o = order({ status: 'delivered', delivered_at: '2026-11-28T10:00:00Z' });
    const h = dh();
    const r = await renderUi(<OrderDetailFooter order={o} now={NOW} handlers={h} />);
    await fireEvent.press(screen.getByTestId('detail-dispute'));
    expect(h.onDispute).toHaveBeenCalled();
    await r.rerender(<OrderDetailFooter order={o} now={new Date('2026-11-29T11:00:00Z')} handlers={h} />);
    expect(screen.queryByTestId('detail-dispute')).toBeNull();
    await r.rerender(<OrderDetailFooter order={o} now={NOW} disputeSent handlers={h} />);
    expect(screen.queryByTestId('detail-dispute')).toBeNull();
    await renderUi(<OrderDetailView order={{ ...o, buyer_disputed_at: '2026-11-28T12:00:00Z' }} now={NOW} />);
    expect(screen.getByTestId('dispute-sent')).toBeTruthy();
  });
});

describe('§4.10 reorder', () => {
  const ordered = order({ lines: [line('Tomato', { qty: 1.5 }), line('Methi', { unit: 'bunch', qty: 2 }), line('Drumstick')] });
  const menu = shop([
    { item_id: 'i-tomato', name: 'Tomato', price: 45 },
    { item_id: 'i-methi', name: 'Methi', price: 15 },
  ]);
  it('copies lines at today\'s price and skips items no longer offered', () => {
    const p = planReorder(ordered, menu);
    if (!p.ok) throw new Error('plan failed');
    expect(p.items.map((i) => [i.item_id, i.price, i.qty])).toEqual([['i-tomato', 45, 1.5], ['i-methi', 15, 2]]);
    expect(p.skipped).toEqual(['Drumstick']);
    expect(p.vendor).toEqual({ vendorId: 'v-ramesh', vendorName: 'Ramesh Sabzi', societyId: 'gp', deliveryAvailable: true });
  });
  it('nothing to add when the vendor is gone, does not serve the society, or offers none of the items', () => {
    expect(planReorder(ordered, shop([], { available: false }))).toEqual({ ok: false, reason: 'unavailable' });
    expect(planReorder(ordered, shop([{ item_id: 'i-tomato', name: 'Tomato', price: 45 }], { serves: false }))).toEqual({ ok: false, reason: 'unavailable' });
    expect(planReorder(ordered, shop([{ item_id: 'x', name: 'Okra', price: 45 }]))).toEqual({ ok: false, reason: 'none_available' });
  });
  it('adds every line; another vendor\'s cart is a conflict and stays untouched until replaced', () => {
    const p = planReorder(ordered, menu);
    if (!p.ok) throw new Error('plan failed');
    const cart = { add: jest.fn(() => 'added' as const), replaceWith: jest.fn(), setQty: jest.fn() };
    expect(applyReorder(cart, p.vendor, p.items)).toBe('added');
    expect(cart.add).toHaveBeenCalledTimes(2);
    const busy = { add: jest.fn(() => 'conflict' as const), replaceWith: jest.fn(), setQty: jest.fn() };
    expect(applyReorder(busy, p.vendor, p.items)).toBe('conflict');
    expect(busy.add).toHaveBeenCalledTimes(1);
    const fresh = { add: jest.fn(() => 'added' as const), replaceWith: jest.fn(), setQty: jest.fn() };
    replaceWithReorder(fresh, p.vendor, p.items);
    expect(fresh.replaceWith).toHaveBeenCalledWith(p.vendor, p.items[0]);
    expect(fresh.add).toHaveBeenCalledWith(p.vendor, p.items[1]);
    const exists = { add: jest.fn(() => 'exists' as const), replaceWith: jest.fn(), setQty: jest.fn() };
    applyReorder(exists, p.vendor, p.items);
    expect(exists.setQty).toHaveBeenCalledWith('i-tomato', 1.5);
  });

  describe('with the real cart', () => {
    let cart!: CartApi;
    let reorder!: ReturnType<typeof useReorder>;
    function Harness({ o }: { o: ReturnType<typeof order> }) {
      cart = useCart();
      reorder = useReorder();
      return (
        <>
          <Text testID="go" onPress={() => void reorder.reorder(o)}>go</Text>
          <OrderCard order={o} handlers={{ onOpen: jest.fn(), onCancel: jest.fn(), onReorder: (x) => void reorder.reorder(x), onRate: jest.fn() }} notice={reorder.noticeFor(o.id)} />
          {reorder.dialog}
        </>
      );
    }
    const mount = async (o: ReturnType<typeof order>) => {
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
      await renderUi(
        <QueryClientProvider client={qc}>
          <CartProvider>
            <Harness o={o} />
          </CartProvider>
        </QueryClientProvider>,
      );
      await waitFor(() => expect(cart.ready).toBe(true));
    };
    beforeEach(() => {
      void AsyncStorage.clear();
      setActiveSociety(null);
    });

    it('fills the cart and opens it', async () => {
      mockShopVendor.mockResolvedValue(menu);
      await mount(order({ lines: [line('Tomato', { qty: 1.5 }), line('Methi', { unit: 'bunch', qty: 2 })] }));
      await fireEvent.press(screen.getByTestId('go'));
      await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith('/buyer/cart'));
      expect(cart.cart?.lines.map((l) => [l.itemId, l.qty, l.price])).toEqual([['i-tomato', 1.5, 45], ['i-methi', 2, 15]]);
      expect(mockShopVendor).toHaveBeenCalledWith('v-ramesh', 'gp');
    });
    it('skipped items: toast with View cart instead of leaving silently', async () => {
      mockShopVendor.mockResolvedValue(menu);
      await mount(ordered);
      await fireEvent.press(screen.getByTestId('go'));
      await waitFor(() => expect(screen.getByText("Drumstick isn't on the menu any more, so we left it out.")).toBeTruthy());
      expect(cart.count).toBe(2);
      expect(mockRouter.push).not.toHaveBeenCalled();
      await fireEvent.press(screen.getByText('View cart'));
      expect(mockRouter.push).toHaveBeenCalledWith('/buyer/cart');
    });
    it('another vendor in the cart: replace-cart dialog; Keep keeps it, Start new cart replaces it', async () => {
      mockShopVendor.mockResolvedValue(menu);
      await mount(order({ lines: [line('Tomato')] }));
      await act(async () => {
        cart.add({ vendorId: 'v-sunita', vendorName: "Sunita's Sprouts", societyId: 'gp', deliveryAvailable: false }, { item_id: 'sp', name: 'Moong sprouts', unit: 'pack', price: 30, image_path: null });
      });
      await fireEvent.press(screen.getByTestId('go'));
      await waitFor(() => expect(screen.getByText("Your cart has items from Sunita's Sprouts. Start a new cart with Ramesh Sabzi?")).toBeTruthy());
      await fireEvent.press(screen.getByText('Keep current cart'));
      expect(cart.cart?.vendorId).toBe('v-sunita');
      await fireEvent.press(screen.getByTestId('go'));
      await waitFor(() => expect(screen.getByText('Start new cart')).toBeTruthy());
      await fireEvent.press(screen.getByText('Start new cart'));
      await waitFor(() => expect(cart.cart?.vendorId).toBe('v-ramesh'));
      expect(mockRouter.push).toHaveBeenCalledWith('/buyer/cart');
    });
    it('vendor not taking orders: the error shows inside that order card, under Reorder; cart untouched', async () => {
      mockShopVendor.mockResolvedValue(shop([], { available: false }));
      const o = order({ status: 'delivered' });
      await mount(o);
      await fireEvent.press(screen.getByTestId('go'));
      await waitFor(() => expect(screen.getByText("Ramesh isn't taking orders for this society right now.")).toBeTruthy());
      // Owner fix 2026-12-06: next to the button that caused it, not at the top of the screen.
      const card = within(screen.getByTestId(`order-card-${o.id}`));
      expect(card.getByTestId(`order-notice-${o.id}`)).toBeTruthy();
      expect(card.getByText("Ramesh isn't taking orders for this society right now.")).toBeTruthy();
      expect(cart.cart).toBeNull();
    });
  });
});

describe('§4.9 addresses', () => {
  const socs = [
    { id: 'gp', name: 'Green Park Residency', area: 'karve_nagar' as const, address: '', lat: 18.4895, lng: 73.8215, flats_count: 420 },
    { id: 'tv', name: 'Tulsi Vihar', area: 'sus_pashan' as const, address: '', lat: 18.5372, lng: 73.7905, flats_count: 310 },
  ];
  const ah = (): AddressesHandlers => ({ onSelect: jest.fn(), onEdit: jest.fn(), onMakeDefault: jest.fn(), onRemove: jest.fn(), onPickSociety: jest.fn(), onNotListed: jest.fn(), onUseLocation: jest.fn(), onRetry: jest.fn() });
  const view = (o: Partial<Parameters<typeof AddressesView>[0]> = {}) => (
    <AddressesView
      addresses={[address('gp', { is_primary: true }), address('tv', { label: 'parents', tower: null, flat_no: null })]}
      loading={false}
      error={false}
      offline={false}
      activeId="gp"
      societies={socs}
      societiesLoading={false}
      position={null}
      locating={false}
      handlers={ah()}
      {...o}
    />
  );
  it('saved list: label, society, tower-flat, Selected and Default chips', async () => {
    await renderUi(view());
    const gp = within(screen.getByTestId('address-gp'));
    expect(gp.getByText('Home')).toBeTruthy();
    expect(gp.getByText('Green Park Residency')).toBeTruthy();
    expect(gp.getByText('B-304')).toBeTruthy();
    expect(gp.getByText('Selected')).toBeTruthy();
    expect(gp.getByText('Default')).toBeTruthy();
    const tv = within(screen.getByTestId('address-tv'));
    expect(tv.getByText('Parents')).toBeTruthy();
    expect(tv.getByText('Add tower and flat for door delivery')).toBeTruthy();
    expect(tv.queryByText('Selected')).toBeNull();
  });
  it('loading, error, offline and empty states', async () => {
    const h = ah();
    await renderUi(view({ addresses: undefined, loading: true }));
    expect(screen.getByTestId('addresses-loading')).toBeTruthy();
    await renderUi(view({ addresses: undefined, error: true, handlers: h }));
    await fireEvent.press(within(screen.getByTestId('addresses-error')).getByText('Retry'));
    expect(h.onRetry).toHaveBeenCalled();
    await renderUi(view({ addresses: undefined, error: true, offline: true }));
    expect(screen.getByTestId('addresses-offline')).toBeTruthy();
    await renderUi(view({ addresses: [] }));
    expect(screen.getByTestId('addresses-empty')).toBeTruthy();
  });
  it('tap selects; ⋮ menu edits, makes default and removes (with confirm)', async () => {
    const h = ah();
    await renderUi(view({ handlers: h }));
    await fireEvent.press(screen.getByTestId('address-select-tv'));
    expect(h.onSelect).toHaveBeenCalledWith(expect.objectContaining({ society_id: 'tv' }));
    await fireEvent.press(screen.getByTestId('address-menu-tv'));
    await fireEvent.press(screen.getByTestId('menu-default'));
    expect(h.onMakeDefault).toHaveBeenCalledWith(expect.objectContaining({ society_id: 'tv' }));
    await fireEvent.press(screen.getByTestId('address-menu-tv'));
    await fireEvent.press(screen.getByTestId('menu-edit'));
    expect(h.onEdit).toHaveBeenCalledWith(expect.objectContaining({ society_id: 'tv' }));
  });
  it('removing the primary address asks first; Make default is hidden for the primary', async () => {
    const h = ah();
    await renderUi(view({ handlers: h }));
    await fireEvent.press(screen.getByTestId('address-menu-gp'));
    expect(screen.queryByTestId('menu-default')).toBeNull();
    await fireEvent.press(screen.getByTestId('menu-remove'));
    expect(h.onRemove).not.toHaveBeenCalled();
    expect(screen.getByText('Remove Home?')).toBeTruthy();
    await fireEvent.press(within(screen.getByTestId('dialog-destructive')).getByText('Remove'));
    expect(h.onRemove).toHaveBeenCalledWith(expect.objectContaining({ society_id: 'gp', is_primary: true }));
  });
  it('the only address cannot be removed', async () => {
    await renderUi(view({ addresses: [address('gp', { is_primary: true })] }));
    await fireEvent.press(screen.getByTestId('address-menu-gp'));
    expect(screen.queryByTestId('menu-remove')).toBeNull();
  });
  it('search lists societies: a saved one selects, a new one goes to add', async () => {
    const h = ah();
    await renderUi(view({ handlers: h, addresses: [address('gp', { is_primary: true })] }));
    await fireEvent.changeText(screen.getByTestId('address-search'), 'park');
    await fireEvent.press(screen.getByTestId('society-Green Park Residency'));
    expect(h.onSelect).toHaveBeenCalledWith(expect.objectContaining({ society_id: 'gp' }));
    await fireEvent.changeText(screen.getByTestId('address-search'), 'tulsi');
    await fireEvent.press(screen.getByTestId('society-Tulsi Vihar'));
    expect(h.onPickSociety).toHaveBeenCalledWith(expect.objectContaining({ id: 'tv' }));
    await fireEvent.changeText(screen.getByTestId('address-search'), 'Rohan');
    await fireEvent.press(screen.getByTestId('not-listed'));
    expect(h.onNotListed).toHaveBeenCalledWith('Rohan');
  });
  it('+ Add new address shows the picker; 3 saved disables it; Use my location asks the screen', async () => {
    const h = ah();
    await renderUi(view({ handlers: h }));
    expect(screen.queryByTestId('society-results')).toBeNull();
    await fireEvent.press(screen.getByTestId('add-address'));
    expect(screen.getByTestId('society-results')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('use-location'));
    expect(h.onUseLocation).toHaveBeenCalled();
    await renderUi(view({ addresses: [address('gp'), address('tv'), address('nv')] }));
    expect(screen.getByTestId('add-address').props.accessibilityState.disabled).toBe(true);
    expect(screen.getByTestId('addresses-full')).toBeTruthy();
  });
  it('the active society is shared between screens (useBuyer outside a provider)', async () => {
    let seen: string | null = 'unset';
    function Probe() {
      seen = useBuyer().societyId;
      return null;
    }
    await render(<Probe />);
    expect(seen).toBeNull();
    await act(async () => setActiveSociety('tv'));
    expect(seen).toBe('tv');
    await act(async () => setActiveSociety(null));
    expect(seen).toBeNull();
  });
});

describe('§4.9 address edit', () => {
  it('validates with addressSchema', () => {
    expect(validateAddress('40000000-0000-4000-8000-000000000001', { label: 'home', tower: ' B ', flat_no: '304' })).toEqual({
      ok: true,
      value: { society_id: '40000000-0000-4000-8000-000000000001', label: 'home', tower: 'B', flat_no: '304' },
    });
    const bad = validateAddress('40000000-0000-4000-8000-000000000001', { label: 'home', tower: '', flat_no: 'x'.repeat(25) });
    expect(bad).toEqual({ ok: false, errors: { flat_no: 'Too long' } });
  });
  it('label chips, tower, flat; errors block saving', async () => {
    const onSave = jest.fn();
    await renderUi(<AddressEditView societyId="40000000-0000-4000-8000-000000000001" societyName="Green Park Residency" initial={{ label: 'home', tower: '', flat_no: '' }} onSave={onSave} />);
    expect(screen.getByText('Green Park Residency')).toBeTruthy();
    expect(screen.getByTestId('label-home').props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByTestId('label-parents'));
    await fireEvent.changeText(screen.getByTestId('address-tower'), 'C');
    await fireEvent.changeText(screen.getByTestId('address-flat'), '1'.repeat(21));
    await fireEvent.press(screen.getByTestId('address-save'));
    expect(screen.getByText('Too long')).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByTestId('address-flat'), '1102');
    await fireEvent.press(screen.getByTestId('address-save'));
    expect(onSave).toHaveBeenCalledWith({ society_id: '40000000-0000-4000-8000-000000000001', label: 'parents', tower: 'C', flat_no: '1102' });
  });
});

describe('§4.11 profile', () => {
  const ph = (): ProfileHandlers => ({
    ...handlers(),
    onEditAccount: jest.fn(), onAddresses: jest.fn(), onFollowing: jest.fn(), onNotifications: jest.fn(), onSeeAllOrders: jest.fn(),
    onShop: jest.fn(), onSettings: jest.fn(), onHelp: jest.fn(), onSignOut: jest.fn(), onRetryOrders: jest.fn(),
  });
  const orders = [order({ id: 'n1', status: 'delivered' }), order({ id: 'n2', status: 'confirmed' }), order({ id: 'n3', status: 'expired' })];
  it('header, tiles, the last two orders and See all', async () => {
    const h = ph();
    await renderUi(<BuyerProfileView name="Priya Kulkarni" phoneLast4="4321" orders={orders} ordersLoading={false} ordersError={false} rateable={new Set(['v-ramesh'])} now={NOW} handlers={h} />);
    expect(screen.getByText('Priya Kulkarni')).toBeTruthy();
    expect(screen.getByTestId('profile-phone').props.children).toBe('+91 ••••• •4321');
    expect(screen.getAllByTestId(/^order-card-/).map((n) => n.props.testID)).toEqual(['order-card-n1', 'order-card-n2']);
    expect(screen.getByTestId('order-rate-n1')).toBeTruthy();
    await fireEvent.press(screen.getByText('See all'));
    expect(h.onSeeAllOrders).toHaveBeenCalled();
    for (const [id, fn] of [['tile-addresses', h.onAddresses], ['tile-following', h.onFollowing], ['tile-notifications', h.onNotifications], ['row-settings', h.onSettings], ['row-help', h.onHelp], ['row-signout', h.onSignOut], ['edit-account', h.onEditAccount]] as const) {
      await fireEvent.press(screen.getByTestId(id));
      expect(fn).toHaveBeenCalled();
    }
  });
  it('no orders yet, loading and error', async () => {
    const h = ph();
    const r = await renderUi(<BuyerProfileView name="Priya" phoneLast4={null} orders={[]} ordersLoading={false} ordersError={false} rateable={new Set()} handlers={h} />);
    expect(screen.getByTestId('recent-empty')).toBeTruthy();
    expect(screen.queryByText('See all')).toBeNull();
    await r.rerender(<BuyerProfileView name="Priya" phoneLast4={null} orders={undefined} ordersLoading={false} ordersError rateable={new Set()} handlers={h} />);
    expect(screen.getByTestId('recent-error')).toBeTruthy();
  });
});

describe('§4.11 edit account', () => {
  const acc = { user_id: 'u', role: 'buyer' as const, name: 'Priya', phone_last4: '4321', provider: 'phone', email: null, email_verified: false, pending_email: null };
  it('outlined fields with EDIT go to the existing email and phone screens', async () => {
    const onEmail = jest.fn();
    const onPhone = jest.fn();
    await renderUi(<EditAccountView account={acc} onEmail={onEmail} onPhone={onPhone} />);
    expect(screen.getByText('Priya')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('field-email-edit'));
    expect(onEmail).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('field-phone-edit'));
    expect(onPhone).toHaveBeenCalled();
    expect(screen.queryByTestId('field-name-edit')).toBeNull();
  });
  it('email field per sign-in method', () => {
    expect(emailField(acc)).toEqual({ value: null, action: 'ADD' });
    expect(emailField({ ...acc, pending_email: 'p@x.in' })).toEqual({ value: 'p@x.in · not verified yet', action: 'VERIFY' });
    expect(emailField({ ...acc, email: 'p@x.in', email_verified: true })).toEqual({ value: 'p@x.in', action: 'EDIT' });
    expect(emailField({ ...acc, provider: 'google', email: 'p@gmail.com' })).toEqual({ value: 'p@gmail.com', action: null });
  });
});

describe('§5.5 order notifications', () => {
  const n = (type: string, payload: Record<string, string> = {}) => ({ id: 'n', type, payload, sent_at: '', opened_at: null });
  it('buyer order kinds open the order; vendor kinds open the vendor Orders tab', () => {
    expect(notificationTarget(n('order_update', { order_id: 'o1' }))).toEqual({ pathname: '/buyer/orders/[id]', params: { id: 'o1' } });
    expect(notificationTarget(n('order_arrival', { order_id: 'o2', vendor_id: 'v' }))).toEqual({ pathname: '/buyer/orders/[id]', params: { id: 'o2' } });
    expect(notificationTarget(n('order_update'))).toEqual({ pathname: '/(buyer)/orders' });
    expect(notificationTarget(n('vendor_order_update', { order_id: 'o1' }))).toEqual({ pathname: '/(vendor)/orders' });
    expect(notificationTarget(n('vendor_new_orders'))).toEqual({ pathname: '/(vendor)/orders' });
  });
  it('taps respect the role; signed-out buyers land on the order after login', () => {
    expect(tapDecision({ type: 'order_update', order_id: 'o1' }, { status: 'signedIn', role: 'buyer' })).toEqual({ kind: 'go' });
    expect(tapDecision({ type: 'order_update', order_id: 'o1' }, { status: 'signedOut', role: null })).toEqual({ kind: 'pending', href: '/buyer/orders/o1' });
    expect(tapDecision({ type: 'vendor_new_orders' }, { status: 'signedIn', role: 'vendor' })).toEqual({ kind: 'go' });
    expect(tapDecision({ type: 'vendor_order_update' }, { status: 'signedIn', role: 'buyer' })).toEqual({ kind: 'ignore' });
    expect(tapDecision({ type: 'order_arrival', order_id: 'o1' }, { status: 'signedIn', role: 'vendor' })).toEqual({ kind: 'ignore' });
  });
});
