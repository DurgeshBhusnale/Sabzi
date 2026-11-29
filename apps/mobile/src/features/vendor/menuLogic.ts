import { LIMITS, type Category, type PriceUnit } from '@sabzi/shared';

export type DraftItem = { itemId: string; name: string; selected: boolean; price: number | null; unit: PriceUnit; wasPrice: number | null; soldOut?: boolean; categoryId?: string | null };
export type Draft = Record<string, DraftItem>;

export type UsualItem = { id: string; name: string; defaultUnit: PriceUnit; categoryId?: string | null; /** Fills the price when the item is not on today's menu yet. */ defaultPrice?: number | null };
export type MenuLine = { itemId: string; price: number; unit: PriceUnit; soldOut?: boolean; categoryId?: string | null };

/**
 * V-05: usual items as tiles; today's published menu (if any) pre-selects; the last menu gives "was" prices;
 * a default price (My items) fills the price of items not on today's menu.
 * Items from the last menu that are no longer in the usual list still get a tile, so "Last menu" copies them all.
 */
export function buildDraft(usual: UsualItem[], today: MenuLine[] | null, last: (MenuLine & { name?: string })[] | null): Draft {
  const t = new Map((today ?? []).map((m) => [m.itemId, m]));
  const y = new Map((last ?? []).map((m) => [m.itemId, m]));
  const known = new Set(usual.map((u) => u.id));
  const extra: UsualItem[] = (last ?? []).filter((m) => !known.has(m.itemId) && m.name).map((m) => ({ id: m.itemId, name: m.name!, defaultUnit: m.unit, categoryId: m.categoryId }));
  const draft: Draft = {};
  for (const u of [...usual, ...extra]) {
    const cur = t.get(u.id);
    const prev = y.get(u.id);
    draft[u.id] = {
      itemId: u.id,
      name: u.name,
      selected: !!cur,
      price: cur?.price ?? u.defaultPrice ?? null,
      unit: cur?.unit ?? prev?.unit ?? u.defaultUnit,
      wasPrice: prev?.price ?? null,
      soldOut: cur?.soldOut,
      categoryId: u.categoryId ?? cur?.categoryId ?? prev?.categoryId ?? null,
    };
  }
  return draft;
}

/** "Last menu": select the last menu's items with its prices and units. Nothing is published. */
export function copyLastMenu(draft: Draft, last: MenuLine[]): { draft: Draft; copied: number } {
  const next: Draft = { ...draft };
  let copied = 0;
  for (const y of last) {
    const d = next[y.itemId];
    if (!d) continue;
    next[y.itemId] = { ...d, selected: true, price: y.price, unit: y.unit };
    copied++;
  }
  return { draft: next, copied };
}

export function toggleItem(draft: Draft, id: string): Draft {
  const d = draft[id];
  if (!d) return draft;
  return { ...draft, [id]: { ...d, selected: !d.selected } };
}

export function setPrice(draft: Draft, id: string, price: number, unit: PriceUnit): Draft {
  const d = draft[id];
  if (!d) return draft;
  return { ...draft, [id]: { ...d, selected: true, price, unit } };
}

const validPrice = (p: number | null): p is number => p != null && p >= LIMITS.priceMin && p <= LIMITS.priceMax;

/** Selected items without a valid price block publishing (red outline + hint). */
export function missingPrices(draft: Draft): DraftItem[] {
  return Object.values(draft).filter((d) => d.selected && !validPrice(d.price));
}

export function selectedItems(draft: Draft): DraftItem[] {
  return Object.values(draft).filter((d) => d.selected);
}

export function canPublish(draft: Draft): boolean {
  return selectedItems(draft).length > 0 && missingPrices(draft).length === 0;
}

export function toPublishItems(draft: Draft): { item_id: string; price: number; unit: PriceUnit }[] {
  return selectedItems(draft).map((d) => ({ item_id: d.itemId, price: d.price as number, unit: d.unit }));
}

/** True when every item of the last menu is already selected at its price and unit (the button has nothing to do). */
export function matchesLastMenu(draft: Draft, last: MenuLine[]): boolean {
  return last.every((y) => {
    const d = draft[y.itemId];
    return !d || (d.selected && d.price === y.price && d.unit === y.unit);
  });
}

export type DraftGroup = { id: string; name: string; items: DraftItem[] };

/**
 * Shop revamp §7: menu editor tiles grouped under category headers, in the admin's category order.
 * Items whose category is unknown (inactive, or not loaded) go under "Other" at the end. Empty groups are left out.
 */
export function groupDraft(items: DraftItem[], categories: Pick<Category, 'id' | 'name' | 'sort'>[], otherLabel: string): DraftGroup[] {
  const sorted = [...categories].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
  const known = new Set(sorted.map((c) => c.id));
  const groups: DraftGroup[] = sorted.map((c) => ({ id: c.id, name: c.name, items: items.filter((i) => i.categoryId === c.id) }));
  groups.push({ id: 'other', name: otherLabel, items: items.filter((i) => !i.categoryId || !known.has(i.categoryId)) });
  return groups.filter((g) => g.items.length > 0);
}
