import type { PriceUnit } from '@sabzi/shared/constants';

/** Today's menu on the web: same rules as the app's menu editor (apps/mobile/src/features/vendor/menuLogic.ts). */
export type UsualDaily = { itemId: string; name: string; unit: PriceUnit; categoryId: string | null; defaultPrice: number | null };
export type MenuLine = { itemId: string; price: number; unit: PriceUnit; soldOut: boolean; name?: string; categoryId?: string | null; dealPrice?: number | null };
export type MenuRow = { itemId: string; name: string; unit: PriceUnit; categoryId: string | null; selected: boolean; price: number | null; wasPrice: number | null; soldOut: boolean };

/** Usual daily items; today's menu (if published) ticks and prices them, else the default price fills in. */
export function buildMenuRows(usual: UsualDaily[], today: MenuLine[] | null, last: MenuLine[] | null): MenuRow[] {
  const t = new Map((today ?? []).map((m) => [m.itemId, m]));
  const y = new Map((last ?? []).map((m) => [m.itemId, m]));
  return usual.map((u) => {
    const cur = t.get(u.itemId);
    return {
      itemId: u.itemId, name: u.name, categoryId: u.categoryId,
      unit: cur?.unit ?? y.get(u.itemId)?.unit ?? u.unit,
      selected: !!cur, price: cur?.price ?? u.defaultPrice ?? null, wasPrice: y.get(u.itemId)?.price ?? null, soldOut: !!cur?.soldOut,
    };
  });
}

export const validPrice = (p: number | null): p is number => p != null && Number.isInteger(p) && p >= 1 && p <= 999;

/** "−10%" / "−20%" presets on the evening deal. */
export const pctOff = (price: number, pct: number) => Math.max(1, Math.floor(price * (1 - pct / 100)));
