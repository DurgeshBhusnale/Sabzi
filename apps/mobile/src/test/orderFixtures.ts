import type { Address, OrderDetail, OrderLine, OrderStatus, ShopVendor } from '@sabzi/shared';

/** Buyer account test data (design brief sample data: Ramesh Sabzi, Green Park Residency). */
export const NOW = new Date('2026-11-29T04:00:00Z'); // 9:30 AM IST

export const line = (name: string, o: Partial<OrderLine> = {}): OrderLine => ({
  item_id: `i-${name.toLowerCase()}`,
  name,
  image_path: null,
  unit: 'kg',
  qty: 1,
  unit_price: 40,
  vendor_price: null,
  line_total: 40,
  ...o,
});

export const order = (o: Partial<OrderDetail> & { status?: OrderStatus } = {}): OrderDetail => ({
  id: 'o1',
  number: 'K7Q2M9',
  status: 'placed',
  vendor_id: 'v-ramesh',
  vendor_name: 'Ramesh Sabzi',
  vendor_photo_path: null,
  society_id: 'gp',
  society_name: 'Green Park Residency',
  gate_name: 'Gate 1',
  fulfilment: 'pickup',
  slot_date: '2026-11-30',
  slot_start: '2026-11-30T02:30:00Z',
  slot_end: '2026-11-30T03:15:00Z',
  cutoff_at: '2026-11-29T17:00:00Z',
  total: 70,
  final_amount: null,
  vendor_note: null,
  buyer_note: null,
  created_at: '2026-11-29T03:00:00Z',
  delivered_at: null,
  missed_reason: null,
  buyer_disputed_at: null,
  last_actor: 'buyer',
  lines: [line('Tomato'), line('Methi', { unit: 'bunch', qty: 2, unit_price: 15, line_total: 30 })],
  address: { label: 'home', tower: 'B', flat_no: '304' },
  answered_at: null,
  confirmed_at: null,
  closed_at: null,
  buyer_name: 'Priya',
  vendor_delivery_available: true,
  ...o,
});

export const address = (id: string, o: Partial<Address> = {}): Address => ({
  society_id: id,
  society_name: id === 'gp' ? 'Green Park Residency' : id === 'tv' ? 'Tulsi Vihar' : 'Nandanvan Society',
  area: 'karve_nagar',
  address: null,
  label: 'home',
  tower: 'B',
  flat_no: '304',
  is_primary: false,
  served: true,
  ...o,
});

export const shop = (items: { item_id: string; name: string; price: number }[], o: { available?: boolean; serves?: boolean } = {}): ShopVendor =>
  o.available === false
    ? { available: false }
    : {
        available: true,
        vendor: { id: 'v-ramesh', display_name: 'Ramesh Sabzi', photo_path: null, vehicle: 'tempo', delivery_available: true, allow_calls: true, code: 'RAMESH', verified_at: null, avg_rating: 4.4, rating_count: 12, tag_counts: {} },
        today: null,
        stops: [],
        reviews: [],
        following: [],
        shop_menu: {
          menu_id: 'm',
          date: '2026-11-29',
          is_today: true,
          published_at: '2026-11-29T01:00:00Z',
          updated_at: '2026-11-29T01:00:00Z',
          stock_photo_path: null,
          items: items.map((i) => ({ ...i, image_path: null, category_id: 'veg', description: null, unit: i.name === 'Methi' ? 'bunch' : 'kg', sold_out: false, deal_price: null })),
        },
        next_visit: null,
        serves_society: o.serves ?? true,
      };
