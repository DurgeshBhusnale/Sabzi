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

// ---------------------------------------------------------------- vendor catalogue (2026-11-29)
/** Whole rupees ₹1–₹999. Empty is allowed only where a price is optional (a daily item's default price). */
export function parseAdminPrice(raw: string, optional: boolean): { ok: true; price: number | null } | { ok: false; error: string } {
  const v = raw.trim().replace(/^₹/, '');
  if (v === '') return optional ? { ok: true, price: null } : { ok: false, error: 'Enter a price' };
  if (!/^\d{1,3}$/.test(v) || Number(v) < 1) return { ok: false, error: 'Enter a whole price between ₹1 and ₹999' };
  return { ok: true, price: Number(v) };
}

const ITEM_ERRORS: Record<string, string> = {
  reason_required: 'Please write a reason.',
  reason_too_long: 'Keep the reason under 200 characters.',
  invalid_price: 'Enter a whole price between ₹1 and ₹999.',
  invalid_item: "That item can't be added for this vendor.",
  item_not_found: 'This item changed. Reload the page.',
  not_on_menu: "It's not on today's menu any more.",
  item_name_taken: 'This vendor already has a product with that name.',
};
export const adminItemError = (code: string) => ITEM_ERRORS[code] ?? code;
