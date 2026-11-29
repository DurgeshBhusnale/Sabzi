'use client';
import { canMarkDelivery, cutoffPhrase, slotDayLabel, slotWindowLabel } from '@sabzi/shared/visits';
import { formatIstTime } from '@sabzi/shared/format';
import type { VendorOrder } from '@sabzi/shared/orders';
import { whatToCarry, type Visit } from '@sabzi/shared/vendorOrders';
import { Badge, Button } from '../../ui';
import { handover, lineLabel } from '../../../lib/vendor/orders';

export type RowActions = {
  accept: (o: VendorOrder) => void;
  reject: (o: VendorOrder) => void;
  reprice: (o: VendorOrder) => void;
  delivered: (o: VendorOrder) => void;
  notDelivered: (o: VendorOrder) => void;
  finalAmount: (o: VendorOrder) => void;
  reset: (o: VendorOrder) => void;
};

const STATUS: Record<string, { label: string; tone: 'amber' | 'green' | 'neutral' | 'red' | 'blue' }> = {
  placed: { label: 'Waiting for you', tone: 'amber' },
  price_changed: { label: 'New price sent', tone: 'blue' },
  confirmed: { label: 'To deliver', tone: 'green' },
  delivered: { label: 'Delivered', tone: 'neutral' },
  not_delivered: { label: 'Not delivered', tone: 'red' },
};

/** One visit (society + day + time) as a table: select, buyer, items, how, total, status and row actions. */
export function VisitTable({ visit, mode, now, selected, focusedId, onToggle, onToggleAll, actions }: {
  visit: Visit; mode: 'new' | 'confirmed'; now: Date; selected: Set<string>; focusedId: string | null;
  onToggle: (id: string) => void; onToggleAll: (ids: string[], on: boolean) => void; actions: RowActions;
}) {
  const ids = visit.orders.map((o) => o.id);
  const all = ids.length > 0 && ids.every((id) => selected.has(id));
  const total = visit.orders.reduce((n, o) => n + Number(o.final_amount ?? o.total), 0);
  const firstCutoff = visit.orders.find((o) => o.status === 'placed')?.cutoff_at;
  const carry = mode === 'confirmed' ? whatToCarry(visit.orders) : [];
  return (
    <section className="overflow-hidden rounded-[14px] border border-border bg-surface" aria-label={`Visit ${slotDayLabel(visit.slot_start, now)}`}>
      <header className="flex flex-wrap items-center justify-between gap-sm border-b border-divider px-md py-sm">
        <label className="flex items-center gap-sm">
          <input type="checkbox" className="h-4 w-4" aria-label="Select all orders in this visit" checked={all} onChange={(e) => onToggleAll(ids, e.target.checked)} />
          <span>
            <span className="font-semibold">{`${slotDayLabel(visit.slot_start, now)}, ${slotWindowLabel(visit.slot_start, visit.slot_end)}`}</span>
            <span className="text-sm text-text-secondary">{` · ${[visit.gate_name, visit.societies.join(', ')].filter(Boolean).join(' · ')}`}</span>
          </span>
        </label>
        <span className="text-sm text-text-secondary">
          {[firstCutoff ? `Reply before ${cutoffPhrase(firstCutoff, now)}` : null, `₹${total} in ${visit.orders.length} ${visit.orders.length === 1 ? 'order' : 'orders'}`].filter(Boolean).join(' · ')}
        </span>
      </header>
      {carry.length ? (
        <div className="flex flex-wrap items-center gap-xs border-b border-divider px-md py-sm text-sm">
          <span className="font-semibold">What to carry:</span>
          {carry.map((c) => <span key={c.key} className="rounded-[8px] bg-art-panel px-xs py-[2px]">{`${c.name} ${c.label}`}</span>)}
        </div>
      ) : null}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-text-secondary">
            <tr><th className="w-10 px-md py-xs" /><th className="eyebrow px-sm py-xs">Order</th><th className="eyebrow px-sm py-xs">Buyer</th><th className="eyebrow px-sm py-xs">Items</th><th className="eyebrow px-sm py-xs">How</th><th className="eyebrow px-sm py-xs">Total</th><th className="eyebrow px-sm py-xs">Status</th><th className="px-sm py-xs" /></tr>
          </thead>
          <tbody className="divide-y divide-divider">
            {visit.orders.map((o) => {
              const st = STATUS[o.status] ?? { label: o.status, tone: 'neutral' as const };
              const canMark = canMarkDelivery(o.slot_start, now);
              return (
                <tr key={o.id} aria-selected={focusedId === o.id} className={focusedId === o.id ? 'bg-primary-tint/60 outline outline-2 -outline-offset-2 outline-accent' : ''} data-testid={`row-${o.id}`}>
                  <td className="px-md py-sm align-top"><input type="checkbox" className="h-4 w-4" aria-label={`Select order ${o.number}`} checked={selected.has(o.id)} onChange={() => onToggle(o.id)} /></td>
                  <td className="px-sm py-sm align-top"><span className="font-semibold tabular-nums">{`#${o.number}`}</span><div className="text-xs text-text-muted">{formatIstTime(o.created_at)}</div></td>
                  <td className="px-sm py-sm align-top"><span className="font-medium">{o.buyer_name}</span>{o.buyer_note ? <div className="text-xs text-text-secondary">{`“${o.buyer_note}”`}</div> : null}</td>
                  <td className="px-sm py-sm align-top">{o.lines.map((l) => <div key={l.item_id}>{lineLabel(l)}</div>)}</td>
                  <td className="px-sm py-sm align-top">{handover(o)}</td>
                  <td className="px-sm py-sm align-top font-semibold tabular-nums">{`₹${Number(o.final_amount ?? o.total)}`}</td>
                  <td className="px-sm py-sm align-top"><Badge tone={st.tone}>{st.label}</Badge>{o.vendor_note ? <div className="mt-[2px] text-xs text-text-muted">{`Your note: ${o.vendor_note}`}</div> : null}</td>
                  <td className="px-sm py-sm align-top">
                    <span className="flex flex-wrap justify-end gap-xs">
                      {mode === 'new' && o.status === 'placed' ? (
                        <>
                          <Button aria-label={`Accept order ${o.number}`} onClick={() => actions.accept(o)}>Accept</Button>
                          <Button variant="secondary" aria-label={`Reject order ${o.number}`} onClick={() => actions.reject(o)}>Reject</Button>
                          <Button variant="tertiary" onClick={() => actions.reprice(o)}>Change price</Button>
                        </>
                      ) : null}
                      {mode === 'confirmed' && o.status === 'confirmed' ? (
                        <>
                          <Button disabled={!canMark} title={canMark ? undefined : 'You can mark from 1 hour before the visit'} onClick={() => actions.delivered(o)}>Delivered</Button>
                          <Button variant="secondary" disabled={!canMark} onClick={() => actions.notDelivered(o)}>Not delivered</Button>
                          {o.lines.some((l) => l.unit === 'kg') ? <Button variant="tertiary" disabled={!canMark} onClick={() => actions.finalAmount(o)}>Weighed amount</Button> : null}
                        </>
                      ) : null}
                      {mode === 'confirmed' && (o.status === 'delivered' || o.status === 'not_delivered') && canMark ? <Button variant="tertiary" onClick={() => actions.reset(o)}>Change</Button> : null}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
