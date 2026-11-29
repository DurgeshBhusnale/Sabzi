import { describe, expect, it } from 'vitest';
import { imagePath, nextSort, slugify, sortCategories, validateCategory, validateItem } from '../lib/catalog';

const rows = [
  { id: 'a', name: 'Vegetables', slug: 'vegetables', image_path: null, sort: 1, active: true },
  { id: 'b', name: 'Sprouts & healthy', slug: 'sprouts-healthy', image_path: null, sort: 5, active: false },
  { id: 'c', name: 'Fruits', slug: 'fruits', image_path: null, sort: 3, active: true },
];

describe('Categories page logic', () => {
  it('slug from the name', () => {
    expect(slugify('Sprouts & healthy')).toBe('sprouts-healthy');
    expect(slugify('  Dry Fruits, Nuts! ')).toBe('dry-fruits-nuts');
  });
  it('next sort number and order (active first)', () => {
    expect(nextSort(rows)).toBe(6);
    expect(nextSort([])).toBe(1);
    expect(sortCategories(rows).map((r) => r.slug)).toEqual(['vegetables', 'fruits', 'sprouts-healthy']);
  });
  it('form validation', () => {
    expect(validateCategory({ name: 'Dry fruits', slug: '', sort: '7' }, rows, null)).toEqual({ ok: true, data: { name: 'Dry fruits', slug: 'dry-fruits', sort: 7 } });
    expect(validateCategory({ name: 'D', slug: 'd-x', sort: '7' }, rows, null)).toEqual({ ok: false, error: 'Name is too short' });
    expect(validateCategory({ name: 'Dry fruits', slug: 'Dry Fruits', sort: '7' }, rows, null).ok).toBe(false);
    expect(validateCategory({ name: 'Dry fruits', slug: 'dry-fruits', sort: '' }, rows, null)).toMatchObject({ ok: false });
    expect(validateCategory({ name: 'Dry fruits', slug: 'dry-fruits', sort: '1.5' }, rows, null)).toEqual({ ok: false, error: 'Use a whole number' });
  });
  it('slug must be unique, except for the category being edited', () => {
    expect(validateCategory({ name: 'Fruit', slug: 'fruits', sort: '3' }, rows, null)).toEqual({ ok: false, error: 'Another category already uses this slug' });
    expect(validateCategory({ name: 'Fruit and more', slug: 'fruits', sort: '3' }, rows, 'c').ok).toBe(true);
  });
  it('image path is safe', () => {
    expect(imagePath('categories', 'dry fruits (1).jpg', 1700)).toBe('categories/1700-dry_fruits__1_.jpg');
  });
});

describe('Items page logic: category and description', () => {
  it('category is required', () => {
    expect(validateItem({ name: 'Kokum', default_unit: 'pack', category_id: '', description: '' })).toEqual({ ok: false, error: 'Pick a category' });
  });
  it('description up to 200 characters; empty becomes null', () => {
    const cat = 'a0000000-0000-4000-8000-000000000006';
    expect(validateItem({ name: 'Kokum', default_unit: 'box', category_id: cat, description: '' })).toEqual({ ok: true, data: { name: 'Kokum', default_unit: 'box', category_id: cat, description: null } });
    expect(validateItem({ name: 'Kokum', default_unit: 'pack', category_id: cat, description: 'x'.repeat(201) })).toEqual({ ok: false, error: 'Keep it under 200 characters' });
  });
});
