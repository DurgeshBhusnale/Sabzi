'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  formatPaise, istDateLabel, planLabel, type CheckoutResult, type ConfirmPayment, type MembershipStatus,
} from '@sabzi/shared/membership';
import { Button, Card, Empty, Skeleton, Table } from '../ui';
import { Notice, PageHead } from './ui';
import type { CheckoutOptions } from '../../lib/razorpay';
import type { CreatedOrder, MyPayment } from '../../lib/membershipClient';

export type MembershipDeps = {
  status: () => Promise<MembershipStatus>;
  payments: () => Promise<MyPayment[]>;
  createOrder: () => Promise<CreatedOrder>;
  open: (o: CheckoutOptions) => Promise<CheckoutResult>;
  confirm: (ids: ConfirmPayment) => Promise<'activated' | 'already'>;
};

const PAY_ERRORS: Record<string, string> = {
  payments_disabled: 'Online payment is off right now. Contact us to become a member.',
  payments_not_configured: 'Online payment is off right now. Contact us to become a member.',
  vendor_not_verified: 'You can become a member once we verify you.',
  membership_cap: 'You already have 3 months ahead. Renew closer to the end date.',
  rate_limited: 'Too many tries. Please wait a few minutes.',
  plan_unavailable: 'Membership is not on sale right now.',
};

/** Vendor portal → Membership (spec §8): status, plan, pay with Razorpay, history and receipts. */
export function MembershipView({ deps }: { deps: MembershipDeps }) {
  const [s, setS] = useState<MembershipStatus | null>(null);
  const [history, setHistory] = useState<MyPayment[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [paying, setPaying] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'green' | 'red' | 'amber'; text: string } | null>(null);

  const load = async () => {
    try {
      const [st, ps] = await Promise.all([deps.status(), deps.payments()]);
      setS(st);
      setHistory(ps);
      setLoadError(false);
      return st;
    } catch {
      setLoadError(true);
      return null;
    }
  };
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first load
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pay = async () => {
    setPaying(true);
    setNotice(null);
    try {
      const order = await deps.createOrder();
      const r = await deps.open({ key: order.key_id, orderId: order.order_id, name: 'Pheri', description: s?.plan?.name ?? 'Membership' });
      if (r.status === 'cancelled') return;
      if (r.status === 'failed') return setNotice({ tone: 'red', text: `Payment didn't go through: ${r.reason}. No money was taken for this try.` });
      await deps.confirm(r.ids).catch(() => null); // the webhook also activates; the status reload decides
      const st = await load();
      if (st?.active && st.source === 'paid' && st.ends_at) setNotice({ tone: 'green', text: `You're a member until ${istDateLabel(st.ends_at)}` });
      else setNotice({ tone: 'amber', text: "We're confirming your payment. This can take a minute; refresh to check." });
    } catch (e) {
      const code = e instanceof Error ? e.message : '';
      setNotice({ tone: 'red', text: PAY_ERRORS[code] ?? 'Something went wrong on our side. Please try again.' });
    } finally {
      setPaying(false);
    }
  };

  if (!s && !loadError) return <Skeleton rows={6} />;
  if (!s) return <Card><Empty title="Couldn't load your membership" body="Check your internet and try again." action={<Button onClick={() => void load()}>Try again</Button>} /></Card>;

  const plan = s.plan;
  const statusLine = s.active
    ? s.source === 'paid' ? `Member until ${istDateLabel(s.ends_at!)}`
      : s.source === 'grace' ? `Your membership ended. Renew by ${istDateLabel(s.grace_until!)} to keep publishing.`
      : s.source === 'trial' ? `Free trial until ${istDateLabel(s.ends_at!)}`
      : `Free for everyone until ${istDateLabel(s.ends_at!)}`
    : s.required ? 'Not a member. You need a membership to publish your menu.' : 'Not a member.';

  let action: React.ReactNode;
  if (!s.payments_enabled) action = <p>Contact us to become a member. <Link className="font-semibold text-accent" href="/contact">Contact us</Link></p>;
  else if (!s.vendor_verified) action = <p>You can become a member once we verify you.</p>;
  else if (!plan) action = <p>Membership is not on sale right now.</p>;
  else action = <div><Button onClick={pay} loading={paying}>{`Pay ${formatPaise(plan.price_paise)}`}</Button></div>;

  return (
    <div className="flex flex-col gap-lg">
      <PageHead title="Membership" sub={statusLine} />
      {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
      <Card className="flex flex-col gap-md">
        {plan ? (
          <>
            <h2 className="font-heading text-xl italic">{plan.name}</h2>
            <p className="font-heading text-[32px] leading-[36px] tabular-nums">{planLabel(plan)}</p>
            <ul className="list-disc pl-lg text-text-secondary">{plan.perks.map((p) => <li key={p}>{p}</li>)}</ul>
          </>
        ) : null}
        {action}
        <p className="text-xs text-text-muted">Price includes GST. Memberships are not refundable once paid. <Link className="text-accent" href="/refund-policy">Refund policy</Link></p>
      </Card>
      <section className="flex flex-col gap-xs">
        <h2 className="font-heading text-xl italic">Payments</h2>
        <Table head={['Date', 'Amount', 'Period', 'Payment id']} empty={history.length === 0 ? <Empty title="No payments yet" /> : null}>
          {history.map((p) => (
            <tr key={p.id}>
              <td className="px-[20px] py-sm">{istDateLabel(p.paid_at)}</td>
              <td className="px-[20px] py-sm tabular-nums">
                {formatPaise(p.amount_paise)}
                {p.status === 'refunded' ? <span className="ml-xs text-xs text-text-muted">Refunded</span> : null}
              </td>
              <td className="px-[20px] py-sm">{p.starts_at && p.ends_at ? `${istDateLabel(p.starts_at)} – ${istDateLabel(p.ends_at)}` : '—'}</td>
              <td className="px-[20px] py-sm font-mono text-xs">{p.razorpay_payment_id ?? '—'}</td>
            </tr>
          ))}
        </Table>
      </section>
    </div>
  );
}
