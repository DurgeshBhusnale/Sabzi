import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), navigate: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => mockParams,
  useFocusEffect: jest.fn(),
}));
jest.mock('../src/lib/storage', () => ({ publicUrl: () => null }));
jest.mock('../src/lib/offline/OfflineProvider', () => ({
  useOffline: () => ({ online: true, weak: false, runOrQueue: async (_k: string, _p: unknown, _l: string, direct: (cid: string) => Promise<unknown>) => ({ queued: false, result: await direct('cid-1') }) }),
}));
jest.mock('../src/lib/analytics', () => ({ ...jest.requireActual('../src/lib/analytics'), track: jest.fn() }));
jest.mock('../src/features/shop/api', () => ({ ...jest.requireActual('../src/features/shop/api'), categoriesList: async () => [] }));
jest.mock('../src/features/membership/api', () => ({
  ...jest.requireActual('../src/features/membership/api'),
  membershipStatus: async () => ({ role: 'vendor', required: false, active: false, source: 'none', ends_at: null, grace_until: null, payments_enabled: false, vendor_verified: true, plan: null }),
}));
jest.mock('../src/features/vendor/MyProductsPanel', () => ({
  MyProductsPanel: ({ initialSegment }: { initialSegment: string }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require('react-native') as typeof import('react-native');
    return <Text testID="products-panel">{initialSegment}</Text>;
  },
}));
const mockMutate = jest.fn();
const TODAY = {
  id: 'm', date: '2026-12-06', publishedAt: '2026-12-06T01:12:00Z', updatedAt: '2026-12-06T01:12:00Z', stockPhotoPath: null, stockPhotoAt: null,
  lines: [
    { itemId: 't', name: 'Tomato', price: 40, unit: 'kg', soldOut: false, dealPrice: null },
    { itemId: 'o', name: 'Onion', price: 30, unit: 'kg', soldOut: false, dealPrice: null },
  ],
};
jest.mock('../src/features/vendor/hooks', () => ({
  vendorKeys: { today: ['vendor', 'today'], usual: ['vendor', 'usual'], myItems: ['vendor', 'myItems'], stops: ['vendor', 'stops'] },
  useUsualItems: () => ({ data: [{ id: 't', name: 'Tomato', defaultUnit: 'kg' }, { id: 'o', name: 'Onion', defaultUnit: 'kg' }], isLoading: false }),
  useTodayMenu: () => ({ data: TODAY, isLoading: false, isRefetching: false }),
  useLastMenu: () => ({ data: null, isLoading: false }),
  useInvalidateVendor: () => async () => undefined,
  useSoldOut: () => ({ mutate: mockMutate }),
  useStopsToday: () => ({ data: [] }),
}));
jest.mock('../src/features/vendor-orders/hooks', () => ({ useVendorOrders: () => ({ data: [] }), useInvalidateVendorOrders: () => async () => undefined }));
const mockPublish = jest.fn();
jest.mock('../src/features/vendor/api', () => ({ ...jest.requireActual('../src/features/vendor/api'), publishMenu: (...a: unknown[]) => mockPublish(...a) }));

/* eslint-disable import/first */
import MenuTab from '../app/(vendor)/menu';
import { renderUi } from '../src/test/render';
import { testQueryClient } from '../src/test/shopFixtures';
/* eslint-enable import/first */

jest.setTimeout(20_000);
const render = () => renderUi(<QueryClientProvider client={testQueryClient()}><MenuTab /></QueryClientProvider>, { mode: 'vendor' });

beforeEach(() => {
  mockParams = {};
  jest.clearAllMocks();
  mockPublish.mockResolvedValue({ followers: 12 });
});

describe('Menu tab route', () => {
  it('published: status chip, list, the switch saves at once', async () => {
    await render();
    expect(screen.getByTestId('menu-status').props.children).toBe('Live · 2 items · 6:42 AM');
    expect(screen.getByTestId('menu-list')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('menu-stock-Onion'));
    expect(mockMutate).toHaveBeenCalledWith({ itemId: 'o', soldOut: true }, expect.anything());
    expect(screen.queryByTestId('menu-update')).toBeNull();
  });

  it('a stock save that fails shows its message under that row', async () => {
    mockMutate.mockImplementation((_v: unknown, o: { onError: (e: Error) => void }) => o.onError(new Error('Network down')));
    await render();
    await fireEvent.press(screen.getByTestId('menu-stock-Tomato'));
    expect(screen.getByTestId('menu-stock-error-Tomato')).toBeTruthy();
  });

  it('Update menu publishes the edited menu and says so', async () => {
    await render();
    await fireEvent.press(screen.getByTestId('menu-price-Onion'));
    await fireEvent.press(screen.getByTestId('menu-remove'));
    await fireEvent.press(screen.getByText('Update menu (1 change)'));
    await waitFor(() => expect(mockPublish).toHaveBeenCalledTimes(1));
    expect(mockPublish.mock.calls[0][0]).toEqual([{ item_id: 't', price: 40, unit: 'kg' }]);
    expect(await screen.findByText('Menu updated. Buyers see it now.')).toBeTruthy();
    expect(screen.queryByTestId('menu-update')).toBeNull();
  });

  it('a failed update shows the error next to the button and keeps the changes', async () => {
    mockPublish.mockRejectedValueOnce(new Error('boom'));
    await render();
    await fireEvent.press(screen.getByTestId('menu-price-Onion'));
    await fireEvent.press(screen.getByTestId('menu-remove'));
    await fireEvent.press(screen.getByText('Update menu (1 change)'));
    expect(await screen.findByTestId('menu-update-notice')).toBeTruthy();
    expect(screen.getByText('Update menu (1 change)')).toBeTruthy();
  });

  it('My products segment, and old links open it with own products', async () => {
    await render();
    await fireEvent.press(screen.getByTestId('menu-segments-products'));
    expect(screen.getByTestId('products-panel').props.children).toBe('daily');
    mockParams = { segment: 'products', tab: 'own' };
    await render();
    expect(screen.getAllByTestId('products-panel').at(-1)!.props.children).toBe('own');
  });
});
