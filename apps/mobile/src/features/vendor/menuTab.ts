import type { PriceUnit } from '@sabzi/shared';
import type { Draft, DraftItem } from './menuLogic';

/** One pending change to today's published menu (vendor revamp spec §6.5). */
export type MenuEdit = { selected: boolean; price: number | null; unit: PriceUnit };
export type MenuEdits = Record<string, MenuEdit>;

/** The draft the vendor sees: the published menu with the pending edits on top. */
export function applyEdits(base: Draft, edits: MenuEdits): Draft {
  const next: Draft = { ...base };
  for (const [id, e] of Object.entries(edits)) {
    const d = next[id];
    if (d) next[id] = { ...d, ...e };
  }
  return next;
}

const differs = (a: DraftItem, b: DraftItem) => a.selected !== b.selected || (b.selected && (a.price !== b.price || a.unit !== b.unit));

/** Edits that still change something. Edits that were undone, or that the menu now already has, drop out. */
export function liveEdits(base: Draft, edits: MenuEdits): MenuEdits {
  const out: MenuEdits = {};
  for (const [id, e] of Object.entries(edits)) {
    const d = base[id];
    if (d && differs(d, { ...d, ...e })) out[id] = e;
  }
  return out;
}

/** "Update menu (3 changes)": one change per item added, removed or repriced. */
export const changeCount = (base: Draft, edits: MenuEdits) => Object.keys(liveEdits(base, edits)).length;

/** Items on today's list: published ones (unless removed) and the ones being added, in the published order first. */
export function menuRows(draft: Draft, order: string[]): DraftItem[] {
  const pos = new Map(order.map((id, i) => [id, i]));
  return Object.values(draft)
    .filter((d) => d.selected)
    .sort((a, b) => (pos.get(a.itemId) ?? 1e6) - (pos.get(b.itemId) ?? 1e6) || a.name.localeCompare(b.name));
}

/** Search (name, any case) and category chip ('all' or a category id; unknown categories fall under 'other'). */
export function filterRows(rows: DraftItem[], query: string, category: string, known: Set<string>): DraftItem[] {
  const q = query.trim().toLowerCase();
  return rows.filter((r) => {
    if (q && !r.name.toLowerCase().includes(q)) return false;
    if (category === 'all') return true;
    if (category === 'other') return !r.categoryId || !known.has(r.categoryId);
    return r.categoryId === category;
  });
}

/** Usual items not on today's list yet, for "Add items to today's menu". */
export const addable = (draft: Draft) => Object.values(draft).filter((d) => !d.selected).sort((a, b) => a.name.localeCompare(b.name));
