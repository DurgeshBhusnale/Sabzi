'use client';
import { useState } from 'react';
import { toIstDate } from '@sabzi/shared/format';
import { formatQty, type AdminOrder } from '@sabzi/shared/orders';
import { slotWindowLabel } from '@sabzi/shared/requests';
import { Badge, Card, Empty, Field, Input, PageTitle, Select, Skeleton, Table } from '../../../components/ui';
import { rpc, sb } from '../../../lib/supabase';
import { useData } from '../../../lib/hooks';
import { ADMIN_ORDER_STATUSES, adminStatusLabel, defaultOrderFilters, orderArgs, rangeError, statusTone, type OrderFilters } from '../../../lib/orders';

type Option = { id: string; name: string };

async function options(): Promise<{ vendors: Option[]; societies: Option[] }> {
  const [v, s] = await Promise.all([
    sb().from('vendors').select('user_id, display_name').order('display_name'),
    sb().from('societies').select('id, name').order('name'),
  ]);
  if (v.error) throw new Error(v.error.message);
  if (s.error) throw new Error(s.error.message);
  return {
    vendors: (v.data ?? []).map((r) => ({ id: r.user_id, name: r.display_name })),
    societies: (s.data ?? []).map((r) => ({ id: r.id, name: r.name })),
  };
}

/** Shop revamp §7: read-only orders for support. Buyer name only, never a phone number (admin_orders has none). */
export default function Orders() {
  const [f, setF] = useState<OrderFilters>(() => defaultOrderFilters(toIstDate()));
  const invalid = rangeError(f);
  const opts = useData(options);
  const d = useData(() => (invalid ? Promise.resolve([] as AdminOrder[]) : rpc<AdminOrder[]>('admin_orders', orderArgs(f))), [f]);
  const set = (p: Partial<OrderFilters>) => setF({ ...f, ...p });
  const rows = d.data ?? [];
  return (
    <>
      <PageTitle title="Orders" />
      <Card className="mb-lg grid grid-cols-5 items-end gap-sm">
        <Field label="From" error={invalid}><Input aria-label="From" type="date" value={f.from} onChange={(e) => set({ from: e.target.value })} /></Field>
        <Field label="To"><Input aria-label="To" type="date" value={f.to} onChange={(e) => set({ to: e.target.value })} /></Field>
        <Field label="Status">
          <Select aria-label="Status" value={f.status} onChange={(e) => set({ status: e.target.value as OrderFilters['status'] })}>
            <option value="">All statuses</option>
            {ADMIN_ORDER_STATUSES.map((s) => <option key={s} value={s}>{adminStatusLabel(s)}</option>)}
          </Select>
        </Field>
        <Field label="Vendor">
          <Select aria-label="Vendor" value={f.vendor} onChange={(e) => set({ vendor: e.target.value })}>
            <option value="">All vendors</option>
            {(opts.data?.vendors ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </Select>
        </Field>
        <Field label="Society">
          <Select aria-label="Society" value={f.society} onChange={(e) => set({ society: e.target.value })}>
            <option value="">All societies</option>
            {(opts.data?.societies ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
      </Card>
      {d.loading && !d.data ? (
        <Skeleton rows={8} />
      ) : d.error ? (
        <Card><Empty title="Couldn't load orders" body={d.error} /></Card>
      ) : (
        <>
          <p className="mb-sm text-sm text-text-secondary">{rows.length >= 500 ? 'Showing the latest 500 orders. Narrow the filters to see more.' : `${rows.length} orders`}</p>
          <Table head={['Order', 'Visit', 'Vendor', 'Society', 'Buyer', 'Items', 'Total', 'How', 'Status']} empty={rows.length === 0 ? <Empty title="No orders for these filters" /> : null}>
            {rows.map((o) => (
              <tr key={o.id}>
                <td className="px-[20px] py-sm font-medium tabular-nums">{`#${o.number}`}</td>
                <td className="px-[20px] py-sm">{`${o.slot_date} · ${slotWindowLabel(o.slot_start, o.slot_end)}`}</td>
                <td className="px-[20px] py-sm">{o.vendor_name}</td>
                <td className="px-[20px] py-sm">{o.society_name}</td>
                <td className="px-[20px] py-sm">{o.buyer_name}</td>
                <td className="px-[20px] py-sm" title={o.lines.map((l) => `${formatQty(Number(l.qty), l.unit)} ${l.name}`).join(', ')}>{o.lines.length}</td>
                <td className="px-[20px] py-sm tabular-nums">{`₹${Number(o.final_amount ?? o.total)}`}</td>
                <td className="px-[20px] py-sm">{o.fulfilment === 'door' ? 'Door' : 'Gate pickup'}</td>
                <td className="px-[20px] py-sm"><Badge tone={statusTone(o.status)}>{adminStatusLabel(o.status)}</Badge></td>
              </tr>
            ))}
          </Table>
        </>
      )}
    </>
  );
}
