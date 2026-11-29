'use client';
import { slotDayLabel, slotWindowLabel } from '@sabzi/shared/visits';
import { whatToCarry, type Visit } from '@sabzi/shared/vendorOrders';
import { handover, lineLabel } from '../../../lib/vendor/orders';

/** Print-only: packing list per visit, then one slip per order (buyer name, flat or gate, items, total, note). */
export function PrintSheets({ visits, now }: { visits: Visit[]; now: Date }) {
  return (
    <div className="hidden print:block" aria-hidden>
      <div data-testid="print-packing">
        {visits.map((v) => (
          <div key={v.key} className="mb-lg break-inside-avoid">
            <h2 className="font-heading text-xl">{`Packing list · ${slotDayLabel(v.slot_start, now)}, ${slotWindowLabel(v.slot_start, v.slot_end)} · ${[v.gate_name, v.societies.join(', ')].filter(Boolean).join(' · ')}`}</h2>
            {whatToCarry(v.orders).map((c) => <p key={c.key} className="border-b border-divider py-[3px]">{`☐ ${c.name} — ${c.label} (${c.orders} ${c.orders === 1 ? 'order' : 'orders'})`}</p>)}
          </div>
        ))}
      </div>
      <div data-testid="print-slips" className="grid grid-cols-2 gap-md" style={{ breakBefore: 'page' }}>
        {visits.flatMap((v) => v.orders.filter((o) => ['confirmed', 'placed', 'price_changed'].includes(o.status))).map((o) => (
          <div key={o.id} className="break-inside-avoid rounded-input border border-border p-sm">
            <p className="font-semibold">{`#${o.number} · ${o.buyer_name}`}</p>
            <p>{handover(o)}</p>
            {o.lines.map((l) => <p key={l.item_id}>{`☐ ${lineLabel(l)}`}</p>)}
            <p className="font-semibold">{`Total ₹${Number(o.final_amount ?? o.total)} · pay in cash or UPI`}</p>
            {o.buyer_note ? <p className="text-sm">{`Note: ${o.buyer_note}`}</p> : null}
          </div>
        ))}
      </div>
    </div>
  );
}
