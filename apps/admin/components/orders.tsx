'use client';
import { formatQty, type OrderSummary } from '@sabzi/shared/orders';
import { slotWindowLabel } from '@sabzi/shared/visits';
import { Badge, Card, Empty, Table } from './ui';
import { adminStatusLabel, orderStats, rate, statusTone } from '../lib/orders';

/** Orders of one vendor or one buyer, with the numbers support needs first. */
export function OrdersPanel({ orders, show }: { orders: (OrderSummary & { buyer_name?: string })[]; show: 'buyer' | 'vendor' }) {
  const st = orderStats(orders);
  const tiles: [string, string][] = [
    ['Orders', String(st.total)],
    ['Accept rate', rate(st.accepted, st.answered)],
    ['Delivered', `${st.delivered} · ₹${st.deliveredValue}`],
    ['Rejected', String(st.rejected)],
    ['Not delivered', String(st.notDelivered)],
    ['Cancelled / expired', `${st.cancelled} / ${st.expired}`],
  ];
  return (
    <div className="flex flex-col gap-md">
      <div className="grid grid-cols-6 gap-sm" data-testid="order-stats">
        {tiles.map(([label, value]) => (
          <Card key={label} className="flex flex-col gap-[2px] p-md">
            <span className="eyebrow text-text-secondary">{label}</span>
            <span className="font-heading text-xl tabular-nums">{value}</span>
          </Card>
        ))}
      </div>
      <Table head={['Order', 'Visit', show === 'vendor' ? 'Buyer' : 'Vendor', 'Society', 'Items', 'Total', 'How', 'Status']} empty={orders.length === 0 ? <Empty title="No orders yet" /> : null}>
        {orders.map((o) => (
          <tr key={o.id}>
            <td className="px-[20px] py-sm font-medium tabular-nums">{`#${o.number}`}</td>
            <td className="px-[20px] py-sm">{`${o.slot_date} · ${slotWindowLabel(o.slot_start, o.slot_end)}`}</td>
            <td className="px-[20px] py-sm">{show === 'vendor' ? (o.buyer_name ?? '—') : o.vendor_name}</td>
            <td className="px-[20px] py-sm">{o.society_name}</td>
            <td className="px-[20px] py-sm" title={o.lines.map((l) => `${formatQty(Number(l.qty), l.unit)} ${l.name}`).join(', ')}>
              {o.lines.map((l) => `${formatQty(Number(l.qty), l.unit)} ${l.name}`).join(', ')}
            </td>
            <td className="px-[20px] py-sm tabular-nums">{`₹${Number(o.final_amount ?? o.total)}`}</td>
            <td className="px-[20px] py-sm">{o.fulfilment === 'door' ? 'Door' : 'Gate pickup'}</td>
            <td className="px-[20px] py-sm">
              <Badge tone={statusTone(o.status)}>{adminStatusLabel(o.status)}</Badge>
              {o.buyer_disputed_at ? <span className="ml-xs"><Badge tone="red">Buyer says not received</Badge></span> : null}
            </td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
