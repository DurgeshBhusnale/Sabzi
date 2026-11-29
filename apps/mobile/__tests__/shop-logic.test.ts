import type { ShopItem, VendorRail } from '@sabzi/shared';
import {
  clientIdFor,
  compactWindow,
  filterItems,
  filterVendors,
  menuWeekday,
  nextVisitLine,
  parseRecent,
  pickSlot,
  pushRecent,
  soldOutBlocksSlot,
  toggleFilter,
  type ShopFilter,
} from '../src/features/shop/logic';

// Sunday 29 Nov 2026, 10:00 AM IST
const now = new Date('2026-11-29T04:30:00Z');
const item = (name: string, price: number, o: Partial<ShopItem> = {}): ShopItem => ({
  item_id: name, name, image_path: null, category_id: 'veg', description: null, price, unit: 'kg', sold_out: false, deal_price: null, ...o,
});
const rail = (o: Partial<VendorRail> = {}): VendorRail => ({
  vendor_id: 'r', display_name: 'Ramesh Sabzi', photo_path: null, vehicle: 'thela', delivery_available: true, avg_rating: 4.5, rating_count: 12,
  today: null, next_visit: null, category_ids: [], ...o,
  menu: o.menu === undefined ? { menu_id: 'm', date: '2026-11-29', is_today: true, published_at: '', updated_at: '', stock_photo_path: null, items: [item('Tomato', 40), item('Methi', 15, { unit: 'bunch' })] } : o.menu,
});
const visit = (date: string, start: string, end: string) => ({ stop_id: 's', gate_name: 'Gate 1', date, slot_start: start, slot_end: end });
const today = (status: 'expected' | 'at_gate' | 'leaving_soon' | 'left' | 'not_coming') => ({
  vendor_id: 'r', stop_id: 's', gate_id: 'g', gate_name: 'Gate 1', window_start: '18:00', window_end: '20:00', status, status_at: null, is_following: false,
});
const f = (...x: ShopFilter[]) => new Set<ShopFilter>(x);

describe('next visit line (spec §4.2 item 8)', () => {
  it('at the gate wins', () => {
    expect(nextVisitLine({ today: today('at_gate'), next_visit: null }, now)).toEqual({ text: 'At the gate now', tone: 'live' });
    expect(nextVisitLine({ today: today('leaving_soon'), next_visit: null }, now).text).toBe('At the gate now');
  });
  it('today, tomorrow and later visits with a compact window', () => {
    expect(nextVisitLine({ today: today('expected'), next_visit: visit('2026-11-29', '2026-11-29T12:30:00Z', '2026-11-29T14:30:00Z') }, now).text).toBe('Today 6–8 PM');
    expect(nextVisitLine({ today: null, next_visit: visit('2026-11-30', '2026-11-30T01:30:00Z', '2026-11-30T03:30:00Z') }, now).text).toBe('Tomorrow 7–9 AM');
    expect(nextVisitLine({ today: null, next_visit: visit('2026-12-05', '2026-12-05T02:30:00Z', '2026-12-05T03:15:00Z') }, now).text).toBe('Sat 8–8:45 AM');
  });
  it('skipped today says so; nothing this week is muted', () => {
    expect(nextVisitLine({ today: today('not_coming'), next_visit: visit('2026-11-30', '2026-11-30T01:30:00Z', '2026-11-30T03:30:00Z') }, now)).toEqual({ text: 'Not coming today', tone: 'muted' });
    expect(nextVisitLine({ today: null, next_visit: null }, now)).toEqual({ text: 'No visit this week', tone: 'muted' });
  });
  it('compacts on-the-hour times', () => {
    expect(compactWindow('6:00–8:00 PM')).toBe('6–8 PM');
    expect(compactWindow('11:30 AM–12:15 PM')).toBe('11:30 AM–12:15 PM');
  });
  it('weekday for "Prices from Mon"', () => {
    expect(menuWeekday('2026-11-23')).toBe('Mon');
  });
});

describe('Home filter chips (spec §4.2 item 7)', () => {
  const vendors = [rail(), rail({ vendor_id: 's', display_name: 'Sunita', delivery_available: false, avg_rating: 3.8 }), rail({ vendor_id: 'n', display_name: 'New', rating_count: 0, avg_rating: 0 })];
  it('Home delivery keeps vendors who deliver to the door', () => {
    expect(filterVendors(vendors, f('delivery')).map((v) => v.vendor_id)).toEqual(['r', 'n']);
  });
  it('4★ & above needs ratings', () => {
    expect(filterVendors(vendors, f('rating4')).map((v) => v.vendor_id)).toEqual(['r']);
  });
  it('Under ₹30 narrows each rail and drops vendors with nothing cheap', () => {
    const out = filterVendors([...vendors, rail({ vendor_id: 'x', menu: null })], f('under30'));
    expect(out.map((v) => v.vendor_id)).toEqual(['r', 's', 'n']);
    expect(out[0]!.menu!.items.map((i) => i.name)).toEqual(['Methi']);
  });
  it('chips combine and toggle', () => {
    expect(filterVendors(vendors, f('delivery', 'rating4')).map((v) => v.vendor_id)).toEqual(['r']);
    expect([...toggleFilter(f('delivery'), 'delivery')]).toEqual([]);
    expect([...toggleFilter(f(), 'under30')]).toEqual(['under30']);
  });
  it('the same chips filter grid items', () => {
    const rows = [
      { ...item('Tomato', 40), delivery_available: true, avg_rating: 4.2, rating_count: 5 },
      { ...item('Methi', 15), delivery_available: false, avg_rating: 4.6, rating_count: 3 },
    ];
    expect(filterItems(rows, f('under30')).map((i) => i.name)).toEqual(['Methi']);
    expect(filterItems(rows, f('delivery')).map((i) => i.name)).toEqual(['Tomato']);
    expect(filterItems(rows, f('rating4', 'delivery')).map((i) => i.name)).toEqual(['Tomato']);
  });
});

describe('checkout rules', () => {
  it('sold out today blocks only today visits (spec §5.3)', () => {
    expect(soldOutBlocksSlot('2026-11-29', ['Tomato'], now)).toBe(true);
    expect(soldOutBlocksSlot('2026-11-30', ['Tomato'], now)).toBe(false);
    expect(soldOutBlocksSlot('2026-11-29', [], now)).toBe(false);
  });
  it('first allowed slot is preselected; a chosen slot that is no longer allowed falls back', () => {
    const slots = [{ stop_id: 'a', date: '2026-11-29' }, { stop_id: 'a', date: '2026-11-30' }];
    expect(pickSlot(slots, null, () => true)).toBe(slots[0]);
    expect(pickSlot(slots, 'a|2026-11-30', () => true)).toBe(slots[1]);
    expect(pickSlot(slots, 'a|2026-11-29', (s) => s.date !== '2026-11-29')).toBe(slots[1]);
    expect(pickSlot([], null, () => true)).toBeNull();
  });
  it('one client id per cart submit, reused on retry until the cart changes', () => {
    let n = 0;
    const make = () => `id-${++n}`;
    const a = clientIdFor(null, 'cart-1', make);
    expect(clientIdFor(a, 'cart-1', make)).toBe(a);
    expect(clientIdFor(a, 'cart-2', make).id).toBe('id-2');
  });
});

describe('recent searches', () => {
  it('newest first, no duplicates, max 6, ignores 1-letter terms', () => {
    let l: string[] = [];
    for (const q of ['tomato', 'palak', 'Tomato ', 'a', 'b1', 'c1', 'd1', 'e1', 'f1']) l = pushRecent(l, q);
    expect(l).toEqual(['f1', 'e1', 'd1', 'c1', 'b1', 'Tomato']);
    expect(parseRecent('{bad')).toEqual([]);
    expect(parseRecent(JSON.stringify(['x', 2]))).toEqual(['x']);
  });
});
