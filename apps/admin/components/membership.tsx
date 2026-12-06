'use client';
import { useState } from 'react';
import { formatPaise, istDateLabel, type MemberRole } from '@sabzi/shared/membership';
import { Badge, Button, Card, Confirm, Field, Input } from './ui';
import { rpc } from '../lib/supabase';
import { useData } from '../lib/hooks';
import { useAdmin } from '../lib/admin';
import {
  MEMBER_STATUS_LABELS, PAYMENT_STATUS_LABELS, memberTone, paymentTone, planFormFrom, toPlanPayload,
  type MembershipSummary, type MemberStatus, type PaymentStatus, type PlanForm,
} from '../lib/membership';

type UserMembership = {
  status: MemberStatus;
  ends_at: string | null;
  memberships: { id: string; starts_at: string; ends_at: string; source: string; note: string | null; cancelled_at: string | null }[];
  payments: { id: string; amount_paise: number; status: PaymentStatus; created_at: string }[];
};

/** Buyer and vendor detail pages: membership status, recent payments, give days, cancel. Owner only. */
export function MembershipCard({ userId }: { userId: string }) {
  const { me } = useAdmin();
  if (me?.admin_level !== 'owner') return null;
  return <MembershipCardInner userId={userId} />;
}

function MembershipCardInner({ userId }: { userId: string }) {
  const d = useData(() => rpc<UserMembership>('admin_user_membership', { p_user_id: userId }), [userId]);
  const [mode, setMode] = useState<null | 'give' | { cancel: string }>(null);
  const [days, setDays] = useState('30');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const m = d.data;
  const current = m?.memberships.find((x) => !x.cancelled_at && new Date(x.ends_at) > new Date());

  const submit = async () => {
    if (!text.trim()) return setError(mode === 'give' ? 'Add a note so the team knows why.' : 'Add a reason.');
    try {
      if (mode === 'give') {
        const n = Number(days);
        if (!Number.isInteger(n) || n < 1 || n > 366) return setError('Give 1 to 366 days.');
        await rpc('admin_grant_membership', { p_user_id: userId, p_days: n, p_note: text.trim() });
      } else if (mode) {
        await rpc('admin_cancel_membership', { p_membership_id: mode.cancel, p_reason: text.trim() });
      }
      setMode(null);
      d.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const open = (next: typeof mode) => {
    setMode(next);
    setText('');
    setDays('30');
    setError(null);
  };

  return (
    <Card className="flex flex-col gap-xs">
      <h2 className="font-heading text-xl italic">Membership</h2>
      {!m ? (
        <p className="text-text-secondary">{d.error ? "Couldn't load membership." : 'Loading…'}</p>
      ) : (
        <>
          <p>
            <Badge tone={memberTone(m.status)}>{MEMBER_STATUS_LABELS[m.status]}</Badge>
            {m.ends_at ? <span className="ml-xs text-text-secondary">{`until ${istDateLabel(m.ends_at)}`}</span> : null}
          </p>
          {m.payments.slice(0, 3).map((p) => (
            <p key={p.id} className="text-sm">
              {`${formatPaise(p.amount_paise)} · ${istDateLabel(p.created_at)} `}
              <Badge tone={paymentTone(p.status)}>{PAYMENT_STATUS_LABELS[p.status]}</Badge>
            </p>
          ))}
          <div className="mt-xs flex gap-xs">
            <Button variant="secondary" onClick={() => open('give')}>Give days</Button>
            {current ? <Button variant="tertiary" onClick={() => open({ cancel: current.id })}>Cancel membership</Button> : null}
          </div>
        </>
      )}
      <Confirm
        open={mode != null}
        title={mode === 'give' ? 'Give membership days' : 'Cancel this membership?'}
        body={mode === 'give' ? 'Days are added after any membership they already have.' : 'No refund is made here. Refunds are made in the Razorpay dashboard.'}
        confirmLabel={mode === 'give' ? 'Give' : 'Cancel membership'}
        destructive={mode !== 'give'}
        onCancel={() => setMode(null)}
        onConfirm={submit}
      >
        <div className="mt-md flex flex-col gap-md">
          {mode === 'give' ? <Field label="Days"><Input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} /></Field> : null}
          <Field label={mode === 'give' ? 'Note' : 'Reason'} error={error}>
            <Input maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
        </div>
      </Confirm>
    </Card>
  );
}

type PlanRow = { id: string; role: MemberRole; name: string; price_paise: number; duration_days: number; perks: string[]; active: boolean };

/** Settings → Membership: one card per plan. */
export function PlanCard({ plan, onSaved }: { plan: PlanRow; onSaved: () => void }) {
  const [f, setF] = useState<PlanForm>(planFormFrom(plan));
  const [msg, setMsg] = useState<string | null>(null);
  const save = async () => {
    try {
      const p = toPlanPayload(plan.role, f);
      await rpc('admin_set_plan', {
        p_role: p.role, p_name: p.name, p_price_paise: p.price_paise, p_duration_days: p.duration_days, p_perks: p.perks, p_active: f.active,
      });
      setMsg('Saved. New price applies to new purchases only.');
      onSaved();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  return (
    <Card className="flex flex-col gap-md">
      <h2 className="font-heading text-xl italic">{plan.role === 'vendor' ? 'Vendor plan' : 'Buyer plan'}</h2>
      <Field label="Name"><Input maxLength={40} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-sm">
        <Field label="Price (₹, incl. GST)"><Input inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field>
        <Field label="Days"><Input inputMode="numeric" value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })} /></Field>
      </div>
      <Field label="Perks (one per line, up to 8)">
        <textarea
          className="min-h-24 rounded-input border border-border bg-surface px-[14px] py-xs text-[15px] font-normal"
          value={f.perks}
          onChange={(e) => setF({ ...f, perks: e.target.value })}
        />
      </Field>
      <label className="flex items-center gap-xs text-sm">
        <input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />
        On sale (people can buy this plan)
      </label>
      {msg ? <p role="status" className="text-sm">{msg}</p> : null}
      <div><Button onClick={save}>Save plan</Button></div>
    </Card>
  );
}

/** Dashboard: members and this month's membership revenue. Owner only. */
export function MembershipTiles() {
  const { me } = useAdmin();
  if (me?.admin_level !== 'owner') return null;
  return <MembershipTilesInner />;
}

function MembershipTilesInner() {
  const d = useData(() => rpc<MembershipSummary>('admin_membership_summary'));
  if (!d.data) return null;
  const tile = (label: string, value: string) => (
    <Card className="flex flex-col gap-xxs">
      <p className="text-sm text-text-secondary">{label}</p>
      <p className="font-heading text-[32px] leading-[36px] tabular-nums">{value}</p>
    </Card>
  );
  return (
    <div className="mb-lg grid grid-cols-3 gap-md" data-testid="membership-tiles">
      {tile('Paying buyers', String(d.data.active_buyers))}
      {tile('Paying vendors', String(d.data.active_vendors))}
      {tile('Membership revenue this month', formatPaise(d.data.revenue_month_paise))}
    </div>
  );
}
