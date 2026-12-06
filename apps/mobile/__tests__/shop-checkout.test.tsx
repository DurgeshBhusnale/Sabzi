import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { onlineManager } from '@tanstack/react-query';
import type { Address } from '@sabzi/shared';
import { setAnalyticsClient, setAnalyticsSink } from '../src/lib/analytics';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockDismissTo = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  router: { push: (...a: unknown[]) => mockPush(...a), replace: (...a: unknown[]) => mockReplace(...a), dismissTo: (...a: unknown[]) => mockDismissTo(...a), back: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => mockParams,
  useFocusEffect: jest.fn(),
}));
jest.mock('../src/lib/storage', () => ({ publicUrl: () => null }));
jest.mock('../src/lib/supabase', () => {
  const ch = { on: () => ch, subscribe: () => ch };
  return { getSupabase: () => ({ channel: () => ch, removeChannel: jest.fn() }) };
});
let mockNet = { online: true, weak: false };
jest.mock('../src/lib/offline/OfflineProvider', () => ({ useOffline: () => mockNet }));
jest.mock('../src/features/notifications/BlockedBanner', () => ({ NotificationsBlockedBanner: () => null }));
const mockVendor = jest.fn();
const mockSlots = jest.fn();
const mockHome = jest.fn();
jest.mock('../src/features/shop/api', () => ({
  ...jest.requireActual('../src/features/shop/api'),
  shopVendor: (...a: unknown[]) => mockVendor(...a),
  orderSlots: (...a: unknown[]) => mockSlots(...a),
  shopHome: (...a: unknown[]) => mockHome(...a),
  categoriesList: async () => [],
}));
const mockPlace = jest.fn();
jest.mock('../src/features/orders/api', () => ({
  ...jest.requireActual('../src/features/orders/api'),
  placeOrder: (...a: unknown[]) => mockPlace(...a),
}));
const mockAddresses = jest.fn();
const mockSave = jest.fn();
jest.mock('../src/features/address/api', () => ({
  addressKeys: { all: ['addresses'] },
  myAddresses: (...a: unknown[]) => mockAddresses(...a),
  saveAddress: (...a: unknown[]) => mockSave(...a),
}));
jest.mock('../src/features/buyer/hooks', () => ({
  usePrimarySociety: () => ({ primary: { id: '11111111-1111-4111-8111-111111111111', name: 'Green Park Residency' } }),
  useMySocieties: () => ({ data: [{ id: '11111111-1111-4111-8111-111111111111', name: 'Green Park Residency', is_primary: true }] }),
  useNotifications: () => ({ data: [] }),
}));

/* eslint-disable import/first */
import { CheckoutView, type CheckoutNav } from '../src/features/shop/CheckoutView';
import { CART_STORAGE_KEY } from '../src/features/cart/CartProvider';
import { AppErrorException } from '../src/lib/errors';
import { en } from '../src/i18n/en';
import OrderPlaced from '../app/buyer/order-placed';
import BuyerHome from '../app/(buyer)/home';
import { home, ID, item, NOW, renderShop, storePage } from '../src/test/shopFixtures';
/* eslint-enable import/first */

const slotToday = { stop_id: ID.stop, date: '2026-11-29', window_start: '18:00', window_end: '20:00', gate_name: 'Gate 1', slot_start: '2026-11-29T12:30:00Z', slot_end: '2026-11-29T14:30:00Z', cutoff_at: '2026-11-29T07:30:00Z' };
const slotTomorrow = { ...slotToday, date: '2026-11-30', window_start: '07:00', window_end: '09:00', slot_start: '2026-11-30T01:30:00Z', slot_end: '2026-11-30T03:30:00Z', cutoff_at: '2026-11-29T17:00:00Z' };
const address = (o: Partial<Address> = {}): Address => ({
  society_id: ID.gp, society_name: 'Green Park Residency', area: 'karve_nagar', address: null, label: 'home', tower: null, flat_no: null, is_primary: true, served: true, ...o,
});
const savedCart = (o: { societyId?: string; deliveryAvailable?: boolean } = {}) => ({
  vendorId: ID.ramesh,
  vendorName: 'Ramesh Sabzi',
  societyId: o.societyId ?? ID.gp,
  deliveryAvailable: o.deliveryAvailable ?? true,
  updatedAt: '2026-11-29T04:00:00Z',
  lines: [
    { itemId: ID.tomato, name: 'Tomato', unit: 'kg', price: 40, qty: 0.75, imagePath: null },
    { itemId: ID.methi, name: 'Methi', unit: 'bunch', price: 15, qty: 2, imagePath: null },
  ],
});
const nav = (): CheckoutNav => ({ back: jest.fn(), home: jest.fn(), addMore: jest.fn(), placed: jest.fn() });
const probe = () => screen.getByTestId('cart-probe').props.children as string;
const placeBtn = () => screen.getByTestId('place-order');
const disabled = (el: ReturnType<typeof screen.getByTestId>) => el.props.accessibilityState.disabled as boolean;

async function openCheckout(opts: { cart?: object | null; societyId?: string; n?: CheckoutNav } = {}) {
  if (opts.cart !== null) await AsyncStorage.setItem(CART_STORAGE_KEY, JSON.stringify(opts.cart ?? savedCart()));
  const n = opts.n ?? nav();
  await renderShop(<CheckoutView societyId={opts.societyId ?? ID.gp} nav={n} now={NOW} />);
  return n;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  mockVendor.mockResolvedValue(storePage());
  mockSlots.mockResolvedValue([slotToday, slotTomorrow]);
  mockAddresses.mockResolvedValue([address()]);
  mockPlace.mockResolvedValue({ order_id: ID.order, number: 'K7Q2M9', status: 'placed' });
  mockSave.mockResolvedValue(undefined);
  mockParams = {};
  mockNet = { online: true, weak: false };
});

describe('cart + checkout (spec §4.8)', () => {
  it('empty cart offers to start shopping', async () => {
    const n = await openCheckout({ cart: null });
    await waitFor(() => expect(screen.getByTestId('cart-empty')).toBeTruthy());
    await fireEvent.press(screen.getByText('Start shopping'));
    expect(n.home).toHaveBeenCalled();
  });

  it('lines, slots (first preselected), bill details with the weight note, and no fee rows', async () => {
    await openCheckout();
    await waitFor(() => expect(screen.getByTestId(`slot-${ID.stop}-2026-11-29`)).toBeTruthy());
    expect(screen.getByText('From Ramesh Sabzi')).toBeTruthy();
    expect(screen.getByTestId(`line-${ID.tomato}-qty`).props.children).toBe('750 g');
    expect(screen.getByTestId(`line-total-${ID.tomato}`).props.children).toBe('₹30');
    expect(screen.getByTestId('bill-total').props.children).toBe('₹60');
    expect(screen.getByTestId(`slot-${ID.stop}-2026-11-29`).props.accessibilityState.selected).toBe(true);
    expect(screen.getByText('Pick up at Gate 1')).toBeTruthy();
    expect(screen.getByText('Pay Ramesh in cash or UPI when you get your order.')).toBeTruthy();
    expect(screen.getByTestId('weight-note')).toBeTruthy();
    expect(screen.queryByText(/fee/i)).toBeNull();
    await fireEvent.press(screen.getByTestId(`line-${ID.tomato}-plus`));
    expect(screen.getByTestId('bill-total').props.children).toBe('₹70');
  });

  it('Place order: validated input, cart cleared, success screen', async () => {
    const events: [string, Record<string, unknown>][] = [];
    setAnalyticsSink((e, p) => events.push([e, p as Record<string, unknown>]));
    const n = await openCheckout();
    await waitFor(() => expect(disabled(placeBtn())).toBe(false));
    await fireEvent.press(screen.getByTestId(`slot-${ID.stop}-2026-11-30`));
    await fireEvent.changeText(screen.getByTestId('note-input'), 'Also bring coriander');
    await fireEvent.press(placeBtn());
    await waitFor(() => expect(n.placed).toHaveBeenCalledWith({ order_id: ID.order, number: 'K7Q2M9', status: 'placed' }, 'Ramesh Sabzi'));
    const [input, clientId] = mockPlace.mock.calls[0]!;
    expect(input).toEqual({
      vendor_id: ID.ramesh,
      society_id: ID.gp,
      stop_id: ID.stop,
      date: '2026-11-30',
      fulfilment: 'pickup',
      items: [{ item_id: ID.tomato, unit: 'kg', qty: 0.75 }, { item_id: ID.methi, unit: 'bunch', qty: 2 }],
      note: 'Also bring coriander',
    });
    expect(typeof clientId).toBe('string');
    expect(probe()).toBe('empty');
    const placed = events.find(([e]) => e === 'order_placed')![1];
    expect(placed).toMatchObject({ order_id: ID.order, vendor_id: ID.ramesh, lines: 2, fulfilment: 'pickup', has_note: true, weighed_items: true });
    expect(JSON.stringify(placed)).not.toContain('coriander');
    setAnalyticsClient(null);
  });

  it('a failed submit retried with the same cart reuses the same client id', async () => {
    mockPlace.mockRejectedValueOnce(new AppErrorException({ code: 'unknown', message: en.errors.unknown }));
    const n = await openCheckout();
    await waitFor(() => expect(disabled(placeBtn())).toBe(false));
    await fireEvent.press(placeBtn());
    await waitFor(() => expect(screen.getByTestId('checkout-error')).toBeTruthy());
    await fireEvent.press(placeBtn());
    await waitFor(() => expect(n.placed).toHaveBeenCalled());
    expect(mockPlace).toHaveBeenCalledTimes(2);
    expect(mockPlace.mock.calls[1]![1]).toBe(mockPlace.mock.calls[0]![1]);
  });

  it('a changed cart gets a new client id', async () => {
    mockPlace.mockRejectedValueOnce(new AppErrorException({ code: 'unknown', message: en.errors.unknown }));
    const n = await openCheckout();
    await waitFor(() => expect(disabled(placeBtn())).toBe(false));
    await fireEvent.press(placeBtn());
    await waitFor(() => expect(screen.getByTestId('checkout-error')).toBeTruthy());
    await fireEvent.press(screen.getByTestId(`line-${ID.methi}-plus`));
    await fireEvent.press(placeBtn());
    await waitFor(() => expect(n.placed).toHaveBeenCalled());
    expect(mockPlace.mock.calls[1]![1]).not.toBe(mockPlace.mock.calls[0]![1]);
  });

  it('slot_closed: refetches the visits and asks to pick again', async () => {
    mockPlace.mockRejectedValueOnce(new AppErrorException({ code: 'slot_closed', message: en.errors.slot_closed }));
    await openCheckout();
    await waitFor(() => expect(disabled(placeBtn())).toBe(false));
    mockSlots.mockResolvedValue([slotTomorrow]);
    await fireEvent.press(placeBtn());
    await waitFor(() => expect(screen.getByText('That visit just closed for orders. Pick another one.')).toBeTruthy());
    expect(mockSlots.mock.calls.length).toBeGreaterThanOrEqual(2);
    await waitFor(() => expect(screen.queryByTestId(`slot-${ID.stop}-2026-11-29`)).toBeNull());
    expect(screen.getByTestId(`slot-${ID.stop}-2026-11-30`).props.accessibilityState.selected).toBe(true);
  });

  it('no visits open: says so and Place order stays off', async () => {
    mockSlots.mockResolvedValue([]);
    await openCheckout();
    await waitFor(() => expect(screen.getByText('Ramesh has no visits open for orders right now.')).toBeTruthy());
    expect(disabled(placeBtn())).toBe(true);
  });

  it('no door option when the vendor does not deliver', async () => {
    mockVendor.mockResolvedValue(storePage({ delivery_available: false }));
    await openCheckout({ cart: savedCart({ deliveryAvailable: false }) });
    await waitFor(() => expect(screen.getByTestId('how-pickup')).toBeTruthy());
    expect(screen.queryByTestId('how-door')).toBeNull();
    expect(screen.queryByText('Deliver to my door')).toBeNull();
  });

  it('door delivery without a flat asks for it inline and saves it to the address (label kept)', async () => {
    await openCheckout();
    await waitFor(() => expect(screen.getByTestId('how-door')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('how-door'));
    await waitFor(() => expect(screen.getByTestId('flat-form')).toBeTruthy());
    expect(disabled(placeBtn())).toBe(true);
    await fireEvent.press(screen.getByTestId('save-flat'));
    expect(mockSave).not.toHaveBeenCalled();
    mockAddresses.mockResolvedValue([address({ tower: 'B', flat_no: '304' })]);
    await fireEvent.changeText(screen.getByTestId('tower-input'), 'B');
    await fireEvent.changeText(screen.getByTestId('flat-input'), '304');
    await fireEvent.press(screen.getByTestId('save-flat'));
    await waitFor(() => expect(mockSave).toHaveBeenCalledWith({ society_id: ID.gp, label: 'home', tower: 'B', flat_no: '304' }));
    await waitFor(() => expect(screen.queryByTestId('flat-form')).toBeNull());
    expect(disabled(placeBtn())).toBe(false);
    await fireEvent.press(placeBtn());
    await waitFor(() => expect(mockPlace).toHaveBeenCalled());
    expect(mockPlace.mock.calls[0]![0].fulfilment).toBe('door');
  });

  it('items no longer on the menu are dropped with a toast, prices refresh', async () => {
    mockVendor.mockResolvedValue(storePage({ items: [item('Tomato', { price: 44 })] }));
    await openCheckout();
    await waitFor(() => expect(screen.getByText('Removed Methi: no longer on the menu.')).toBeTruthy());
    expect(probe()).toBe(`${ID.ramesh}|${ID.tomato}:0.75`);
    expect(screen.getByTestId(`line-total-${ID.tomato}`).props.children).toBe('₹33');
  });

  it('an item sold out today closes today\'s visit only', async () => {
    mockVendor.mockResolvedValue(storePage({ items: [item('Tomato', { sold_out: true }), item('Methi')] }));
    await openCheckout();
    await waitFor(() => expect(screen.getByTestId('soldout-note')).toBeTruthy());
    expect(screen.getByTestId(`slot-${ID.stop}-2026-11-29`).props.accessibilityState.disabled).toBe(true);
    expect(screen.getByTestId(`slot-${ID.stop}-2026-11-30`).props.accessibilityState.selected).toBe(true);
    await fireEvent.press(placeBtn());
    await waitFor(() => expect(mockPlace).toHaveBeenCalled());
    expect(mockPlace.mock.calls[0]![0].date).toBe('2026-11-30');
  });

  it('a cart for another society asks to clear it', async () => {
    await openCheckout({ cart: savedCart({ societyId: ID.sai }) });
    await waitFor(() => expect(screen.getByTestId('other-society')).toBeTruthy());
    expect(disabled(placeBtn())).toBe(true);
    await fireEvent.press(screen.getByTestId('clear-cart'));
    await waitFor(() => expect(screen.getByTestId('cart-empty')).toBeTruthy());
  });

  it('"Add more items" goes back to the vendor page', async () => {
    const n = await openCheckout();
    await waitFor(() => expect(screen.getByTestId('add-more')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('add-more'));
    expect(n.addMore).toHaveBeenCalledWith(ID.ramesh);
  });
});

describe('order placed', () => {
  it('says the order is sent (not confirmed) and links to the order and Home', async () => {
    mockParams = { orderId: ID.order, number: 'K7Q2M9', vendor: 'Ramesh' };
    await renderShop(<OrderPlaced />);
    expect(screen.getByText("Order sent to Ramesh. We'll tell you when he accepts.")).toBeTruthy();
    expect(screen.getByText('Order #K7Q2M9')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('view-order'));
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/buyer/orders/[id]', params: { id: ID.order } });
    await fireEvent.press(screen.getByTestId('back-home'));
    // back to the Home already under this screen, never a second buyer layout (that crashed: two Realtime joins)
    expect(mockDismissTo).toHaveBeenCalledWith('/(buyer)/home');
  });
});

describe('Home screen (spec §4.2)', () => {
  it('offline with nothing cached shows the no-internet screen', async () => {
    mockNet = { online: false, weak: false };
    onlineManager.setOnline(false);
    try {
      await renderShop(<BuyerHome />);
      await waitFor(() => expect(screen.getByTestId('x01')).toBeTruthy());
      expect(mockHome).not.toHaveBeenCalled();
      screen.unmount();
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it('header shows the active address; address, search and bell navigate; cart bar sits at the bottom', async () => {
    mockHome.mockResolvedValue(home());
    mockAddresses.mockResolvedValue([address({ tower: 'B', flat_no: '304' })]);
    await AsyncStorage.setItem(CART_STORAGE_KEY, JSON.stringify(savedCart()));
    await renderShop(<BuyerHome />);
    await waitFor(() => expect(screen.getByTestId('address-line').props.children).toBe('B-304, Green Park Residency'));
    expect(screen.getByTestId('address-title').props.children).toBe('Home');
    await waitFor(() => expect(screen.getByTestId('cart-bar-summary').props.children).toBe('2 items · ₹60'));
    await fireEvent.press(screen.getByTestId('address-switcher'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/buyer/addresses', params: { pick: '1' } });
    await fireEvent.press(screen.getByTestId('search-bar'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/buyer/search', params: { society: ID.gp } });
    await fireEvent.press(screen.getByTestId('bell'));
    expect(mockPush).toHaveBeenLastCalledWith('/buyer/notifications');
    await waitFor(() => expect(screen.getByTestId('home-view')).toBeTruthy());
    expect(screen.queryByText(/Request/)).toBeNull();
  });
});
