import { describe, expect, it } from 'vitest';
import { catalogItemSchema, categorySchema } from '../src/schemas';

const cat = 'a0000000-0000-4000-8000-000000000006';

describe('catalogItemSchema (vendor custom item, admin item form)', () => {
  it('needs a category', () => {
    const r = catalogItemSchema.safeParse({ name: 'Kokum', default_unit: 'pack' });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0]!.message).toBe('Pick a category');
    expect(catalogItemSchema.safeParse({ name: 'Kokum', default_unit: 'pack', category_id: '' }).success).toBe(false);
  });
  it('accepts pack and box units and an optional description', () => {
    expect(catalogItemSchema.parse({ name: ' Kokum ', default_unit: 'box', category_id: cat })).toEqual({ name: 'Kokum', default_unit: 'box', category_id: cat });
    expect(catalogItemSchema.parse({ name: 'Kokum', default_unit: 'pack', category_id: cat, description: '  ' }).description).toBeNull();
    expect(catalogItemSchema.parse({ name: 'Kokum', default_unit: 'pack', category_id: cat, description: 'For solkadhi' }).description).toBe('For solkadhi');
  });
  it('description is at most 200 characters', () => {
    const r = catalogItemSchema.safeParse({ name: 'Kokum', default_unit: 'pack', category_id: cat, description: 'x'.repeat(201) });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0]!.message).toBe('Keep it under 200 characters');
    expect(catalogItemSchema.safeParse({ name: 'Kokum', default_unit: 'pack', category_id: cat, description: 'x'.repeat(200) }).success).toBe(true);
  });
  it('name length and unit are checked', () => {
    expect(catalogItemSchema.safeParse({ name: 'K', default_unit: 'pack', category_id: cat }).success).toBe(false);
    expect(catalogItemSchema.safeParse({ name: 'Kokum', default_unit: 'dozen', category_id: cat }).success).toBe(false);
  });
});

describe('categorySchema (admin)', () => {
  it('valid category', () => {
    expect(categorySchema.parse({ name: 'Dry fruits', slug: 'dry-fruits', sort: 7 })).toEqual({ name: 'Dry fruits', slug: 'dry-fruits', sort: 7 });
  });
  it('slug format and sort are checked', () => {
    expect(categorySchema.safeParse({ name: 'Dry fruits', slug: 'Dry Fruits', sort: 7 }).success).toBe(false);
    expect(categorySchema.safeParse({ name: 'Dry fruits', slug: 'dry-fruits', sort: 1.5 }).success).toBe(false);
    expect(categorySchema.safeParse({ name: 'D', slug: 'dry-fruits', sort: 1 }).success).toBe(false);
  });
});
