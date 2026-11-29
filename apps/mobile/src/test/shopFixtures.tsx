import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { Text } from 'react-native';
import type { ShopHome, ShopItem, ShopSearchItem, ShopVendor, VendorRail } from '@sabzi/shared';
import { CartProvider, useCart } from '../features/cart/CartProvider';
import { ShopScope } from '../features/shop/ShopScope';
import { renderUi } from './render';

/** Buyer shop test data (sample data from the design brief). Ids are valid UUIDs so Zod accepts them. */
export const ID = {
  gp: '11111111-1111-4111-8111-111111111111',
  sai: '11111111-1111-4111-8111-222222222222',
  ramesh: '22222222-2222-4222-8222-222222222222',
  sunita: '33333333-3333-4333-8333-333333333333',
  tomato: '44444444-4444-4444-8444-444444444444',
  methi: '55555555-5555-4555-8555-555555555555',
  banana: '55555555-5555-4555-8555-666666666666',
  stop: '66666666-6666-4666-8666-666666666666',
  veg: '77777777-7777-4777-8777-777777777777',
  leafy: '77777777-7777-4777-8777-888888888888',
  fruits: '77777777-7777-4777-8777-999999999999',
  order: '88888888-8888-4888-8888-888888888888',
};

/** Sunday 29 Nov 2026, 10:00 AM IST */
export const NOW = new Date('2026-11-29T04:30:00Z');

export const item = (name: string, o: Partial<ShopItem> = {}): ShopItem => ({
  item_id: name === 'Tomato' ? ID.tomato : name === 'Methi' ? ID.methi : ID.banana,
  name,
  image_path: null,
  category_id: name === 'Methi' ? ID.leafy : name === 'Banana' ? ID.fruits : ID.veg,
  description: null,
  price: name === 'Methi' ? 15 : 40,
  unit: name === 'Methi' ? 'bunch' : 'kg',
  sold_out: false,
  deal_price: null,
  ...o,
});

export const categories = [
  { id: ID.veg, name: 'Vegetables', slug: 'vegetables', image_path: null, sort: 1 },
  { id: ID.leafy, name: 'Leafy greens', slug: 'leafy-greens', image_path: null, sort: 2 },
  { id: ID.fruits, name: 'Fruits', slug: 'fruits', image_path: null, sort: 3 },
];

const menuOf = (items: ShopItem[], o: { is_today?: boolean; date?: string } = {}) => ({
  menu_id: 'm',
  date: o.date ?? '2026-11-29',
  is_today: o.is_today ?? true,
  published_at: '2026-11-29T01:10:00Z',
  updated_at: '2026-11-29T01:10:00Z',
  stock_photo_path: null,
  items,
});

export const rail = (o: Partial<VendorRail> & { items?: ShopItem[] | null } = {}): VendorRail => {
  const { items, ...rest } = o;
  return {
    vendor_id: ID.ramesh,
    display_name: 'Ramesh Sabzi',
    photo_path: null,
    vehicle: 'thela',
    delivery_available: true,
    avg_rating: 4.6,
    rating_count: 23,
    today: null,
    next_visit: { stop_id: ID.stop, gate_name: 'Gate 1', date: '2026-11-29', slot_start: '2026-11-29T12:30:00Z', slot_end: '2026-11-29T14:30:00Z' },
    menu: items === null ? null : menuOf(items ?? [item('Tomato'), item('Methi')]),
    category_ids: [ID.veg, ID.leafy],
    ...rest,
  };
};

export const sunitaRail = (o: Partial<VendorRail> & { items?: ShopItem[] | null } = {}) =>
  rail({ vendor_id: ID.sunita, display_name: "Sunita's Sprouts", delivery_available: false, avg_rating: 3.9, rating_count: 8, items: [item('Banana', { price: 30, unit: 'pack' })], ...o });

export const home = (o: Partial<ShopHome> = {}): ShopHome => ({ society_id: ID.gp, categories, live: [], deals: [], vendors: [rail(), sunitaRail()], ...o });

export const storePage = (
  o: { items?: ShopItem[] | null; is_today?: boolean; date?: string; serves_society?: boolean; allow_calls?: boolean; rating_count?: number; delivery_available?: boolean } = {},
): ShopVendor => ({
  available: true,
  vendor: {
    id: ID.ramesh,
    display_name: 'Ramesh Sabzi',
    photo_path: null,
    vehicle: 'thela',
    delivery_available: o.delivery_available ?? true,
    allow_calls: o.allow_calls ?? true,
    code: 'RAM123',
    verified_at: '2026-11-01T00:00:00Z',
    avg_rating: 4.6,
    rating_count: o.rating_count ?? 23,
    tag_counts: {},
  },
  today: null,
  stops: [
    { stop_id: ID.stop, society_id: ID.gp, society_name: 'Green Park Residency', gate_id: 'g', gate_name: 'Gate 1', days_of_week: [1, 2, 3, 4, 5, 6, 7], window_start: '18:00', window_end: '20:00', skipped_today: false },
  ],
  reviews: [],
  following: [],
  shop_menu: o.items === null ? null : menuOf(o.items ?? [item('Tomato'), item('Methi')], { is_today: o.is_today, date: o.date }),
  next_visit: { stop_id: ID.stop, gate_name: 'Gate 1', date: '2026-11-29', slot_start: '2026-11-29T12:30:00Z', slot_end: '2026-11-29T14:30:00Z' },
  serves_society: o.serves_society ?? true,
});

export const searchItem = (name: string, o: Partial<ShopSearchItem> = {}): ShopSearchItem => ({
  ...item(name),
  vendor_id: ID.ramesh,
  vendor_name: 'Ramesh Sabzi',
  avg_rating: 4.6,
  rating_count: 23,
  delivery_available: true,
  ...o,
});

/** Shows the cart so tests can read it: "vendorId|itemId:qty,…" */
export function CartProbe() {
  const { cart } = useCart();
  return <Text testID="cart-probe">{cart ? `${cart.vendorId}|${cart.lines.map((l) => `${l.itemId}:${l.qty}`).join(',')}` : 'empty'}</Text>;
}

export const testQueryClient = () => new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });

/** Renders inside the query client, the cart and a ShopScope (like every shop screen). */
export function renderShop(ui: ReactElement, opts: { societyId?: string | null; client?: QueryClient } = {}) {
  const qc = opts.client ?? testQueryClient();
  return renderUi(
    <QueryClientProvider client={qc}>
      <CartProvider>
        <ShopScope societyId={opts.societyId === undefined ? ID.gp : opts.societyId}>
          {ui}
          <CartProbe />
        </ShopScope>
      </CartProvider>
    </QueryClientProvider>,
  );
}
