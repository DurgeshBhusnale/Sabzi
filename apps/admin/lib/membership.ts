import {
  membershipSettingsSchema,
  planInputSchema,
  type MemberRole,
  type MembershipSettings,
  type PlanInput,
} from '@sabzi/shared/membership';
import { rpc } from './supabase';

/** Membership admin (spec §9): Settings section, Members and Payments pages. Owner only. */

export type SettingsForm = {
  payments_enabled: boolean;
  buyer_required: boolean;
  vendor_required: boolean;
  buyer_grace: string;
  vendor_grace: string;
  buyer_trial: string;
  vendor_trial: string;
  free_until: string;
};

type Stored = Partial<{
  payments_enabled: unknown;
  membership_required: { buyer?: boolean; vendor?: boolean };
  grace_days: { buyer?: number; vendor?: number };
  trial_days: { buyer?: number; vendor?: number };
  free_until: unknown;
}>;

export function settingsFormFrom(s: Stored): SettingsForm {
  return {
    payments_enabled: s.payments_enabled === true,
    buyer_required: s.membership_required?.buyer === true,
    vendor_required: s.membership_required?.vendor === true,
    buyer_grace: String(s.grace_days?.buyer ?? 0),
    vendor_grace: String(s.grace_days?.vendor ?? 2),
    buyer_trial: String(s.trial_days?.buyer ?? 0),
    vendor_trial: String(s.trial_days?.vendor ?? 0),
    free_until: typeof s.free_until === 'string' ? s.free_until : '',
  };
}

const int = (v: string) => (/^\d+$/.test(v.trim()) ? Number(v.trim()) : NaN);

/** Validated with the same schema the database mirrors; throws with a short message. */
export function toSettingsPayload(f: SettingsForm): MembershipSettings {
  const r = membershipSettingsSchema.safeParse({
    payments_enabled: f.payments_enabled,
    membership_required: { buyer: f.buyer_required, vendor: f.vendor_required },
    grace_days: { buyer: int(f.buyer_grace), vendor: int(f.vendor_grace) },
    trial_days: { buyer: int(f.buyer_trial), vendor: int(f.vendor_trial) },
    free_until: f.free_until.trim() || null,
  });
  if (!r.success) throw new Error('Check the numbers: grace 0–30 days, trial 0–365 days, and a real date.');
  return r.data;
}

export type PlanForm = { name: string; price: string; days: string; perks: string; active: boolean };

export function planFormFrom(p: { name: string; price_paise: number; duration_days: number; perks: string[]; active: boolean }): PlanForm {
  return { name: p.name, price: String(p.price_paise / 100), days: String(p.duration_days), perks: p.perks.join('\n'), active: p.active };
}

/** "99" or "99.50" rupees → paise; perks one per line. Throws with a short message. */
export function toPlanPayload(role: MemberRole, f: PlanForm): PlanInput {
  const price = f.price.trim().replace(/^₹/, '');
  const paise = /^\d+(\.\d{1,2})?$/.test(price) ? Math.round(Number(price) * 100) : NaN;
  const r = planInputSchema.safeParse({
    role,
    name: f.name,
    price_paise: paise,
    duration_days: int(f.days),
    perks: f.perks.split('\n').map((l) => l.trim()).filter(Boolean),
  });
  if (!r.success) throw new Error('Check the plan: price ₹1–₹9,999, 1–366 days, up to 8 perks of 80 characters.');
  return r.data;
}

/** Turning a gate on with no free-until date blocks every existing user at once. */
export function needsFreeUntilWarning(before: MembershipSettings, after: MembershipSettings): boolean {
  if (after.free_until) return false;
  return (after.membership_required.buyer && !before.membership_required.buyer)
    || (after.membership_required.vendor && !before.membership_required.vendor);
}

export type MemberStatus = 'active' | 'grace' | 'trial' | 'free' | 'expired' | 'never';
export type MemberRow = { user_id: string; name: string; role: MemberRole; status: MemberStatus; ends_at: string | null; source: string | null };

export const MEMBER_STATUS_LABELS: Record<MemberStatus, string> = {
  active: 'Member',
  grace: 'In grace',
  trial: 'Trial',
  free: 'Free until',
  expired: 'Ended',
  never: 'Never joined',
};

export const memberTone = (s: MemberStatus): 'green' | 'amber' | 'blue' | 'neutral' | 'red' =>
  s === 'active' ? 'green' : s === 'grace' ? 'amber' : s === 'trial' || s === 'free' ? 'blue' : s === 'expired' ? 'red' : 'neutral';

export type PaymentStatus = 'created' | 'paid' | 'failed' | 'refunded' | 'mismatch' | 'expired';
export type PaymentRow = {
  id: string;
  user_id: string | null;
  name: string;
  role: MemberRole;
  amount_paise: number;
  refunded_paise: number;
  status: PaymentStatus;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  failure_reason: string | null;
  created_at: string;
  paid_at: string | null;
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  created: 'Started',
  paid: 'Paid',
  failed: 'Failed',
  refunded: 'Refunded',
  mismatch: 'Amount mismatch',
  expired: 'Abandoned',
};

export const paymentTone = (s: PaymentStatus): 'green' | 'amber' | 'red' | 'neutral' =>
  s === 'paid' ? 'green' : s === 'refunded' ? 'amber' : s === 'failed' || s === 'mismatch' ? 'red' : 'neutral';

/** Failed and mismatched payments together, newest first. */
export async function problemsPayments(): Promise<PaymentRow[]> {
  const [failed, mismatch] = await Promise.all([
    rpc<PaymentRow[]>('admin_payments', { p_status: 'failed', p_limit: 200 }),
    rpc<PaymentRow[]>('admin_payments', { p_status: 'mismatch', p_limit: 200 }),
  ]);
  return [...failed, ...mismatch].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export type MembershipSummary = { active_buyers: number; active_vendors: number; revenue_month_paise: number };
