import { catalogItemSchema, categorySchema, type CatalogItemInput, type CategoryInput } from '@sabzi/shared/schemas';
import type { PriceUnit } from '@sabzi/shared/constants';

/** Admin Categories and Items pages (spec §7): pure helpers for the forms, tested in test/catalog.test.ts. */

export type CategoryRow = { id: string; name: string; slug: string; image_path: string | null; sort: number; active: boolean };

/** "Sprouts & healthy" → "sprouts-healthy" */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30);
}

/** Next sort number: one after the largest. */
export const nextSort = (rows: Pick<CategoryRow, 'sort'>[]) => rows.reduce((m, r) => Math.max(m, r.sort), 0) + 1;

export type CategoryForm = { name: string; slug: string; sort: string };

/** Zod checks plus a unique slug (case-insensitive) among the other categories. */
export function validateCategory(f: CategoryForm, existing: Pick<CategoryRow, 'id' | 'slug'>[], editingId: string | null): { ok: true; data: CategoryInput } | { ok: false; error: string } {
  const sort = f.sort.trim() === '' ? NaN : Number(f.sort);
  const r = categorySchema.safeParse({ name: f.name, slug: f.slug || slugify(f.name), sort });
  if (!r.success) return { ok: false, error: r.error.issues[0]!.message };
  if (existing.some((c) => c.id !== editingId && c.slug.toLowerCase() === r.data.slug)) return { ok: false, error: 'Another category already uses this slug' };
  return { ok: true, data: r.data };
}

/** Active first (by sort), then inactive. */
export function sortCategories<T extends Pick<CategoryRow, 'active' | 'sort' | 'name'>>(rows: T[]): T[] {
  return [...rows].sort((a, b) => Number(b.active) - Number(a.active) || a.sort - b.sort || a.name.localeCompare(b.name));
}

export type ItemForm = { name: string; default_unit: PriceUnit; category_id: string; description: string };

export function validateItem(f: ItemForm): { ok: true; data: CatalogItemInput } | { ok: false; error: string } {
  const r = catalogItemSchema.safeParse({ ...f, category_id: f.category_id || undefined });
  if (!r.success) return { ok: false, error: r.error.issues[0]!.message };
  return { ok: true, data: r.data };
}

/** Safe storage file name: "categories/1700000000-dry_fruits.jpg" */
export const imagePath = (folder: string, fileName: string, now: number = Date.now()) => `${folder}/${now}-${fileName.replace(/[^a-z0-9.]/gi, '_')}`;
