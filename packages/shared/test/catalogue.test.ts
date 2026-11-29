import { describe, expect, it } from 'vitest';
import { editNeedsReview, groupByCategory, historyLine, itemState, productSchema } from '../src/index.ts';

const own = { kind: 'own' as const, hidden_reason: null, review_status: 'approved' as const, paused: false, price: 45, today_price: null };

describe('itemState', () => {
  it('own product: live, paused, pending, rejected, hidden, no price', () => {
    expect(itemState(own)).toBe('live');
    expect(itemState({ ...own, paused: true })).toBe('paused');
    expect(itemState({ ...own, review_status: 'pending' })).toBe('pending');
    expect(itemState({ ...own, review_status: 'rejected' })).toBe('rejected');
    expect(itemState({ ...own, hidden_reason: 'Wrong picture' })).toBe('hidden');
    expect(itemState({ ...own, price: null })).toBe('no_price');
  });
  it('daily item: on or off today\'s menu', () => {
    expect(itemState({ ...own, kind: 'daily', today_price: 40 })).toBe('on_menu');
    expect(itemState({ ...own, kind: 'daily', today_price: null })).toBe('off_menu');
  });
});

describe('editNeedsReview', () => {
  const before = { name: 'Ragi sprouts', description: 'Fresh', image_path: 'v/a.jpg', review_status: 'approved' as const };
  it('price-only edits keep the approval', () => expect(editNeedsReview(before, { name: 'Ragi sprouts ', description: 'Fresh', image_path: 'v/a.jpg' })).toBe(false));
  it('name, description or photo changes go back to the team', () => {
    expect(editNeedsReview(before, { name: 'Ragi mix', description: 'Fresh', image_path: 'v/a.jpg' })).toBe(true);
    expect(editNeedsReview(before, { name: 'Ragi sprouts', description: '', image_path: 'v/a.jpg' })).toBe(true);
    expect(editNeedsReview(before, { name: 'Ragi sprouts', description: 'Fresh', image_path: 'v/b.jpg' })).toBe(true);
  });
  it('a rejected product always goes back', () => expect(editNeedsReview({ ...before, review_status: 'rejected' }, before)).toBe(true));
});

describe('productSchema', () => {
  const base = { name: 'Ragi sprouts', default_unit: 'g250', category_id: '00000000-0000-4000-8000-000000000001' };
  it('needs a whole-rupee price', () => {
    expect(productSchema.safeParse({ ...base, price: 35 }).success).toBe(true);
    expect(productSchema.safeParse({ ...base, price: 0 }).success).toBe(false);
    expect(productSchema.safeParse({ ...base, price: 1000 }).success).toBe(false);
    expect(productSchema.safeParse(base).success).toBe(false);
  });
});

describe('historyLine and groupByCategory', () => {
  it('writes plain lines', () => {
    expect(historyLine({ action: 'item_hidden', detail: { name: 'Tomato', reason: 'Wrong picture' } })).toBe('Hid Tomato from the shop: Wrong picture');
    expect(historyLine({ action: 'vendor_status', detail: { to: 'suspended', reason: 'Late' } })).toBe('Status changed to Suspended (Late)');
    expect(historyLine({ action: 'admin_menu_price', detail: { name: 'Tomato', price_from: 40, price_to: 45 } })).toBe("Changed today's price of Tomato: ₹40 → ₹45");
  });
  it('groups items by category in order', () => {
    const g = groupByCategory([{ category_name: 'Vegetables' }, { category_name: 'Fruits' }, { category_name: 'Vegetables' }, { category_name: null }]);
    expect(g.map((x) => [x.title, x.items.length])).toEqual([['Vegetables', 2], ['Fruits', 1], ['Others', 1]]);
  });
});
