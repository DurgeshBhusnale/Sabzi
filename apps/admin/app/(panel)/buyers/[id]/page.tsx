'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { ADDRESS_LABEL_NAMES, addressLine, type AddressLabel, type OrderSummary } from '@sabzi/shared/orders';
import { formatIstRelative } from '@sabzi/shared/format';
import { REPORT_REASON_LABELS, type ReportReason } from '@sabzi/shared/constants';
import { Badge, Card, Empty, PageTitle, Skeleton, Table, Tabs } from '../../../../components/ui';
import { MembershipCard } from '../../../../components/membership';
import { OrdersPanel } from '../../../../components/orders';
import { NotesAndHistory } from '../../../../components/notes';
import { rpc } from '../../../../lib/supabase';
import { useData } from '../../../../lib/hooks';
import { BUYER_TABS, type BuyerTab } from '../../../../lib/people';

type BuyerDetail = {
  buyer: { id: string; name: string; deleted_at: string | null; created_at: string; phone_masked: string | null; phone: string | null };
  addresses: { society_id: string; society_name: string; area: string; label: AddressLabel | null; tower: string | null; flat_no: string | null; is_primary: boolean }[];
  following: { vendor_id: string; vendor_name: string; society_name: string; since: string }[];
  orders: OrderSummary[];
  reports: { id: string; vendor_id: string; vendor_name: string; reason: ReportReason; text: string | null; status: string; resolution_note: string | null; created_at: string }[];
  reviews: { id: string; vendor_id: string; vendor_name: string; stars: number; text: string | null; status: string; hidden_reason: string | null; created_at: string }[];
};

/** One buyer in one place: profile, addresses, following, orders, reports filed, reviews, notes and history. */
export default function BuyerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const d = useData(() => rpc<BuyerDetail | null>('admin_buyer', { p_buyer_id: id }), [id]);
  const [tab, setTab] = useState<BuyerTab>('orders');
  if (d.loading && !d.data) return <Skeleton rows={8} />;
  if (!d.data) return <Card><Empty title={d.error ? "Couldn't load this buyer" : 'Buyer not found'} body={d.error ?? undefined} /></Card>;
  const { buyer: b } = d.data;
  const counts: Partial<Record<BuyerTab, number>> = { orders: d.data.orders.length, reports: d.data.reports.length, reviews: d.data.reviews.length };
  return (
    <>
      <PageTitle title={b.name} />
      <div className="mb-lg grid grid-cols-3 gap-lg">
        <Card className="flex flex-col gap-xs">
          {b.deleted_at ? <Badge>{`Deleted ${formatIstRelative(b.deleted_at)}`}</Badge> : null}
          <p>
            <span className="text-text-secondary">Phone: </span>
            {b.phone ? <a className="tabular-nums text-primary" href={`tel:${b.phone}`}>{b.phone}</a> : <span className="tabular-nums">{b.phone_masked ?? '—'}</span>}
          </p>
          <p><span className="text-text-secondary">Joined: </span>{formatIstRelative(b.created_at)}</p>
          <p className="text-xs text-text-muted">For settling disputes only. Never share a buyer&apos;s number with a vendor.</p>
        </Card>
        <Card className="flex flex-col gap-xs">
          <h2 className="font-heading text-xl italic">Addresses</h2>
          {d.data.addresses.length === 0 ? <p className="text-text-secondary">No society saved yet.</p> : null}
          {d.data.addresses.map((a) => (
            <p key={a.society_id}>
              {`${a.label ? `${ADDRESS_LABEL_NAMES[a.label]}: ` : ''}${addressLine(a)}`}
              {a.is_primary ? <span className="ml-xs"><Badge tone="green">Default</Badge></span> : null}
            </p>
          ))}
        </Card>
        <Card className="flex flex-col gap-xs">
          <h2 className="font-heading text-xl italic">Following</h2>
          {d.data.following.length === 0 ? <p className="text-text-secondary">Not following anyone.</p> : null}
          {d.data.following.map((f) => (
            <p key={`${f.vendor_id}-${f.society_name}`}><Link className="text-accent" href={`/vendors/${f.vendor_id}`}>{f.vendor_name}</Link>{` · ${f.society_name}`}</p>
          ))}
        </Card>
      </div>
      <div className="mb-lg"><MembershipCard userId={id} /></div>
      <div className="mb-lg">
        <Tabs value={tab} onChange={setTab} options={BUYER_TABS.map((t) => ({ value: t.value, label: t.label, count: counts[t.value] }))} />
      </div>
      {tab === 'orders' ? (
        <OrdersPanel orders={d.data.orders} show="buyer" />
      ) : tab === 'reports' ? (
        <Table head={['Vendor', 'Reason', 'What they said', 'When', 'Status']} empty={d.data.reports.length === 0 ? <Empty title="No reports filed" /> : null}>
          {d.data.reports.map((r) => (
            <tr key={r.id}>
              <td className="px-[20px] py-sm"><Link className="text-accent" href={`/vendors/${r.vendor_id}`}>{r.vendor_name}</Link></td>
              <td className="px-[20px] py-sm">{REPORT_REASON_LABELS[r.reason]}</td>
              <td className="px-[20px] py-sm">
                <span className="flex flex-col">
                  <span>{r.text ?? '—'}</span>
                  {r.resolution_note ? <span className="text-xs text-text-secondary">{`Team: ${r.resolution_note}`}</span> : null}
                </span>
              </td>
              <td className="px-[20px] py-sm">{formatIstRelative(r.created_at)}</td>
              <td className="px-[20px] py-sm"><Badge tone={r.status === 'open' ? 'red' : 'neutral'}>{r.status === 'open' ? 'Open' : r.status === 'actioned' ? 'Actioned' : 'Kept'}</Badge></td>
            </tr>
          ))}
        </Table>
      ) : tab === 'reviews' ? (
        <Table head={['Vendor', 'Stars', 'Review', 'When', 'Status']} empty={d.data.reviews.length === 0 ? <Empty title="No reviews written" /> : null}>
          {d.data.reviews.map((r) => (
            <tr key={r.id}>
              <td className="px-[20px] py-sm"><Link className="text-accent" href={`/vendors/${r.vendor_id}`}>{r.vendor_name}</Link></td>
              <td className="px-[20px] py-sm tabular-nums">{`${r.stars}★`}</td>
              <td className="px-[20px] py-sm">
                <span className="flex flex-col">
                  <span>{r.text ?? '—'}</span>
                  {r.hidden_reason ? <span className="text-xs text-error">{`Hidden: ${r.hidden_reason}`}</span> : null}
                </span>
              </td>
              <td className="px-[20px] py-sm">{formatIstRelative(r.created_at)}</td>
              <td className="px-[20px] py-sm">{r.status === 'hidden' ? <Badge>Hidden</Badge> : <Badge tone="green">Public</Badge>}</td>
            </tr>
          ))}
        </Table>
      ) : (
        <NotesAndHistory subjectId={b.id} />
      )}
    </>
  );
}
