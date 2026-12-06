import { fireEvent, screen } from '@testing-library/react-native';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => ({}),
  useFocusEffect: jest.fn(),
}));
jest.mock('../src/lib/storage', () => ({ publicUrl: (_b: string, p: string | null | undefined) => (p ? `https://img/${p}` : null) }));
jest.mock('../src/features/shop/api', () => ({
  ...jest.requireActual('../src/features/shop/api'),
  shopVendor: jest.fn(async () => ({ available: false })),
  categoriesList: async () => [],
}));

/* eslint-disable import/first */
import type { Category, OrderLine, VendorItem, VendorOrder } from '@sabzi/shared';
import { renderUi } from '../src/test/render';
import { MyItemsView, type MyItemsHandlers } from '../src/features/vendor/MyItemsView';
import { CustomItemSheet, type CustomItemDeps } from '../src/features/vendor/CustomItemSheet';
import { buildDraft } from '../src/features/vendor/menuLogic';
import { PastOrders } from '../src/features/vendor-orders/PastOrders';
import { TakingOrdersPill } from '../src/features/vendor/TakingOrders';
import { VendorOrdersView } from '../src/features/vendor-orders/VendorOrdersView';
import { pastDays } from '../src/features/vendor-orders/logic';
import { HomeView } from '../src/features/vendor/HomeView';
import type { MyVendor } from '../src/features/vendor/api';
import { notificationTarget } from '../src/features/buyer/notificationCopy';
import { renderShop, storePage, item, categories as shopCategories, ID, NOW } from '../src/test/shopFixtures';
import { StoreView, type StoreActions } from '../src/features/shop/StoreView';
import { VendorRailCard } from '../src/features/shop/HomeParts';
import { rail } from '../src/test/shopFixtures';
/* eslint-enable import/first */

// Vendor catalogue (docs/superpowers/specs/2026-11-29-vendor-catalogue-admin-360-design.md).
const SPROUTS = 'a0000000-0000-4000-8000-000000000005';
const categories: Category[] = [{ id: SPROUTS, name: 'Sprouts & healthy', slug: 'sprouts-healthy', image_path: null, sort: 5 }];

const vi = (o: Partial<VendorItem> = {}): VendorItem => ({
  item_id: 'i1', name: 'Tomato', kind: 'daily', category_id: 'veg', category_name: 'Vegetables', unit: 'kg', description: null, image_path: null,
  price: null, paused: false, review_status: 'approved', review_reason: null, hidden_reason: null, hidden_at: null, today_price: null, sort: 1, live: false, ...o,
});
const own = (o: Partial<VendorItem> = {}) =>
  vi({ item_id: 'p1', name: "Sunita's sprouts mix", kind: 'own', category_id: SPROUTS, category_name: 'Sprouts & healthy', unit: 'pack', price: 45, live: true, ...o });

const handlers = (): MyItemsHandlers & Record<string, jest.Mock> =>
  ({ onSegment: jest.fn(), onAddDaily: jest.fn(), onSetDefault: jest.fn(), onRemove: jest.fn(), onAddProduct: jest.fn(), onEditProduct: jest.fn(), onSetOnSale: jest.fn(), onRetry: jest.fn() }) as never;

describe('My items: daily items', () => {
  it('grouped by category with default price, today price and hidden reason', async () => {
    const h = handlers();
    const items = [
      vi({ price: 40, today_price: 45 }),
      vi({ item_id: 'i2', name: 'Methi', category_name: 'Leafy greens', unit: 'bunch', hidden_reason: 'Wrong picture' }),
      own(),
    ];
    await renderUi(<MyItemsView items={items} loading={false} error={false} offline={false} segment="daily" {...h} />, { mode: 'vendor' });
    expect(screen.getByText('Vegetables')).toBeTruthy();
    expect(screen.getByText('Leafy greens')).toBeTruthy();
    expect(screen.getByTestId('default-i1').props.children).toEqual(['Default ₹40 / kg', ' · Today ₹45 / kg']);
    expect(screen.getByTestId('hidden-i2')).toBeTruthy();
    expect(screen.queryByText("Sunita's sprouts mix")).toBeNull();
    await fireEvent.press(screen.getByTestId('set-default-i2'));
    expect(h.onSetDefault).toHaveBeenCalledWith(items[1]);
    await fireEvent.press(screen.getByTestId('remove-i1'));
    expect(h.onRemove).toHaveBeenCalledWith(items[0]);
    await fireEvent.press(screen.getByTestId('add-daily'));
    expect(h.onAddDaily).toHaveBeenCalled();
  });

  it('loading, error, empty and offline states', async () => {
    const h = handlers();
    const r = await renderUi(<MyItemsView items={undefined} loading error={false} offline={false} segment="daily" {...h} />);
    expect(screen.queryByTestId('daily-empty')).toBeNull();
    await r.rerender(<MyItemsView items={undefined} loading={false} error offline={false} segment="daily" {...h} />);
    await fireEvent.press(screen.getByText('Retry'));
    expect(h.onRetry).toHaveBeenCalled();
    await r.rerender(<MyItemsView items={[]} loading={false} error={false} offline segment="daily" {...h} />);
    expect(screen.getByTestId('daily-empty')).toBeTruthy();
    expect(screen.getByTestId('banner-offline')).toBeTruthy();
    await r.rerender(<MyItemsView items={[]} loading={false} error={false} offline={false} segment="own" {...h} />);
    await fireEvent.press(screen.getByText('Add a product'));
    expect(h.onAddProduct).toHaveBeenCalled();
  });
});

describe('My items: own products', () => {
  const items = [
    own(),
    own({ item_id: 'p2', name: 'Matki sprouts', paused: true, live: false }),
    own({ item_id: 'p3', name: 'Chana sprouts', review_status: 'pending', live: false }),
    own({ item_id: 'p4', name: 'Sprouts chaat', review_status: 'rejected', review_reason: 'Needs an FSSAI licence', live: false }),
    own({ item_id: 'p5', name: 'Ragi', hidden_reason: 'Wrong picture', live: false }),
  ];

  it('status chips, reasons and the on-sale switch only for approved products', async () => {
    const h = handlers();
    await renderUi(<MyItemsView items={items} loading={false} error={false} offline={false} segment="own" {...h} />, { mode: 'vendor' });
    expect(screen.getByTestId('state-p1').props.accessibilityLabel).toBe('Live');
    expect(screen.getByTestId('state-p2').props.accessibilityLabel).toBe('Paused');
    expect(screen.getByTestId('state-p3').props.accessibilityLabel).toBe('Waiting for approval');
    expect(screen.getByTestId('state-p4').props.accessibilityLabel).toBe('Not approved');
    expect(screen.getByTestId('state-p5').props.accessibilityLabel).toBe('Hidden by Pheri team');
    expect(screen.getByText('Not approved: Needs an FSSAI licence')).toBeTruthy();
    expect(screen.getByTestId('pending-p3')).toBeTruthy();
    expect(screen.getAllByText('₹45 / pack')).toHaveLength(5);
    expect(screen.queryByTestId('on-sale-p3')).toBeNull();
    expect(screen.queryByTestId('on-sale-p4')).toBeNull();
    expect(screen.queryByTestId('on-sale-p5')).toBeNull();
    await fireEvent.press(screen.getByTestId('on-sale-p1'));
    expect(h.onSetOnSale).toHaveBeenCalledWith(items[0], false);
    await fireEvent.press(screen.getByTestId('on-sale-p2'));
    expect(h.onSetOnSale).toHaveBeenCalledWith(items[1], true);
    expect(screen.getByText('Edit and send again')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('remove-p2'));
    expect(h.onRemove).toHaveBeenCalledWith(items[1]);
  });
});

describe('product form: edit mode', () => {
  const deps = (): CustomItemDeps => ({ takePhoto: jest.fn(), upload: jest.fn(), save: jest.fn(async () => ({})), photoUrl: () => 'https://x/p.jpg' });

  it('price-only change saves without the review warning', async () => {
    const d = deps();
    const product = own({ description: 'Fresh', image_path: 'v/p.jpg' });
    await renderUi(<CustomItemSheet visible initial={product} categories={categories} onClose={jest.fn()} onSaved={jest.fn()} deps={d} />, { mode: 'vendor' });
    expect(screen.getByText('Edit product')).toBeTruthy();
    expect(screen.getByTestId('custom-photo-preview')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('price-value'));
    await fireEvent.changeText(screen.getByTestId('price-typing'), '50');
    expect(screen.queryByTestId('custom-review-again')).toBeNull();
    await fireEvent.press(screen.getByTestId('custom-item-save'));
    expect(d.save).toHaveBeenCalledWith({ name: "Sunita's sprouts mix", default_unit: 'pack', category_id: SPROUTS, description: 'Fresh', price: 50, image_path: 'v/p.jpg' });
  });

  it('renaming an approved product warns that it goes back to the team', async () => {
    await renderUi(<CustomItemSheet visible initial={own()} categories={categories} onClose={jest.fn()} onSaved={jest.fn()} deps={deps()} />, { mode: 'vendor' });
    await fireEvent.changeText(screen.getByTestId('custom-item-name'), 'Sprouts mix');
    expect(screen.getByTestId('custom-review-again')).toBeTruthy();
  });
});

describe('menu editor: default price', () => {
  it('fills the price of items not on today\'s menu; today\'s price wins', () => {
    const d = buildDraft(
      [{ id: 'a', name: 'Tomato', defaultUnit: 'kg', defaultPrice: 40 }, { id: 'b', name: 'Onion', defaultUnit: 'kg', defaultPrice: 30 }, { id: 'c', name: 'Methi', defaultUnit: 'bunch' }],
      [{ itemId: 'b', price: 35, unit: 'kg' }],
      null,
    );
    expect([d.a!.price, d.a!.selected, d.b!.price, d.c!.price]).toEqual([40, false, 35, null]);
  });
});

// ---------------------------------------------------------------- Past orders and "Not taking orders today"
let seq = 0;
const line: OrderLine = { item_id: 't', name: 'Tomato', image_path: null, unit: 'kg', qty: 1, unit_price: 40, vendor_price: null, line_total: 40 };
const order = (o: Partial<VendorOrder> = {}): VendorOrder => ({
  id: `o${++seq}`, number: 'K7Q2M9', status: 'delivered', buyer_name: 'Priya Kulkarni', buyer_ref: 'b1', society_id: 'gp', society_name: 'Green Park Residency',
  stop_id: 's', gate_name: 'Gate 1', fulfilment: 'pickup', address: { label: null, tower: null, flat_no: null }, slot_date: '2026-11-27',
  slot_start: '2026-11-27T12:30:00Z', slot_end: '2026-11-27T14:30:00Z', cutoff_at: '2026-11-27T07:30:00Z', buyer_note: null, vendor_note: null, total: 80,
  final_amount: null, created_at: '2026-11-27T05:00:00Z', answered_at: null, delivered_at: null, missed_reason: null, last_actor: 'vendor', lines: [line], ...o,
});

describe('Past orders', () => {
  it('pastDays: newest day first, delivered count and money; open future orders left out', () => {
    const days = pastDays(
      [
        order(),
        order({ total: 120, final_amount: 110 }),
        order({ status: 'rejected' }),
        order({ slot_date: '2026-11-28', slot_start: '2026-11-28T12:30:00Z' }),
        order({ status: 'confirmed', slot_date: '2026-11-29', slot_start: '2026-11-29T12:30:00Z' }),
        order({ status: 'cancelled', slot_date: '2026-11-29', slot_start: '2026-11-29T12:30:00Z' }),
      ],
      '2026-11-29',
    );
    expect(days.map((d) => [d.date, d.orders.length, d.delivered, d.total])).toEqual([
      ['2026-11-29', 1, 0, 0],
      ['2026-11-28', 1, 1, 80],
      ['2026-11-27', 3, 2, 190],
    ]);
  });

  it('renders days with the order number, buyer first name and status; empty state', async () => {
    const r = await renderUi(<PastOrders orders={[order(), order({ status: 'not_delivered' })]} loading={false} now={NOW} today="2026-11-29" />, { mode: 'vendor' });
    expect(screen.getByTestId('past-sum-2026-11-27').props.children).toBe('1 delivered · ₹80');
    expect(screen.getAllByText('#K7Q2M9 · Priya · ₹80')).toHaveLength(2);
    expect(screen.getByText('Not delivered')).toBeTruthy();
    await r.rerender(<PastOrders orders={[]} loading={false} />);
    expect(screen.getByTestId('vo-past-empty')).toBeTruthy();
  });

  it('Orders tab has a Past segment', async () => {
    await renderUi(
      <VendorOrdersView orders={[]} loading={false} segment="new" onSegment={jest.fn()} onAnswer={jest.fn()} onMark={jest.fn()} onShareQr={jest.fn()} />,
      { mode: 'vendor' },
    );
    expect(screen.getByTestId('vo-segments-past')).toBeTruthy();
  });

  it('taking-orders pill shows the state and asks to change it', async () => {
    const onPress = jest.fn();
    const r = await renderUi(<TakingOrdersPill paused onPress={onPress} />, { mode: 'vendor' });
    expect(screen.getByText('Paused today')).toBeTruthy();
    expect(screen.getByTestId('taking-orders-pill').props.accessibilityState.checked).toBe(false);
    await fireEvent.press(screen.getByTestId('taking-orders-pill'));
    expect(onPress).toHaveBeenCalled();
    await r.rerender(<TakingOrdersPill paused={false} onPress={onPress} />);
    expect(screen.getByText('Taking orders')).toBeTruthy();
  });

  it('Home header shows "Paused today" while orders are paused, and the pill asks to change it', async () => {
    const vendor = { status: 'verified', orders_paused_on: '2026-11-29', display_name: 'Sunita' } as MyVendor;
    const onTogglePause = jest.fn();
    await renderUi(
      <HomeView vendor={vendor} menu={null} stops={[]} stats={undefined} orders={[]} loading={false} now={NOW} paused
        actions={{ onSetMenu: jest.fn(), onEditMenu: jest.fn(), onAddPhoto: jest.fn(), onOpenLive: jest.fn(), onSendDeal: jest.fn(), onOrders: jest.fn(), onArrive: jest.fn(), onStopMenu: jest.fn(), onWeek: jest.fn(), onInsights: jest.fn(), onShareQr: jest.fn(), onTogglePause, onToggleHide: jest.fn() }} />,
      { mode: 'vendor' },
    );
    expect(screen.getByText('Paused today')).toBeTruthy();
    expect(screen.getByTestId('taking-orders-pill').props.accessibilityState.checked).toBe(false);
    await fireEvent.press(screen.getByTestId('taking-orders-pill'));
    expect(onTogglePause).toHaveBeenCalled();
  });

  it('item review push opens My products', () => {
    expect(notificationTarget({ id: 'n', type: 'vendor_item_review', payload: {}, sent_at: '', opened_at: null } as never)).toEqual({ pathname: '/(vendor)/menu', params: { segment: 'products', tab: 'own' } });
  });
});

// ---------------------------------------------------------------- buyer side
const storeActions = (): StoreActions => ({ follow: jest.fn(), call: jest.fn(), share: jest.fn(), seeReviews: jest.fn(), report: jest.fn(), goHome: jest.fn() });

describe('buyer store: own products and paused orders', () => {
  it('own products have their own section; a vendor with only own products still has a store', async () => {
    const page = storePage({ items: [item('Tomato'), item('Banana', { kind: 'own', name: 'Sprouts mix', unit: 'pack', price: 45 })] });
    await renderShop(<StoreView page={page} loading={false} error={false} societyName="Green Park Residency" categories={shopCategories} actions={storeActions()} onRetry={jest.fn()} now={NOW} />);
    expect(screen.getByText("Today's menu (1)")).toBeTruthy();
    expect(screen.getByText("Ramesh's own products (1)")).toBeTruthy();
    expect(screen.getByTestId('own-section')).toBeTruthy();
  });

  it('own products only: no menu time line, no "Today\'s menu"', async () => {
    const page = storePage({ items: [item('Banana', { kind: 'own', name: 'Sprouts mix' })] });
    if (page.available && page.shop_menu) page.shop_menu = { ...page.shop_menu, menu_id: null, date: null, published_at: null, updated_at: null };
    await renderShop(<StoreView page={page} loading={false} error={false} societyName="Green Park Residency" categories={shopCategories} actions={storeActions()} onRetry={jest.fn()} now={NOW} />);
    expect(screen.queryByTestId('menu-meta')).toBeNull();
    expect(screen.queryByTestId('daily-section')).toBeNull();
    expect(screen.getByTestId('own-section')).toBeTruthy();
  });

  it('not taking orders today: notice on the store and Home rail; ADD stays on for later visits', async () => {
    const page = { ...storePage(), orders_paused: true } as ReturnType<typeof storePage>;
    await renderShop(<StoreView page={page} loading={false} error={false} societyName="Green Park Residency" categories={shopCategories} actions={storeActions()} onRetry={jest.fn()} now={NOW} />);
    expect(screen.getByText("Ramesh isn't taking orders for today")).toBeTruthy();
    expect(screen.getByText('You can still order for his next visit.')).toBeTruthy();
    expect(screen.getByTestId(`product-${ID.ramesh}-${ID.tomato}-add`).props.accessibilityState.disabled).toBe(false);

    await renderShop(<VendorRailCard v={rail({ orders_paused: true })} categories={shopCategories} onOpen={jest.fn()} now={NOW} />);
    expect(screen.getByTestId(`paused-${ID.ramesh}`).props.children).toBe('No orders for today');
  });
});
