'use client';
import { UNIT_LABELS } from '@sabzi/shared/constants';
import type { VendorMonthReport } from '@sabzi/shared/vendorOrders';
import { Button, Card, Empty, Select } from '../ui';
import { acceptRate, changePct, monthLabel } from '../../lib/vendor/report';

const rs = (n: number) => `₹${Math.round(Number(n)).toLocaleString('en-IN')}`;

function Kpi({ label, value, change, prev }: { label: string; value: string; change: string | null; prev: string }) {
  const tone = change?.startsWith('−') ? 'text-error' : 'text-on-primary-tint';
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-[2px] rounded-[14px] border border-border bg-surface p-md">
      <span className="text-[12.5px] text-text-secondary">{label}</span>
      <span className="font-heading text-[28px] leading-[32px] tabular-nums">{value}</span>
      {change ? <span className={`text-xs font-semibold ${tone}`}>{`${change} vs ${prev}`}</span> : <span className="text-xs text-text-muted">{`Nothing to compare with ${prev}`}</span>}
    </div>
  );
}

/** Monthly report (mockup approved 2026-11-29): KPIs vs last month, sales per day, by society, misses, top items. */
export function ReportView({ report: r, month, months, onMonth, onCsv }: { report: VendorMonthReport; month: string; months: { value: string; label: string }[]; onMonth: (m: string) => void; onCsv: () => void }) {
  const prev = monthLabel(r.prev_month).split(' ')[0]!;
  const c = r.current;
  const p = r.previous;
  const maxDay = Math.max(1, ...r.days.map((d) => Number(d.sales)));
  const maxSoc = Math.max(1, ...r.societies.map((s) => Number(s.sales)));
  const best = r.days.length ? r.days.reduce((a, b) => (Number(b.sales) > Number(a.sales) ? b : a)) : null;
  const days = Number(month.slice(0, 4)) && new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  return (
    <div className="flex flex-col gap-lg">
      <div className="flex flex-wrap items-center gap-sm">
        <Select aria-label="Month" className="min-w-[12rem]" value={month} onChange={(e) => onMonth(e.target.value)}>{months.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</Select>
        <span className="flex-1" />
        <Button variant="secondary" onClick={onCsv}>Download CSV</Button>
      </div>
      <div className="grid grid-cols-4 gap-sm">
        <Kpi label="Sales" value={rs(c.sales)} change={changePct(Number(c.sales), Number(p.sales))} prev={prev} />
        <Kpi label="Orders delivered" value={`${c.delivered}`} change={changePct(c.delivered, p.delivered)} prev={prev} />
        <Kpi label="Accept rate" value={acceptRate(c)} change={null} prev={prev} />
        <Kpi label="Average order" value={rs(c.avg_order)} change={changePct(Number(c.avg_order), Number(p.avg_order))} prev={prev} />
      </div>
      {c.delivered === 0 ? (
        <Card><Empty title={`No orders delivered in ${monthLabel(month)}`} body="Sales show here once you mark orders as delivered." /></Card>
      ) : (
        <>
          <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-lg">
            <Card className="flex flex-col gap-xs">
              <h2 className="font-semibold">Sales per day{best ? <span className="font-normal text-text-secondary">{` · best day ${Number(best.date.slice(8))} ${monthLabel(month).split(' ')[0]!.slice(0, 3)}, ${rs(best.sales)}`}</span> : null}</h2>
              <div className="flex h-[180px] items-end gap-[3px] border-b border-border" role="img" aria-label={`Sales per day in ${monthLabel(month)}`}>
                {Array.from({ length: days }, (_, i) => {
                  const d = r.days.find((x) => Number(x.date.slice(8)) === i + 1);
                  const h = d ? Math.max(2, Math.round((Number(d.sales) / maxDay) * 100)) : 0;
                  return <span key={i} title={d ? `${i + 1}: ${rs(d.sales)} in ${d.orders} orders` : `${i + 1}: no sales`} className="flex-1 rounded-t-[3px] bg-accent" style={{ height: `${h}%`, opacity: d ? 1 : 0 }} />;
                })}
              </div>
              <div className="flex justify-between text-[11.5px] text-text-muted"><span>1</span><span>8</span><span>15</span><span>22</span><span>{days}</span></div>
            </Card>
            <Card className="flex flex-col gap-sm">
              <h2 className="font-semibold">By society</h2>
              {r.societies.map((s) => (
                <div key={s.society_id} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_auto] items-center gap-xs text-sm">
                  <span className="truncate">{s.name}</span>
                  <span className="h-3 rounded-[3px] bg-accent" style={{ width: `${Math.round((Number(s.sales) / maxSoc) * 100)}%` }} />
                  <span className="tabular-nums">{rs(s.sales)}</span>
                </div>
              ))}
              <div className="mt-xs text-sm"><b>Not delivered</b><p className="text-text-secondary">{`${r.not_delivered.buyer_not_there + r.not_delivered.vendor_unavailable + r.not_delivered.other} · Buyer wasn't there ${r.not_delivered.buyer_not_there} · Couldn't get it ${r.not_delivered.vendor_unavailable} · Other ${r.not_delivered.other}`}</p></div>
              <div className="text-sm"><b>Rejected</b><p className="text-text-secondary">{`${r.rejected} ${r.rejected === 1 ? 'order' : 'orders'}`}</p></div>
            </Card>
          </div>
          <div className="overflow-x-auto rounded-[14px] border border-border bg-surface">
            <table aria-label="Top items" className="w-full text-left text-sm">
              <thead className="text-text-secondary"><tr>{['Item', 'Sold', 'Orders', 'Sales', `vs ${prev}`].map((h) => <th key={h} className="eyebrow px-md py-xs">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-divider">
                {r.items.map((i) => {
                  const ch = changePct(Number(i.sales), Number(i.prev_sales));
                  return (
                    <tr key={i.item_id}>
                      <td className="px-md py-xs font-medium">{i.name}</td>
                      <td className="px-md py-xs tabular-nums">{`${Number(i.qty)} ${UNIT_LABELS[i.unit] ?? i.unit}`}</td>
                      <td className="px-md py-xs tabular-nums">{i.orders}</td>
                      <td className="px-md py-xs tabular-nums">{rs(i.sales)}</td>
                      <td className={`px-md py-xs font-semibold ${ch?.startsWith('−') ? 'text-error' : 'text-on-primary-tint'}`}>{ch ?? '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
