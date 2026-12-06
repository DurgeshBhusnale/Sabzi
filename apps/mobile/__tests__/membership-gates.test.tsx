import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import type { MembershipStatus } from '@sabzi/shared';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => ({}),
  useFocusEffect: jest.fn(),
}));
jest.mock('../src/lib/storage', () => ({ publicUrl: () => null }));
jest.mock('../src/lib/supabase', () => {
  const ch = { on: () => ch, subscribe: () => ch };
  return { getSupabase: () => ({ channel: () => ch, removeChannel: jest.fn() }) };
});
jest.mock('../src/lib/offline/OfflineProvider', () => ({
  useOffline: () => ({ online: true, weak: false, runOrQueue: async (_k: string, _p: unknown, _l: string, direct: (cid: string) => Promise<unknown>) => ({ queued: false, result: await direct('cid-1') }) }),
}));
jest.mock('../src/features/notifications/BlockedBanner', () => ({ NotificationsBlockedBanner: () => null }));
jest.mock('../src/lib/analytics', () => ({ ...jest.requireActual('../src/lib/analytics'), track: jest.fn() }));
const mockVendor = jest.fn();
const mockSlots = jest.fn();
jest.mock('../src/features/shop/api', () => ({
  ...jest.requireActual('../src/features/shop/api'),
  shopVendor: (...a: unknown[]) => mockVendor(...a),
  orderSlots: (...a: unknown[]) => mockSlots(...a),
  categoriesList: async () => [],
}));
const mockPlace = jest.fn();
jest.mock('../src/features/orders/api', () => ({
  ...jest.requireActual('../src/features/orders/api'),
  placeOrder: (...a: unknown[]) => mockPlace(...a),
}));
const mockAddresses = jest.fn();
jest.mock('../src/features/address/api', () => ({
  addressKeys: { all: ['addresses'] },
  myAddresses: (...a: unknown[]) => mockAddresses(...a),
  saveAddress: jest.fn(),
}));
jest.mock('../src/features/buyer/hooks', () => ({
  usePrimarySociety: () => ({ primary: { id: '11111111-1111-4111-8111-111111111111', name: 'Green Park Residency' } }),
  useMySocieties: () => ({ data: [] }),
  useNotifications: () => ({ data: [] }),
}));
const mockStatus = jest.fn();
jest.mock('../src/features/membership/api', () => ({
  ...jest.requireActual('../src/features/membership/api'),
  membershipStatus: (...a: unknown[]) => mockStatus(...a),
  createMembershipOrder: async () => ({ key_id: 'rzp_test_ABCDEFGHIJKLMN', order_id: 'order_ABCDEFGHIJKLMN', amount_paise: 9900 }),
  confirmMembershipPayment: async () => 'activated',
}));
jest.mock('../src/features/membership/checkout', () => ({
  payInBrowser: async () => ({ status: 'success', ids: { razorpay_order_id: 'order_ABCDEFGHIJKLMN', razorpay_payment_id: 'pay_ABCDEFGHIJKLMN', razorpay_signature: 'a'.repeat(64) } }),
}));
// Vendor Menu tab: the editor itself is tested elsewhere; here only its Publish matters.
jest.mock('../src/features/vendor/MenuEditor', () => ({
  MenuEditor: ({ onPublish }: { onPublish: (items: unknown[]) => void }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Pressable } = require('react-native') as typeof import('react-native');
    return <Pressable testID="publish" accessibilityRole="button" onPress={() => onPublish([{ item_id: 'i1', price: 40, unit: 'kg' }])} />;
  },
}));
let mockToday: { data: unknown; isLoading: boolean } = { data: null, isLoading: false };
jest.mock('../src/features/vendor/hooks', () => ({
  vendorKeys: { today: ['vendor', 'today'], usual: ['vendor', 'usual'], myItems: ['vendor', 'myItems'] },
  useUsualItems: () => ({ data: [{ id: 'i1', name: 'Tomato', defaultUnit: 'kg' }], isLoading: false }),
  useSoldOut: () => ({ mutate: jest.fn() }),
  useStopsToday: () => ({ data: [] }),
  useMyItems: () => ({ data: [], isLoading: false }),
  useTodayMenu: () => mockToday,
  useLastMenu: () => ({ data: null, isLoading: false }),
  useInvalidateVendor: () => async () => undefined,
}));
const mockPublish = jest.fn();
jest.mock('../src/features/vendor/api', () => ({
  ...jest.requireActual('../src/features/vendor/api'),
  publishMenu: (...a: unknown[]) => mockPublish(...a),
}));

/* eslint-disable import/first */
import { CheckoutView, type CheckoutNav } from '../src/features/shop/CheckoutView';
import { CART_STORAGE_KEY } from '../src/features/cart/CartProvider';
import { AppErrorException, toAppError } from '../src/lib/errors';
import { MembershipBanner } from '../src/features/membership/MembershipBanner';
import { PendingList } from '../src/features/system/PendingActions';
import SetMenu from '../app/(vendor)/menu';
import { en } from '../src/i18n/en';
import { renderUi } from '../src/test/render';
import { ID, renderShop, storePage, testQueryClient } from '../src/test/shopFixtures';
/* eslint-enable import/first */

const PLAN = { id: 'p', role: 'buyer' as const, name: 'Pheri Membership', price_paise: 9900, duration_days: 30, perks: [], active: true };
const status = (o: Partial<MembershipStatus> = {}): MembershipStatus => ({
  role: 'buyer', required: true, active: false, source: 'none', ends_at: null, grace_until: null, payments_enabled: true, vendor_verified: null, plan: PLAN, ...o,
});
const NOW = new Date('2026-11-29T04:00:00Z');
const slot = { stop_id: ID.stop, date: '2026-11-29', window_start: '18:00', window_end: '20:00', gate_name: 'Gate 1', slot_start: '2026-11-29T12:30:00Z', slot_end: '2026-11-29T14:30:00Z', cutoff_at: '2026-11-29T07:30:00Z' };
const cart = {
  vendorId: ID.ramesh, vendorName: 'Ramesh Sabzi', societyId: ID.gp, deliveryAvailable: true, updatedAt: '2026-11-29T04:00:00Z',
  lines: [{ itemId: ID.tomato, name: 'Tomato', unit: 'kg', price: 40, qty: 1, imagePath: null }],
};
const nav = (): CheckoutNav => ({ back: jest.fn(), home: jest.fn(), addMore: jest.fn(), placed: jest.fn() });
const membershipRequired = () => new AppErrorException(toAppError({ message: 'membership_required' }));

async function openCheckout() {
  await AsyncStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
  const n = nav();
  await renderShop(<CheckoutView societyId={ID.gp} nav={n} now={NOW} />);
  await waitFor(() => expect(screen.getByTestId('place-order').props.accessibilityState.disabled).toBe(false));
  return n;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  mockVendor.mockResolvedValue(storePage());
  mockSlots.mockResolvedValue([slot]);
  mockAddresses.mockResolvedValue([{ society_id: ID.gp, society_name: 'Green Park Residency', area: 'karve_nagar', address: null, label: 'home', tower: null, flat_no: null, is_primary: true, served: true }]);
  mockPlace.mockResolvedValue({ order_id: ID.order, number: 'K7Q2M9', status: 'placed' });
  mockPublish.mockResolvedValue({ followers: 12 });
  mockToday = { data: null, isLoading: false };
});

describe('buyer checkout gate', () => {
  it('a buyer who needs a membership sees why, and Place order opens the sheet', async () => {
    mockStatus.mockResolvedValue(status());
    await openCheckout();
    expect(await screen.findByText(en.membership.neededToOrder)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('place-order'));
    expect(await screen.findByTestId('membership-sheet')).toBeTruthy();
    expect(mockPlace).not.toHaveBeenCalled();
  });
  it('with membership not required, Place order places the order', async () => {
    mockStatus.mockResolvedValue(status({ required: false }));
    const n = await openCheckout();
    await fireEvent.press(screen.getByTestId('place-order'));
    await waitFor(() => expect(n.placed).toHaveBeenCalled());
    expect(screen.queryByText(en.membership.neededToOrder)).toBeNull();
  });
  it('a membership_required answer opens the sheet; after paying, the same order is placed with the same key', async () => {
    mockStatus.mockResolvedValue(status({ required: false }));
    mockPlace.mockRejectedValueOnce(membershipRequired());
    const n = await openCheckout();
    await fireEvent.press(screen.getByTestId('place-order'));
    expect(await screen.findByTestId('membership-sheet')).toBeTruthy();
    expect(screen.queryByText(en.errors.membership_required)).toBeNull();
    await fireEvent.press(await screen.findByText('Pay ₹99'));
    await waitFor(() => expect(n.placed).toHaveBeenCalled());
    expect(mockPlace).toHaveBeenCalledTimes(2);
    expect(mockPlace.mock.calls[1]![1]).toBe(mockPlace.mock.calls[0]![1]);
  });
});

/** Status already in the cache, as when the vendor opened the app earlier (no race with the first fetch). */
const renderMenu = (s: MembershipStatus) => {
  const qc = testQueryClient();
  qc.setQueryData(['membership', 'status'], s);
  mockStatus.mockResolvedValue(s);
  return renderUi(<QueryClientProvider client={qc}><SetMenu /></QueryClientProvider>, { mode: 'vendor' });
};

describe('vendor publish gate', () => {
  it('a vendor who needs a membership gets the sheet instead of publishing', async () => {
    await renderMenu(status({ role: 'vendor', vendor_verified: true }));
    await fireEvent.press(await screen.findByTestId('publish'));
    expect(await screen.findByTestId('membership-sheet')).toBeTruthy();
    expect(mockPublish).not.toHaveBeenCalled();
  });
  it('after paying, the menu is published', async () => {
    await renderMenu(status({ role: 'vendor', vendor_verified: true }));
    await fireEvent.press(await screen.findByTestId('publish'));
    await fireEvent.press(await screen.findByText('Pay ₹99'));
    await waitFor(() => expect(mockPublish).toHaveBeenCalledTimes(1));
  });
  it("editing today's already published menu is not gated (the server allows it)", async () => {
    mockToday = { data: { id: 'm', date: '2026-11-29', publishedAt: '2026-11-29T02:00:00Z', lines: [] }, isLoading: false };
    await renderMenu(status({ role: 'vendor', vendor_verified: true }));
    await fireEvent.press(await screen.findByTestId('publish'));
    await waitFor(() => expect(mockPublish).toHaveBeenCalledTimes(1));
  });
});

describe('membership banner (vendor Today)', () => {
  it('in grace, says renew by the date', async () => {
    await renderUi(<QueryClientProvider client={testQueryClient()}><MembershipBanner role="vendor" status={status({ role: 'vendor', active: true, source: 'grace', ends_at: '2026-12-01T00:00:00Z', grace_until: '2026-12-03T00:00:00Z' })} /></QueryClientProvider>);
    expect(screen.getByText(/Renew by 3 Dec 2026/)).toBeTruthy();
    expect(screen.getByText(en.membership.renew)).toBeTruthy();
  });
  it('shows nothing when there is nothing to say', async () => {
    await renderUi(<QueryClientProvider client={testQueryClient()}><MembershipBanner role="vendor" status={status({ required: false })} /></QueryClientProvider>);
    expect(screen.queryByTestId('membership-banner')).toBeNull();
  });
});

describe('pending actions list', () => {
  it('a publish refused for membership says "Membership needed"', async () => {
    await renderUi(
      <PendingList
        actions={[{ clientId: 'm1', kind: 'publish_menu', payload: {}, label: 'menu', createdAt: NOW.getTime(), status: 'failed', attempts: 8, nextAttemptAt: 0, lastError: 'membership_required' }]}
        onRetry={jest.fn()}
        onConfirm={jest.fn()}
      />,
    );
    expect(screen.getByText(en.membership.queueBlocked)).toBeTruthy();
    expect(screen.getByText(en.common.retry)).toBeTruthy();
  });
});
