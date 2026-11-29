'use client';
import { useState } from 'react';
import { formatTimeWindow } from '@sabzi/shared/format';
import { DAY_SHORT } from '@sabzi/shared/stops';
import type { VendorOrder } from '@sabzi/shared/orders';
import { openOrdersForStop } from '@sabzi/shared/vendorOrders';
import { Badge, Button, Confirm, Empty } from '../ui';
import { Notice } from './ui';
import { friendly } from '../../lib/vendor/strings';

export type WeekStop = { stop_id: string; gate_name: string; society_name: string; days_of_week: number[]; window_start: string; window_end: string };

/** V-12 on the web: this week's stops (planned by the team) and skipping today's visit. */
export function StopsView({ week, today, orders, todayDate, deps }: { week: WeekStop[]; today: { stop_id: string; skipped: boolean }[]; orders: VendorOrder[]; todayDate: string; deps: { skip: (id: string) => Promise<void>; unskip: (id: string) => Promise<void> } }) {
  const [skipping, setSkipping] = useState<WeekStop | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<void>) => fn().catch((e) => setError(friendly(e)));
  if (!week.length) return <Empty title="No stops yet" body="Our team plans your stops with you. Call us to add a society." />;
  const n = skipping ? openOrdersForStop(orders, skipping.stop_id, todayDate) : 0;
  return (
    <div className="flex flex-col gap-md">
      {error ? <Notice tone="red">{error}</Notice> : null}
      <div className="overflow-x-auto rounded-[14px] border border-border bg-surface">
        <table className="w-full text-left text-sm">
          <thead className="text-text-secondary"><tr><th className="eyebrow px-md py-xs">Stop</th>{DAY_SHORT.map((d) => <th key={d} className="eyebrow px-xs py-xs text-center">{d}</th>)}<th className="px-md py-xs" /></tr></thead>
          <tbody className="divide-y divide-divider">
            {week.map((s) => {
              const t = today.find((x) => x.stop_id === s.stop_id);
              const time = formatTimeWindow(s.window_start, s.window_end);
              return (
                <tr key={s.stop_id}>
                  <td className="px-md py-sm"><span className="font-medium">{s.society_name}</span><div className="text-xs text-text-secondary">{s.gate_name}</div></td>
                  {DAY_SHORT.map((d, i) => <td key={d} className="px-xs py-sm text-center text-xs">{s.days_of_week.includes(i + 1) ? <span className="rounded-[6px] bg-primary-tint px-[6px] py-[2px] text-on-primary-tint">{time}</span> : <span className="text-text-muted">–</span>}</td>)}
                  <td className="px-md py-sm text-right">
                    {t ? (t.skipped ? <span className="flex items-center justify-end gap-xs"><Badge tone="red">Skipped today</Badge><Button variant="tertiary" onClick={() => run(() => deps.unskip(s.stop_id))}>Undo skip</Button></span>
                      : <Button variant="secondary" onClick={() => setSkipping(s)}>Skip today</Button>) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-text-muted">To change a stop or its time, call the Pheri team. Skipping tells your followers at that stop you are not coming today.</p>
      <Confirm open={!!skipping} title={skipping ? `Skip ${skipping.society_name} today?` : ''} body={n ? `${n} ${n === 1 ? 'order' : 'orders'} for this visit will be rejected.` : 'Your followers there are told you are not coming today.'}
        confirmLabel="Skip visit" destructive onCancel={() => setSkipping(null)} onConfirm={() => { const s = skipping!; setSkipping(null); run(() => deps.skip(s.stop_id)); }} />
    </div>
  );
}
