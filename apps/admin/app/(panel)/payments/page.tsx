'use client';
import Link from 'next/link';
import { useState } from 'react';
import { formatPaise } from '@sabzi/shared/membership';
import { formatIstRelative } from '@sabzi/shared/format';
import { Badge, Card, Empty, PageTitle, Skeleton, Table, Tabs } from '../../../components/ui';
import { rpc } from '../../../lib/supabase';
import { useData } from '../../../lib/hooks';
import { PAYMENT_STATUS_LABELS, paymentTone, problemsPayments, type PaymentRow } from '../../../lib/membership';

type Tab = 'all' | 'paid' | 'problems' | 'refunded';
const TABS: { value: Tab; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'paid', label: 'Paid' },
  { value: 'problems', label: 'Problems' },
  { value: 'refunded', label: 'Refunded' },
];

/** Membership payments (spec §9). Refunds are made in the Razorpay dashboard; the webhook updates this list. */
export default function PaymentsPage() {
  const [tab, setTab] = useState<Tab>('all');
  const d = useData(
    () => (tab === 'problems'
      ? problemsPayments()
      : rpc<PaymentRow[]>('admin_payments', { p_status: tab === 'all' ? null : tab, p_limit: 200 })),
    [tab],
  );
  return (
    <>
      <PageTitle title="Payments" />
      <p className="mb-md text-sm text-text-secondary">
        Membership payments through Razorpay. To refund, use the Razorpay dashboard: the payment and membership update here on their own.
      </p>
      <div className="mb-md"><Tabs value={tab} onChange={setTab} options={TABS} /></div>
      {d.loading && !d.data ? (
        <Skeleton rows={6} />
      ) : d.error ? (
        <Card><Empty title="Couldn't load payments" body={d.error} /></Card>
      ) : (
        <Table
          head={['When', 'Who', 'Amount', 'Status', 'Razorpay payment', 'Reason']}
          empty={(d.data ?? []).length === 0 ? <Empty title="No payments here yet" /> : null}
        >
          {(d.data ?? []).map((p) => (
            <tr key={p.id}>
              <td className="px-[20px] py-sm">{formatIstRelative(p.paid_at ?? p.created_at)}</td>
              <td className="px-[20px] py-sm">
                {p.user_id ? (
                  <Link className="text-accent" href={p.role === 'vendor' ? `/vendors/${p.user_id}` : `/buyers/${p.user_id}`}>{p.name}</Link>
                ) : (
                  <span className="text-text-secondary">Deleted account</span>
                )}
                <span className="ml-xs text-xs capitalize text-text-muted">{p.role}</span>
              </td>
              <td className="px-[20px] py-sm tabular-nums">
                {formatPaise(p.amount_paise)}
                {p.refunded_paise > 0 ? <span className="ml-xs text-xs text-text-muted">{`${formatPaise(p.refunded_paise)} refunded`}</span> : null}
              </td>
              <td className="px-[20px] py-sm"><Badge tone={paymentTone(p.status)}>{PAYMENT_STATUS_LABELS[p.status]}</Badge></td>
              <td className="px-[20px] py-sm font-mono text-xs">{p.razorpay_payment_id ?? p.razorpay_order_id ?? '—'}</td>
              <td className="px-[20px] py-sm text-text-secondary">{p.failure_reason ?? ''}</td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
