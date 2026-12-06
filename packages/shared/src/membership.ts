import { z } from 'zod';
import { IST_OFFSET_MINUTES } from './format.ts';

/** Membership and Razorpay payments (spec docs/superpowers/specs/2026-12-05-membership-payments-design.md). */
export type MemberRole = 'buyer' | 'vendor';
export type MembershipSource = 'paid' | 'trial' | 'free_until' | 'grace' | 'none';

export type Plan = {
  id: string;
  role: MemberRole;
  name: string;
  price_paise: number;
  duration_days: number;
  perks: string[];
  active: boolean;
};

/** What `membership_status()` returns for the signed-in buyer or vendor. */
export type MembershipStatus = {
  role: MemberRole;
  required: boolean;
  active: boolean;
  source: MembershipSource;
  ends_at: string | null;
  grace_until: string | null;
  payments_enabled: boolean;
  vendor_verified: boolean | null;
  plan: Plan | null;
};

const perRole = <T extends z.ZodType>(t: T) => z.object({ buyer: t, vendor: t });

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, 'invalid_date');

export const membershipSettingsSchema = z.object({
  payments_enabled: z.boolean(),
  membership_required: perRole(z.boolean()),
  grace_days: perRole(z.number().int().min(0).max(30)),
  trial_days: perRole(z.number().int().min(0).max(365)),
  free_until: isoDate.nullable(),
});
export type MembershipSettings = z.infer<typeof membershipSettingsSchema>;

export const memberRoleSchema = z.enum(['buyer', 'vendor']);

export const planInputSchema = z.object({
  role: memberRoleSchema,
  name: z.string().trim().min(1).max(40),
  price_paise: z.number().int().min(100).max(999900),
  duration_days: z.number().int().min(1).max(366),
  perks: z.array(z.string().trim().min(1).max(80)).max(8),
});
export type PlanInput = z.infer<typeof planInputSchema>;

export const razorpayIds = {
  order_id: z.string().regex(/^order_[A-Za-z0-9]{14}$/),
  payment_id: z.string().regex(/^pay_[A-Za-z0-9]{14}$/),
  signature: z.string().regex(/^[a-f0-9]{64}$/),
};

export const confirmPaymentSchema = z.object({
  razorpay_order_id: razorpayIds.order_id,
  razorpay_payment_id: razorpayIds.payment_id,
  razorpay_signature: razorpayIds.signature,
});
export type ConfirmPayment = z.infer<typeof confirmPaymentSchema>;

/** 9900 → "₹99", 9950 → "₹99.50" */
export function formatPaise(paise: number): string {
  const rupees = Math.floor(paise / 100);
  const rest = paise % 100;
  return rest === 0 ? `₹${rupees}` : `₹${rupees}.${String(rest).padStart(2, '0')}`;
}

/** "₹99 / 30 days" */
export function planLabel(plan: Pick<Plan, 'price_paise' | 'duration_days'>): string {
  return `${formatPaise(plan.price_paise)} / ${plan.duration_days} ${plan.duration_days === 1 ? 'day' : 'days'}`;
}

export type MembershipBanner = 'none' | 'expiring' | 'grace' | 'expired';

const EXPIRING_MS = 3 * 24 * 60 * 60 * 1000;

export function membershipBanner(s: MembershipStatus, now: Date): MembershipBanner {
  if (s.source === 'grace') return 'grace';
  if (s.required && !s.active) return 'expired';
  if (s.source === 'paid' && s.ends_at && new Date(s.ends_at).getTime() - now.getTime() <= EXPIRING_MS) return 'expiring';
  return 'none';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "7 Jan 2027", on the IST calendar. */
export function istDateLabel(iso: string): string {
  const d = new Date(new Date(iso).getTime() + IST_OFFSET_MINUTES * 60_000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** Result of Razorpay Checkout on our hosted /pay page, carried back to the app in a deep link. */
export type CheckoutResult = { status: 'success'; ids: ConfirmPayment } | { status: 'cancelled' } | { status: 'failed'; reason: string };

/** The only place /pay ever sends the browser back to (no open redirect). */
export const CHECKOUT_RETURN = 'pheri://membership/return';

const query = (pairs: [string, string][]) => pairs.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');

export function checkoutReturnUrl(r: CheckoutResult): string {
  if (r.status === 'success') {
    return `${CHECKOUT_RETURN}?${query([
      ['status', 'success'],
      ['order_id', r.ids.razorpay_order_id],
      ['payment_id', r.ids.razorpay_payment_id],
      ['signature', r.ids.razorpay_signature],
    ])}`;
  }
  if (r.status === 'failed') return `${CHECKOUT_RETURN}?${query([['status', 'failed'], ['reason', r.reason.slice(0, 200)]])}`;
  return `${CHECKOUT_RETURN}?status=cancelled`;
}

/** Hermes-safe (no URL with custom schemes): parse our own return link; anything unexpected is "cancelled". */
export function parseCheckoutReturn(url: string): CheckoutResult {
  if (!url.startsWith(`${CHECKOUT_RETURN}?`)) return { status: 'cancelled' };
  const params: Record<string, string> = {};
  for (const part of url.slice(CHECKOUT_RETURN.length + 1).split('&')) {
    const [k, v = ''] = part.split('=');
    if (k) {
      try {
        params[k] = decodeURIComponent(v);
      } catch {
        params[k] = '';
      }
    }
  }
  if (params.status === 'success') {
    const ids = confirmPaymentSchema.safeParse({
      razorpay_order_id: params.order_id,
      razorpay_payment_id: params.payment_id,
      razorpay_signature: params.signature,
    });
    return ids.success ? { status: 'success', ids: ids.data } : { status: 'failed', reason: 'invalid_return' };
  }
  if (params.status === 'failed') return { status: 'failed', reason: params.reason || 'failed' };
  return { status: 'cancelled' };
}
