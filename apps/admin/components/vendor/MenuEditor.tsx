'use client';
import { useState } from 'react';
import { UNIT_LABELS } from '@sabzi/shared/constants';
import type { Category } from '@sabzi/shared/orders';
import { Button, Input } from '../ui';
import { Notice } from './ui';
import { validPrice, type MenuLine, type MenuRow } from '../../lib/vendor/menu';
import { friendly } from '../../lib/vendor/strings';

/** Today's menu: tick the daily items you bring today and set each price; sold out once published. */
export function MenuEditor({ rows: initial, lastMenu, categories, published, onPublish, onSoldOut }: {
  rows: MenuRow[]; lastMenu: MenuLine[] | null; categories: Category[]; published: boolean;
  onPublish: (items: { item_id: string; price: number; unit: MenuRow['unit'] }[]) => Promise<void>; onSoldOut: (itemId: string, soldOut: boolean) => Promise<void>;
}) {
  const [rows, setRows] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (id: string, p: Partial<MenuRow>) => {
    setRows((rs) => rs.map((r) => (r.itemId === id ? { ...r, ...p } : r)));
    setError(null);
  };
  const copyLast = () => {
    const last = new Map((lastMenu ?? []).map((l) => [l.itemId, l]));
    setRows((rs) => rs.map((r) => (last.has(r.itemId) ? { ...r, selected: true, price: last.get(r.itemId)!.price, unit: last.get(r.itemId)!.unit } : r)));
  };
  const publish = async () => {
    const chosen = rows.filter((r) => r.selected);
    if (!chosen.length) return setError('Pick at least one item for today.');
    const missing = chosen.find((r) => !validPrice(r.price));
    if (missing) return setError(`Add a price for ${missing.name}`);
    setBusy(true);
    try {
      await onPublish(chosen.map((r) => ({ item_id: r.itemId, price: r.price!, unit: r.unit })));
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  };
  const groups = [...categories.map((c) => ({ id: c.id, name: c.name })), { id: null as string | null, name: 'Other' }]
    .map((g) => ({ ...g, rows: rows.filter((r) => (g.id ? r.categoryId === g.id : !categories.some((c) => c.id === r.categoryId))) }))
    .filter((g) => g.rows.length);
  const count = rows.filter((r) => r.selected).length;
  return (
    <div className="flex flex-col gap-md">
      <div className="flex flex-wrap items-center gap-xs">
        {lastMenu?.length ? <Button variant="secondary" onClick={copyLast}>Copy last menu</Button> : null}
        <span className="flex-1 text-sm text-text-secondary">{`${count} ${count === 1 ? 'item' : 'items'} ticked`}</span>
        <Button className="min-h-12" loading={busy} onClick={publish}>{published ? 'Update menu' : 'Publish menu'}</Button>
      </div>
      {error ? <Notice tone="red">{error}</Notice> : null}
      {groups.map((g) => (
        <section key={g.id ?? 'other'} aria-label={g.name} className="overflow-hidden rounded-[14px] border border-border bg-surface">
          <h2 className="border-b border-divider px-md py-xs font-semibold">{g.name}</h2>
          <div className="divide-y divide-divider">
            {g.rows.map((r) => (
              <div key={r.itemId} className={`grid grid-cols-[28px_minmax(0,1fr)_120px_110px_120px] items-center gap-sm px-md py-xs text-sm ${r.selected ? '' : 'text-text-secondary'}`}>
                <input type="checkbox" className="h-4 w-4" aria-label={`${r.name} on today’s menu`} checked={r.selected} onChange={(e) => set(r.itemId, { selected: e.target.checked })} />
                <span className="font-medium text-text-primary">{r.name}</span>
                <span className="flex items-center gap-[4px]">₹<Input aria-label={`Price of ${r.name}`} inputMode="numeric" className={`min-h-10 w-[72px] ${r.selected && !validPrice(r.price) ? 'border-error' : ''}`} value={r.price ?? ''}
                  onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 3); set(r.itemId, { price: v ? Number(v) : null, selected: v ? true : r.selected }); }} /></span>
                <span className="text-xs">{`per ${UNIT_LABELS[r.unit]}`}{r.wasPrice != null && r.wasPrice !== r.price ? <span className="ml-xs rounded-[6px] bg-deal-amber-tint px-[5px] text-deal-amber-text">{`was ₹${r.wasPrice}`}</span> : null}</span>
                <span>
                  {published && initial.find((x) => x.itemId === r.itemId)?.selected ? (
                    <label className="flex items-center gap-xs text-xs">
                      <input type="checkbox" className="h-4 w-4" aria-label={`${r.name} sold out`} checked={r.soldOut}
                        onChange={(e) => { const v = e.target.checked; set(r.itemId, { soldOut: v }); onSoldOut(r.itemId, v).catch((err) => { set(r.itemId, { soldOut: !v }); setError(friendly(err)); }); }} />
                      Sold out
                    </label>
                  ) : null}
                </span>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
