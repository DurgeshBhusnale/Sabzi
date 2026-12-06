import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { renderUi } from '../src/test/render';
import { address, NOW, order } from '../src/test/orderFixtures';

// Buyer shop revamp, lane 2: screen wiring (confirm dialogs and the RPCs they call), with APIs mocked.
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), navigate: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => mockParams,
}));

const mockCancel = jest.fn(async (..._a: unknown[]) => undefined);
const mockRespond = jest.fn(async (..._a: unknown[]) => undefined);
const mockReport = jest.fn(async (..._a: unknown[]) => undefined);
jest.mock('../src/features/orders/api', () => ({
  orderKeys: { all: ['orders'], mine: ['orders', 'mine'], detail: (id: string) => ['orders', 'detail', id] },
  cancelOrder: (...a: unknown[]) => mockCancel(...a),
  respondToPrice: (...a: unknown[]) => mockRespond(...a),
  reportOrderNotReceived: (...a: unknown[]) => mockReport(...a),
}));
const mockRemove = jest.fn(async (..._a: unknown[]) => undefined);
const mockSave = jest.fn(async (..._a: unknown[]) => undefined);
jest.mock('../src/features/address/api', () => ({
  addressKeys: { all: ['addresses'] },
  removeAddress: (...a: unknown[]) => mockRemove(...a),
  saveAddress: (...a: unknown[]) => mockSave(...a),
}));
const mockPrimary = jest.fn(async (..._a: unknown[]) => undefined);
const mockServed = jest.fn(async (..._a: unknown[]) => true);
jest.mock('../src/features/buyer/api', () => ({
  setPrimarySociety: (...a: unknown[]) => mockPrimary(...a),
  societyServed: (...a: unknown[]) => mockServed(...a),
}));
const GP = '40000000-0000-4000-8000-000000000001';
const TV = '40000000-0000-4000-8000-000000000002';
const gpAddr = (o: Parameters<typeof address>[1] = {}) => address(GP, { society_name: 'Green Park Residency', ...o });
const tvAddr = (o: Parameters<typeof address>[1] = {}) => address(TV, { society_name: 'Tulsi Vihar', ...o });
const mockSocs = [
  { id: GP, name: 'Green Park Residency', area: 'karve_nagar', address: '', lat: 18.4895, lng: 73.8215, flats_count: 420 },
  { id: TV, name: 'Tulsi Vihar', area: 'sus_pashan', address: '', lat: 18.5372, lng: 73.7905, flats_count: 310 },
];
jest.mock('../src/features/buyer/hooks', () => ({
  buyerKeys: { mine: ['buyer', 'my-societies'] },
  useSocieties: () => ({ data: mockSocs, isLoading: false, refetch: jest.fn() }),
}));
let mockOrders: unknown[] | undefined = [];
let mockDetail: unknown;
let mockAddresses: unknown[] = [];
jest.mock('../src/features/account-shop/hooks', () => ({
  useMyOrders: () => ({ data: mockOrders, isLoading: false, isError: false, isRefetching: false, refetch: jest.fn(), dataUpdatedAt: 0 }),
  useOrderDetail: () => ({ data: mockDetail, isLoading: false, isError: false, isRefetching: false, refetch: jest.fn(), dataUpdatedAt: 0 }),
  useAddresses: () => ({ data: mockAddresses, isLoading: false, isError: false, isRefetching: false, refetch: jest.fn(), dataUpdatedAt: 0 }),
  useRateableVendors: () => new Set<string>(),
}));
const mockReorder = jest.fn();
jest.mock('../src/features/account-shop/useReorder', () => ({
  useReorder: () => ({ reorder: mockReorder, busyId: null, dialog: null, noticeFor: () => null }),
}));
jest.mock('../src/lib/permissions', () => ({ locationPermission: async () => 'denied', requestLocationPermission: async () => 'denied', currentPosition: async () => null }));
const mockInvalidate = jest.fn(async () => undefined);
jest.mock('@tanstack/react-query', () => ({ ...jest.requireActual('@tanstack/react-query'), useQueryClient: () => ({ invalidateQueries: mockInvalidate }) }));

// eslint-disable-next-line import/first
import { router as mockRouter } from 'expo-router';
// eslint-disable-next-line import/first
import BuyerOrders from '../app/(buyer)/orders';
// eslint-disable-next-line import/first
import OrderDetailScreen from '../app/buyer/orders/[id]';
// eslint-disable-next-line import/first
import Addresses from '../app/buyer/addresses';
// eslint-disable-next-line import/first
import AddressEdit from '../app/buyer/address-edit';
// eslint-disable-next-line import/first
import { setActiveSociety, useBuyer } from '../src/features/buyer/BuyerContext';

beforeAll(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'queueMicrotask'] });
});
afterAll(() => jest.useRealTimers());
beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
  setActiveSociety(null);
});

describe('Orders tab', () => {
  it('Cancel asks first; Keep order does nothing, Cancel order calls cancel_order', async () => {
    mockOrders = [order({ id: 'o1' })];
    await renderUi(<BuyerOrders />);
    await fireEvent.press(screen.getByTestId('order-cancel-o1'));
    expect(screen.getByText('Cancel this order?')).toBeTruthy();
    await fireEvent.press(screen.getByText('Keep order'));
    expect(mockCancel).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('order-cancel-o1'));
    await fireEvent.press(within(screen.getByTestId('dialog-destructive')).getByText('Cancel order'));
    await waitFor(() => expect(mockCancel).toHaveBeenCalledWith('o1'));
    await waitFor(() => expect(screen.getByText('Order cancelled.')).toBeTruthy());
    expect(mockInvalidate).toHaveBeenCalledWith({ queryKey: ['orders'] });
  });
  it('card opens the order; Reorder and Rate use their flows', async () => {
    mockOrders = [order({ id: 'o2', status: 'delivered' })];
    await renderUi(<BuyerOrders />);
    await fireEvent.press(screen.getByTestId('order-card-o2'));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/buyer/orders/[id]', params: { id: 'o2' } });
    await fireEvent.press(screen.getByTestId('order-reorder-o2'));
    expect(mockReorder).toHaveBeenCalledWith(expect.objectContaining({ id: 'o2' }));
  });
});

describe('Order detail', () => {
  it('price review: Accept new price calls respond_to_price(true)', async () => {
    mockParams = { id: 'o1' };
    mockDetail = order({ status: 'price_changed' });
    await renderUi(<OrderDetailScreen />);
    expect(screen.getByText('Order #K7Q2M9')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('detail-accept-price'));
    await waitFor(() => expect(mockRespond).toHaveBeenCalledWith('o1', true));
    await waitFor(() => expect(screen.getByText('New price accepted. Your order is confirmed.')).toBeTruthy());
  });
  it('price review: Cancel (after confirm) declines the new price', async () => {
    mockParams = { id: 'o1' };
    mockDetail = order({ status: 'price_changed' });
    await renderUi(<OrderDetailScreen />);
    await fireEvent.press(screen.getByTestId('detail-cancel'));
    await fireEvent.press(within(screen.getByTestId('dialog-destructive')).getByText('Cancel order'));
    await waitFor(() => expect(mockRespond).toHaveBeenCalledWith('o1', false));
    expect(mockCancel).not.toHaveBeenCalled();
  });
  it('waiting order: Cancel calls cancel_order', async () => {
    mockParams = { id: 'o1' };
    mockDetail = order({ status: 'placed' });
    await renderUi(<OrderDetailScreen />);
    await fireEvent.press(screen.getByTestId('detail-cancel'));
    await fireEvent.press(within(screen.getByTestId('dialog-destructive')).getByText('Cancel order'));
    await waitFor(() => expect(mockCancel).toHaveBeenCalledWith('o1'));
  });
  it('"I didn\'t get it" reports after a confirm and then shows thanks', async () => {
    mockParams = { id: 'o1' };
    mockDetail = order({ status: 'delivered', delivered_at: '2026-11-28T10:00:00Z' });
    await renderUi(<OrderDetailScreen />);
    await fireEvent.press(screen.getByTestId('detail-dispute'));
    await fireEvent.press(screen.getByText('Tell the team'));
    await waitFor(() => expect(mockReport).toHaveBeenCalledWith('o1'));
    await waitFor(() => expect(screen.getByTestId('dispute-sent')).toBeTruthy());
    expect(screen.queryByTestId('detail-dispute')).toBeNull();
  });
  it('load error with retry', async () => {
    mockParams = { id: 'o1' };
    mockDetail = undefined;
    await renderUi(<OrderDetailScreen />);
    expect(screen.getByTestId('detail-load-error')).toBeTruthy();
  });
});

describe('Select your society', () => {
  it('tap selects the address for every screen; in pick mode it goes back', async () => {
    mockParams = { pick: '1' };
    mockAddresses = [gpAddr({ is_primary: true }), tvAddr()];
    await renderUi(<Addresses />);
    await fireEvent.press(screen.getByTestId(`address-select-${TV}`));
    expect(mockRouter.back).toHaveBeenCalled();
    let seen: string | null = null;
    function Probe() {
      seen = useBuyer().societyId;
      return null;
    }
    await renderUi(<Probe />);
    expect(seen).toBe(TV);
  });
  it('removing the primary (selected) address calls remove_address and falls back to the new primary', async () => {
    mockAddresses = [gpAddr({ is_primary: true }), tvAddr()];
    setActiveSociety(GP);
    await renderUi(<Addresses />);
    await fireEvent.press(screen.getByTestId(`address-menu-${GP}`));
    await fireEvent.press(screen.getByTestId('menu-remove'));
    await fireEvent.press(within(screen.getByTestId('dialog-destructive')).getByText('Remove'));
    await waitFor(() => expect(mockRemove).toHaveBeenCalledWith(GP));
    await waitFor(() => expect(screen.getByText('Address removed.')).toBeTruthy());
    let seen: string | null = 'x';
    function Probe() {
      seen = useBuyer().societyId;
      return null;
    }
    await renderUi(<Probe />);
    expect(seen).toBeNull();
    expect(mockInvalidate).toHaveBeenCalledWith({ queryKey: ['addresses'] });
  });
  it('Make default calls set_primary_society', async () => {
    mockAddresses = [gpAddr({ is_primary: true }), tvAddr()];
    await renderUi(<Addresses />);
    await fireEvent.press(screen.getByTestId(`address-menu-${TV}`));
    await fireEvent.press(screen.getByTestId('menu-default'));
    await waitFor(() => expect(mockPrimary).toHaveBeenCalledWith(TV));
  });
  it('a new served society opens the address form; an unserved one keeps the not-served flow', async () => {
    mockParams = { pick: '1' };
    mockAddresses = [gpAddr({ is_primary: true })];
    await renderUi(<Addresses />);
    await fireEvent.changeText(screen.getByTestId('address-search'), 'tulsi');
    await fireEvent.press(screen.getByTestId('society-Tulsi Vihar'));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/buyer/address-edit', params: { societyId: TV, returnTo: 'home' } }));
    mockServed.mockResolvedValueOnce(false);
    await fireEvent.press(screen.getByTestId('society-Tulsi Vihar'));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/buyer-setup/not-served', params: { name: 'Tulsi Vihar', id: TV } }));
  });
});

describe('Address edit', () => {
  it('saves a new address, makes it active and returns home in pick mode', async () => {
    mockParams = { societyId: TV, returnTo: 'home' };
    mockAddresses = [gpAddr({ is_primary: true })];
    await renderUi(<AddressEdit />);
    expect(screen.getByText('Add address')).toBeTruthy();
    expect(screen.getByText('Tulsi Vihar')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('address-flat'), '12');
    await fireEvent.press(screen.getByTestId('address-save'));
    await waitFor(() => expect(mockSave).toHaveBeenCalledWith({ society_id: TV, label: 'home', tower: null, flat_no: '12' }));
    await waitFor(() => expect(mockRouter.dismissTo).toHaveBeenCalledWith('/(buyer)/home'));
  });
  it('edits an existing address and goes back', async () => {
    mockParams = { societyId: GP };
    mockAddresses = [gpAddr({ is_primary: true, label: 'other' })];
    await renderUi(<AddressEdit />);
    expect(screen.getByText('Edit address')).toBeTruthy();
    expect(screen.getByTestId('address-flat').props.value).toBe('304');
    await fireEvent.press(screen.getByTestId('address-save'));
    await waitFor(() => expect(mockSave).toHaveBeenCalledWith({ society_id: GP, label: 'other', tower: 'B', flat_no: '304' }));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  });
});
