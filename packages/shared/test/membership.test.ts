import { describe, expect, it } from 'vitest';
import {
  checkoutReturnUrl,
  confirmPaymentSchema,
  formatPaise,
  istDateLabel,
  membershipBanner,
  membershipSettingsSchema,
  parseCheckoutReturn,
  planInputSchema,
  planLabel,
  type MembershipStatus,
} from '../src/membership.ts';
import { membershipExpiredMessage, membershipExpiringMessage } from '../src/notifications.ts';

const DEFAULTS = {
  payments_enabled: false,
  membership_required: { buyer: false, vendor: false },
  grace_days: { buyer: 0, vendor: 2 },
  trial_days: { buyer: 0, vendor: 0 },
  free_until: null,
};

const status = (over: Partial<MembershipStatus>): MembershipStatus => ({
  role: 'vendor',
  required: true,
  active: true,
  source: 'paid',
  ends_at: '2026-12-20T10:00:00Z',
  grace_until: null,
  payments_enabled: true,
  vendor_verified: true,
  plan: null,
  ...over,
});

describe('formatPaise', () => {
  it('shows whole rupees without decimals', () => {
    expect(formatPaise(9900)).toBe('₹99');
    expect(formatPaise(100)).toBe('₹1');
  });
  it('shows paise when there are any', () => {
    expect(formatPaise(9950)).toBe('₹99.50');
  });
});

describe('planLabel', () => {
  it('reads as price per period', () => {
    expect(planLabel({ price_paise: 9900, duration_days: 30 })).toBe('₹99 / 30 days');
  });
  it('uses the singular for one day', () => {
    expect(planLabel({ price_paise: 9900, duration_days: 1 })).toBe('₹99 / 1 day');
  });
});

describe('membershipSettingsSchema', () => {
  it('accepts the defaults', () => {
    expect(membershipSettingsSchema.safeParse(DEFAULTS).success).toBe(true);
  });
  it('rejects more than 30 grace days', () => {
    expect(membershipSettingsSchema.safeParse({ ...DEFAULTS, grace_days: { buyer: 0, vendor: 31 } }).success).toBe(false);
  });
  it('rejects an impossible free_until date', () => {
    expect(membershipSettingsSchema.safeParse({ ...DEFAULTS, free_until: '2026-13-01' }).success).toBe(false);
  });
  it('accepts a real free_until date', () => {
    expect(membershipSettingsSchema.safeParse({ ...DEFAULTS, free_until: '2027-01-31' }).success).toBe(true);
  });
});

describe('planInputSchema', () => {
  const plan = { role: 'buyer', name: 'Pheri Membership', price_paise: 9900, duration_days: 30, perks: ['Order from your society vendors'] };
  it('accepts a normal plan', () => {
    expect(planInputSchema.safeParse(plan).success).toBe(true);
  });
  it('rejects a price under ₹1', () => {
    expect(planInputSchema.safeParse({ ...plan, price_paise: 99 }).success).toBe(false);
  });
  it('rejects more than 8 perks', () => {
    expect(planInputSchema.safeParse({ ...plan, perks: Array.from({ length: 9 }, (_, i) => `Perk ${i}`) }).success).toBe(false);
  });
});

describe('confirmPaymentSchema', () => {
  const ok = {
    razorpay_order_id: 'order_ABCDEFGHIJKLMN',
    razorpay_payment_id: 'pay_ABCDEFGHIJKLMN',
    razorpay_signature: 'a'.repeat(64),
  };
  it('accepts real-looking Razorpay ids', () => {
    expect(confirmPaymentSchema.safeParse(ok).success).toBe(true);
  });
  it('rejects a short signature', () => {
    expect(confirmPaymentSchema.safeParse({ ...ok, razorpay_signature: 'a'.repeat(63) }).success).toBe(false);
  });
  it('rejects an order id without the order_ prefix', () => {
    expect(confirmPaymentSchema.safeParse({ ...ok, razorpay_order_id: 'ABCDEFGHIJKLMNOP' }).success).toBe(false);
  });
});

describe('membershipBanner', () => {
  const now = new Date('2026-12-10T10:00:00Z');
  it('warns when a paid membership ends within 3 days', () => {
    expect(membershipBanner(status({ ends_at: '2026-12-12T10:00:00Z' }), now)).toBe('expiring');
  });
  it('stays quiet when the end is further away', () => {
    expect(membershipBanner(status({ ends_at: '2026-12-20T10:00:00Z' }), now)).toBe('none');
  });
  it('shows grace while in grace', () => {
    expect(membershipBanner(status({ source: 'grace' }), now)).toBe('grace');
  });
  it('shows expired when membership is required and missing', () => {
    expect(membershipBanner(status({ active: false, source: 'none', ends_at: null }), now)).toBe('expired');
  });
  it('shows nothing when membership is not required', () => {
    expect(membershipBanner(status({ required: false, active: false, source: 'none', ends_at: null }), now)).toBe('none');
  });
});

describe('istDateLabel', () => {
  it('uses the IST calendar date (late UTC evening is the next day in IST)', () => {
    expect(istDateLabel('2026-12-31T19:00:00Z')).toBe('1 Jan 2027');
  });
  it('keeps the same date before IST midnight', () => {
    expect(istDateLabel('2026-12-31T18:00:00Z')).toBe('31 Dec 2026');
  });
});

describe('membership reminder copy', () => {
  it('says tomorrow and publishing for a vendor 1 day before', () => {
    const m = membershipExpiringMessage('vendor', 1, '2026-12-11T10:00:00Z');
    expect(m.title).toMatch(/tomorrow/i);
    expect(m.body).toMatch(/publish/i);
  });
  it('gives the end date 3 days before', () => {
    const m = membershipExpiringMessage('buyer', 3, '2026-12-13T10:00:00Z');
    expect(m.title).toMatch(/3 days/);
    expect(m.body).toMatch(/order/i);
  });
  it('tells an expired buyer how to keep ordering', () => {
    expect(membershipExpiredMessage('buyer').body).toMatch(/order/i);
  });
});

describe('checkout return link (pheri://membership/return)', () => {
  const ids = { razorpay_order_id: 'order_ABCDEFGHIJKLMN', razorpay_payment_id: 'pay_ABCDEFGHIJKLMN', razorpay_signature: 'a'.repeat(64) };
  it('a success link carries the three ids', () => {
    const url = checkoutReturnUrl({ status: 'success', ids });
    expect(url.startsWith('pheri://membership/return?status=success&order_id=order_')).toBe(true);
    expect(parseCheckoutReturn(url)).toEqual({ status: 'success', ids });
  });
  it('cancelled and failed links round-trip', () => {
    expect(parseCheckoutReturn(checkoutReturnUrl({ status: 'cancelled' }))).toEqual({ status: 'cancelled' });
    expect(parseCheckoutReturn(checkoutReturnUrl({ status: 'failed', reason: 'Payment declined' }))).toEqual({ status: 'failed', reason: 'Payment declined' });
  });
  it('a success link with a malformed signature counts as failed', () => {
    const url = checkoutReturnUrl({ status: 'success', ids }).replace('a'.repeat(64), 'zz');
    expect(parseCheckoutReturn(url).status).toBe('failed');
  });
  it('anything else is cancelled', () => {
    expect(parseCheckoutReturn('https://evil.example/?status=success')).toEqual({ status: 'cancelled' });
  });
});
