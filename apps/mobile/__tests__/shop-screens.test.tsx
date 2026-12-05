import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';

const mockPush = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  router: { push: (...a: unknown[]) => mockPush(...a), replace: jest.fn(), back: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => mockParams,
  useFocusEffect: jest.fn(),
}));
jest.mock('../src/lib/storage', () => ({ publicUrl: (_b: string, p: string | null | undefined) => (p ? `https://img/${p}` : null) }));
const mockSearch = jest.fn();
const mockVendor = jest.fn();
jest.mock('../src/features/shop/api', () => ({
  ...jest.requireActual('../src/features/shop/api'),
  shopSearch: (...a: unknown[]) => mockSearch(...a),
  shopVendor: (...a: unknown[]) => mockVendor(...a),
  categoriesList: async () => (jest.requireActual('../src/test/shopFixtures') as typeof import('../src/test/shopFixtures')).categories,
}));
jest.mock('../src/features/buyer/hooks', () => ({
  usePrimarySociety: () => ({ primary: { id: '11111111-1111-4111-8111-111111111111', name: 'Green Park Residency' } }),
  useMySocieties: () => ({ data: [{ id: '11111111-1111-4111-8111-111111111111', name: 'Green Park Residency', is_primary: true }] }),
}));

/* eslint-disable import/first */
import { ShopHomeView, type ShopHomeActions } from '../src/features/shop/ShopHomeView';
import { StoreView, type StoreActions } from '../src/features/shop/StoreView';
import { ProductCard } from '../src/features/shop/ProductCard';
import { CartBar } from '../src/features/shop/CartBar';
import Search from '../app/buyer/search';
import { RECENT_SEARCHES_KEY } from '../src/features/shop/logic';
import { categories, home, ID, item, NOW, rail, renderShop, searchItem, storePage, sunitaRail } from '../src/test/shopFixtures';
/* eslint-enable import/first */

const homeActions = (): ShopHomeActions => ({ openVendor: jest.fn(), openCategory: jest.fn(), tellUs: jest.fn(), pickAnother: jest.fn(), retry: jest.fn() });
const storeActions = (): StoreActions => ({ follow: jest.fn(), call: jest.fn(), share: jest.fn(), seeReviews: jest.fn(), report: jest.fn(), goHome: jest.fn() });
const ramesh = { vendor_id: ID.ramesh, display_name: 'Ramesh Sabzi', avg_rating: 4.6, rating_count: 23, delivery_available: true };
const sunita = { vendor_id: ID.sunita, display_name: "Sunita's Sprouts", avg_rating: 3.9, rating_count: 8, delivery_available: false };
const probe = () => screen.getByTestId('cart-probe').props.children as string;

beforeEach(async () => {
  await AsyncStorage.clear();
  mockPush.mockReset();
  mockSearch.mockReset();
  mockVendor.mockReset().mockResolvedValue(storePage());
  mockParams = {};
});

describe('Home (spec §4.2)', () => {
  it('shows a skeleton while loading', async () => {
    await renderShop(<ShopHomeView home={undefined} loading error={false} actions={homeActions()} />);
    expect(screen.getByTestId('home-loading')).toBeTruthy();
  });
  it('shows an error with retry', async () => {
    const a = homeActions();
    await renderShop(<ShopHomeView home={undefined} loading={false} error actions={a} />);
    await fireEvent.press(screen.getByText('Retry'));
    expect(a.retry).toHaveBeenCalled();
  });
  it('not served yet: the existing empty-state copy and actions', async () => {
    const a = homeActions();
    await renderShop(<ShopHomeView home={home({ vendors: [] })} loading={false} error={false} actions={a} />);
    expect(screen.getByText('No vendors here yet')).toBeTruthy();
    await fireEvent.press(screen.getByText("Tell us your vendor's name"));
    await fireEvent.press(screen.getByText('Pick another society'));
    expect(a.tellUs).toHaveBeenCalled();
    expect(a.pickAnother).toHaveBeenCalled();
  });
  it('live strip when a vendor is at the gate; tap opens his page', async () => {
    const a = homeActions();
    await renderShop(<ShopHomeView home={home({ live: [{ vendor_id: ID.ramesh, display_name: 'Ramesh Sabzi', gate_name: 'Gate 1', status: 'at_gate', since: null }] })} loading={false} error={false} actions={a} now={NOW} />);
    expect(screen.getByText('Ramesh Sabzi is at Gate 1 now')).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`live-${ID.ramesh}`));
    expect(a.openVendor).toHaveBeenCalledWith(ID.ramesh);
  });
  it('no live strip and no banner when nothing is live', async () => {
    await renderShop(<ShopHomeView home={home()} loading={false} error={false} actions={homeActions()} now={NOW} />);
    expect(screen.queryByTestId('live-strip')).toBeNull();
    expect(screen.queryByTestId('home-banner')).toBeNull();
  });
  it('category tiles: All + each category', async () => {
    const a = homeActions();
    await renderShop(<ShopHomeView home={home()} loading={false} error={false} actions={a} now={NOW} />);
    await fireEvent.press(screen.getByTestId('category-all'));
    await fireEvent.press(screen.getByTestId(`category-${ID.fruits}`));
    expect(a.openCategory).toHaveBeenNthCalledWith(1, null);
    expect(a.openCategory).toHaveBeenNthCalledWith(2, ID.fruits);
  });
  it('evening deals are display-only: struck price, "At the gate this evening", no ADD', async () => {
    const deal = { ...item('Tomato', { deal_price: 30 }), vendor_id: ID.ramesh, vendor_name: 'Ramesh Sabzi', avg_rating: 4.6, delivery_available: true };
    await renderShop(<ShopHomeView home={home({ deals: [deal] })} loading={false} error={false} actions={homeActions()} now={NOW} />);
    const rail = screen.getByTestId('deals-rail');
    expect(within(rail).getAllByText('At the gate this evening').length).toBeGreaterThan(0);
    expect(within(rail).getByText('₹40')).toBeTruthy();
    expect(within(rail).queryByText('ADD')).toBeNull();
    expect(within(rail).queryAllByLabelText(/Add .* to cart/)).toHaveLength(0);
  });
  it('vendor cards: tags, rating · next visit, categories, rail; header opens the page', async () => {
    const a = homeActions();
    await renderShop(<ShopHomeView home={home()} loading={false} error={false} actions={a} now={NOW} />);
    expect(screen.getByTestId(`visit-${ID.ramesh}`).props.children).toBe('4.6 ★ · Today 6–8 PM');
    expect(screen.getByTestId(`delivers-${ID.ramesh}`)).toBeTruthy();
    expect(screen.queryByTestId(`delivers-${ID.sunita}`)).toBeNull();
    expect(within(screen.getByTestId(`vendor-rail-${ID.ramesh}`)).getByText('Vegetables, Leafy greens')).toBeTruthy();
    expect(screen.getByTestId(`product-${ID.ramesh}-${ID.tomato}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`vendor-open-${ID.ramesh}`));
    expect(a.openVendor).toHaveBeenCalledWith(ID.ramesh);
  });
  it('a vendor at the gate, one not coming, and one without a menu', async () => {
    const at = { vendor_id: ID.ramesh, stop_id: ID.stop, gate_id: 'g', gate_name: 'Gate 1', window_start: '08:00', window_end: '09:00', status: 'at_gate' as const, status_at: null, is_following: false };
    await renderShop(
      <ShopHomeView
        home={home({ vendors: [rail({ today: at }), sunitaRail({ today: { ...at, vendor_id: ID.sunita, status: 'not_coming' }, next_visit: null, items: null })] })}
        loading={false}
        error={false}
        actions={homeActions()}
        now={NOW}
      />,
    );
    expect(screen.getByTestId(`visit-${ID.ramesh}`).props.children).toBe('4.6 ★ · At the gate now');
    expect(screen.getByTestId(`visit-${ID.sunita}`).props.children).toBe('3.9 ★ · Not coming today');
    expect(screen.getByTestId(`no-menu-${ID.sunita}`).props.children).toBe('Menu not out yet');
  });
  it('filter chips: Home delivery, 4★ & above, Under ₹30, and clear', async () => {
    await renderShop(<ShopHomeView home={home()} loading={false} error={false} actions={homeActions()} now={NOW} />);
    await fireEvent.press(screen.getByTestId('filter-delivery'));
    expect(screen.queryByTestId(`vendor-rail-${ID.sunita}`)).toBeNull();
    expect(screen.getByTestId(`vendor-rail-${ID.ramesh}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('filter-delivery'));
    await fireEvent.press(screen.getByTestId('filter-rating4'));
    expect(screen.queryByTestId(`vendor-rail-${ID.sunita}`)).toBeNull();
    await fireEvent.press(screen.getByTestId('filter-rating4'));
    await fireEvent.press(screen.getByTestId('filter-under30'));
    expect(screen.queryByTestId(`product-${ID.ramesh}-${ID.tomato}`)).toBeNull();
    expect(screen.getByTestId(`product-${ID.ramesh}-${ID.methi}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('filter-delivery'));
    await fireEvent.press(screen.getByTestId('filter-rating4'));
    await fireEvent.press(screen.getByTestId('filter-under30'));
    await fireEvent.press(screen.getByTestId('filter-under30'));
    expect(screen.getByTestId(`vendor-rail-${ID.ramesh}`)).toBeTruthy();
  });
  it('filters that match nothing offer to clear', async () => {
    await renderShop(<ShopHomeView home={home({ vendors: [sunitaRail()] })} loading={false} error={false} actions={homeActions()} now={NOW} />);
    await fireEvent.press(screen.getByTestId('filter-delivery'));
    expect(screen.getByTestId('no-match')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('clear-filters'));
    expect(screen.getByTestId(`vendor-rail-${ID.sunita}`)).toBeTruthy();
  });
});

describe('product card and ADD (spec §4.3)', () => {
  it('ADD → stepper "− 500 g +" → steps of 250 g → removed below the minimum', async () => {
    await renderShop(<ProductCard item={item('Tomato')} vendor={ramesh} width={160} />);
    const id = `product-${ID.ramesh}-${ID.tomato}`;
    expect(screen.getByText('by Ramesh Sabzi')).toBeTruthy();
    expect(screen.queryByText(/Popular/)).toBeNull();
    await fireEvent.press(screen.getByTestId(`${id}-add`));
    expect(screen.getByTestId(`${id}-qty`).props.children).toBe('500 g');
    await fireEvent.press(screen.getByTestId(`${id}-plus`));
    expect(screen.getByTestId(`${id}-qty`).props.children).toBe('750 g');
    expect(probe()).toBe(`${ID.ramesh}|${ID.tomato}:0.75`);
    await fireEvent.press(screen.getByTestId(`${id}-minus`));
    await fireEvent.press(screen.getByTestId(`${id}-minus`));
    await fireEvent.press(screen.getByTestId(`${id}-minus`));
    expect(screen.getByTestId(`${id}-add`)).toBeTruthy();
    expect(probe()).toBe('empty');
  });
  it('count units step by one', async () => {
    await renderShop(<ProductCard item={item('Methi')} vendor={ramesh} width={160} />);
    const id = `product-${ID.ramesh}-${ID.methi}`;
    await fireEvent.press(screen.getByTestId(`${id}-add`));
    await fireEvent.press(screen.getByTestId(`${id}-plus`));
    expect(screen.getByTestId(`${id}-qty`).props.children).toBe('2 bunches');
  });
  it('"by vendor" is hidden on his own page; sold out today is greyed but can still be added', async () => {
    await renderShop(<ProductCard item={item('Tomato', { sold_out: true })} vendor={ramesh} width={160} showVendor={false} />);
    const id = `product-${ID.ramesh}-${ID.tomato}`;
    expect(screen.queryByText('by Ramesh Sabzi')).toBeNull();
    expect(screen.getByTestId(`${id}-soldout`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`${id}-add`));
    expect(probe()).toBe(`${ID.ramesh}|${ID.tomato}:0.5`);
  });
  it('a deal shows struck price → deal price, but ADD uses the regular price', async () => {
    await renderShop(
      <>
        <ProductCard item={item('Tomato', { deal_price: 30 })} vendor={ramesh} width={160} />
        <CartBar onPress={jest.fn()} />
      </>,
    );
    expect(screen.getByTestId(`product-${ID.ramesh}-${ID.tomato}-deal`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`product-${ID.ramesh}-${ID.tomato}-add`));
    expect(screen.getByTestId('cart-bar-summary').props.children).toBe('1 item · ₹20');
  });
  it('the same item from another vendor does not show this cart quantity', async () => {
    await renderShop(
      <>
        <ProductCard item={item('Tomato')} vendor={ramesh} width={160} />
        <ProductCard item={item('Tomato')} vendor={sunita} width={160} />
      </>,
    );
    await fireEvent.press(screen.getByTestId(`product-${ID.ramesh}-${ID.tomato}-add`));
    expect(screen.getByTestId(`product-${ID.sunita}-${ID.tomato}-add`)).toBeTruthy();
  });
  it('disabled when the vendor does not serve the society', async () => {
    await renderShop(<ProductCard item={item('Tomato')} vendor={ramesh} width={160} disabled />);
    expect(screen.getByTestId(`product-${ID.ramesh}-${ID.tomato}-add`).props.accessibilityState.disabled).toBe(true);
  });
});

describe('one vendor per cart (spec §4.7)', () => {
  const two = (
    <>
      <ProductCard item={item('Tomato')} vendor={ramesh} width={160} />
      <ProductCard item={item('Banana', { price: 30, unit: 'pack' })} vendor={sunita} width={160} />
      <CartBar onPress={jest.fn()} />
    </>
  );
  it('adding another vendor asks; Keep current cart leaves it alone', async () => {
    await renderShop(two);
    await fireEvent.press(screen.getByTestId(`product-${ID.ramesh}-${ID.tomato}-add`));
    await fireEvent.press(screen.getByTestId(`product-${ID.sunita}-${ID.banana}-add`));
    expect(screen.getByText("Your cart has items from Ramesh Sabzi. Start a new cart with Sunita's Sprouts?")).toBeTruthy();
    await fireEvent.press(screen.getByText('Keep current cart'));
    expect(probe()).toBe(`${ID.ramesh}|${ID.tomato}:0.5`);
  });
  it('Start new cart replaces it with the new vendor', async () => {
    await renderShop(two);
    await fireEvent.press(screen.getByTestId(`product-${ID.ramesh}-${ID.tomato}-add`));
    await fireEvent.press(screen.getByTestId(`product-${ID.sunita}-${ID.banana}-add`));
    await fireEvent.press(screen.getByText('Start new cart'));
    expect(probe()).toBe(`${ID.sunita}|${ID.banana}:1`);
    expect(screen.getByTestId('cart-bar-summary').props.children).toBe('1 item · ₹30');
  });
  it('cart bar: hidden when empty, then "n items · ₹total", tap opens the cart', async () => {
    const onPress = jest.fn();
    await renderShop(
      <>
        <ProductCard item={item('Tomato')} vendor={ramesh} width={160} />
        <ProductCard item={item('Methi')} vendor={ramesh} width={160} />
        <CartBar onPress={onPress} />
      </>,
    );
    expect(screen.queryByTestId('cart-bar')).toBeNull();
    await fireEvent.press(screen.getByTestId(`product-${ID.ramesh}-${ID.tomato}-add`));
    await fireEvent.press(screen.getByTestId(`product-${ID.ramesh}-${ID.methi}-add`));
    expect(screen.getByTestId('cart-bar-summary').props.children).toBe('2 items · ₹35');
    await fireEvent.press(screen.getByTestId('cart-bar'));
    expect(onPress).toHaveBeenCalled();
  });
});

describe('item sheet (spec §4.6)', () => {
  it('opens from a card with category, description, ADD and "More from"', async () => {
    mockVendor.mockResolvedValue(storePage({ items: [item('Tomato', { description: 'Fresh from Nashik' }), item('Methi')] }));
    await renderShop(<ProductCard item={item('Tomato', { description: 'Fresh from Nashik' })} vendor={ramesh} width={160} />);
    await fireEvent.press(screen.getByTestId(`product-${ID.ramesh}-${ID.tomato}-open`));
    expect(screen.getByTestId('item-sheet')).toBeTruthy();
    expect(screen.getByText('Fresh from Nashik')).toBeTruthy();
    await waitFor(() => expect(screen.getByText('More from Ramesh')).toBeTruthy());
    await waitFor(() => expect(screen.getByTestId('item-sheet-category').props.children).toBe('Vegetables'));
    await fireEvent.press(screen.getByTestId('item-sheet-add'));
    expect(probe()).toBe(`${ID.ramesh}|${ID.tomato}:0.5`);
    await fireEvent.press(screen.getByTestId('item-sheet-close'));
    expect(screen.queryByTestId('item-sheet')).toBeNull();
  });
});

describe('vendor store page (spec §4.5)', () => {
  it('loading, error and unavailable states', async () => {
    const a = storeActions();
    const r = await renderShop(<StoreView page={undefined} loading error={false} actions={a} onRetry={jest.fn()} />);
    expect(screen.getByTestId('store-loading')).toBeTruthy();
    const retry = jest.fn();
    await r.rerender(<StoreView page={undefined} loading={false} error actions={a} onRetry={retry} />);
    await fireEvent.press(screen.getByText('Retry'));
    expect(retry).toHaveBeenCalled();
    await r.rerender(<StoreView page={{ available: false }} loading={false} error={false} societyName="Green Park Residency" actions={a} onRetry={jest.fn()} />);
    expect(screen.getByTestId('vendor-unavailable')).toBeTruthy();
  });
  it('header, badges, actions and the menu grid without "by vendor"', async () => {
    const a = storeActions();
    await renderShop(<StoreView page={storePage()} loading={false} error={false} societyName="Green Park Residency" categories={categories} actions={a} onRetry={jest.fn()} now={NOW} />);
    expect(screen.getByText('Ramesh Sabzi')).toBeTruthy();
    expect(screen.getByText('4.6 · 23')).toBeTruthy();
    expect(screen.getByTestId('store-visit').props.children).toBe('Today 6–8 PM · Green Park Residency');
    expect(screen.getByTestId('store-delivers')).toBeTruthy();
    expect(screen.getByTestId('store-art')).toBeTruthy();
    expect(screen.getByText("Today's menu (2)")).toBeTruthy();
    expect(screen.getByTestId('menu-meta').props.children).toBe('Updated 6:40 AM');
    expect(screen.queryByText('by Ramesh Sabzi')).toBeNull();
    expect(screen.queryByText(/Request/)).toBeNull();
    await fireEvent.press(screen.getByTestId('call-button'));
    await fireEvent.press(screen.getByTestId('share-button'));
    await fireEvent.press(screen.getByTestId('follow-button'));
    await fireEvent.press(screen.getByTestId('see-reviews'));
    await fireEvent.press(screen.getByTestId('report-link'));
    expect([a.call, a.share, a.follow, a.seeReviews, a.report].every((f) => (f as jest.Mock).mock.calls.length === 1)).toBe(true);
    await fireEvent.press(screen.getByTestId(`product-${ID.ramesh}-${ID.tomato}-add`));
    expect(probe()).toBe(`${ID.ramesh}|${ID.tomato}:0.5`);
  });
  it('no Call button without allow_calls', async () => {
    await renderShop(<StoreView page={storePage({ allow_calls: false })} loading={false} error={false} actions={storeActions()} onRetry={jest.fn()} />);
    expect(screen.queryByTestId('call-button')).toBeNull();
  });
  it('search and category chips narrow the grid', async () => {
    await renderShop(<StoreView page={storePage()} loading={false} error={false} categories={categories} actions={storeActions()} onRetry={jest.fn()} />);
    await fireEvent.press(screen.getByTestId(`store-cat-${ID.leafy}`));
    expect(screen.queryByTestId(`product-${ID.ramesh}-${ID.tomato}`)).toBeNull();
    expect(screen.getByTestId(`product-${ID.ramesh}-${ID.methi}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('store-cat-all'));
    await fireEvent.changeText(screen.getByTestId('store-search'), 'tom');
    expect(screen.getByTestId(`product-${ID.ramesh}-${ID.tomato}`)).toBeTruthy();
    expect(screen.queryByTestId(`product-${ID.ramesh}-${ID.methi}`)).toBeNull();
    await fireEvent.changeText(screen.getByTestId('store-search'), 'okra');
    expect(screen.getByTestId('no-items-match')).toBeTruthy();
  });
  it('today\'s menu shows when it was updated', async () => {
    await renderShop(<StoreView page={storePage()} loading={false} error={false} actions={storeActions()} onRetry={jest.fn()} />);
    expect(screen.getByTestId('menu-meta').props.children).toBe('Updated 6:40 AM');
  });
  it('menu not out yet', async () => {
    await renderShop(<StoreView page={storePage({ items: null })} loading={false} error={false} actions={storeActions()} onRetry={jest.fn()} />);
    expect(screen.getByTestId('no-menu')).toBeTruthy();
    expect(screen.getByText('Menu not out yet')).toBeTruthy();
  });
  it('menu not out yet but own products: own products show, no "not out" message', async () => {
    await renderShop(<StoreView page={storePage({ items: [item('Banana', { kind: 'own' })] })} loading={false} error={false} actions={storeActions()} onRetry={jest.fn()} />);
    expect(screen.getByTestId('own-section')).toBeTruthy();
    expect(screen.queryByTestId('daily-section')).toBeNull();
    expect(screen.queryByTestId('no-menu')).toBeNull();
  });
  it('not serving this society: a notice, and ADD is off', async () => {
    await renderShop(<StoreView page={storePage({ serves_society: false })} loading={false} error={false} societyName="Sai Residency" actions={storeActions()} onRetry={jest.fn()} />);
    expect(screen.getByText("Doesn't come to Sai Residency")).toBeTruthy();
    const add = screen.getByTestId(`product-${ID.ramesh}-${ID.tomato}-add`);
    expect(add.props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(add);
    expect(probe()).toBe('empty');
  });
});

describe('search (spec §4.4)', () => {
  it('shows results across vendors in a grid', async () => {
    mockSearch.mockResolvedValue([searchItem('Tomato'), searchItem('Tomato', { vendor_id: ID.sunita, vendor_name: "Sunita's Sprouts" })]);
    await renderShop(<Search />);
    await fireEvent.changeText(screen.getByTestId('search-input'), 'tom');
    await waitFor(() => expect(screen.getByTestId('results-grid')).toBeTruthy());
    expect(mockSearch).toHaveBeenCalledWith(ID.gp, 'tom', null);
    expect(screen.getByText('by Ramesh Sabzi')).toBeTruthy();
    expect(screen.getByText("by Sunita's Sprouts")).toBeTruthy();
  });
  it('empty result: "No one has … near you yet."', async () => {
    mockSearch.mockResolvedValue([]);
    await renderShop(<Search />);
    await fireEvent.changeText(screen.getByTestId('search-input'), 'okra');
    await waitFor(() => expect(screen.getByText('No one has okra near you yet.')).toBeTruthy());
  });
  it('remembers searches on the device and runs a recent one', async () => {
    await AsyncStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(['palak']));
    mockSearch.mockResolvedValue([searchItem('Methi')]);
    await renderShop(<Search />);
    await waitFor(() => expect(screen.getByTestId('recent-palak')).toBeTruthy());
    await fireEvent.changeText(screen.getByTestId('search-input'), 'methi');
    await fireEvent(screen.getByTestId('search-input'), 'submitEditing');
    await waitFor(async () => expect(JSON.parse((await AsyncStorage.getItem(RECENT_SEARCHES_KEY))!)).toEqual(['methi', 'palak']));
    await act(async () => undefined);
  });
});
