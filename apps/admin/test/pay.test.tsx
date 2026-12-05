import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MembershipStatus } from '@sabzi/shared/membership';
import { contentSecurityPolicy, securityHeaders } from '../lib/securityHeaders';
import { PayView } from '../components/PayView';
import { MembershipView, type MembershipDeps } from '../components/vendor/MembershipView';
import { friendly } from '../lib/vendor/strings';

afterEach(cleanup);

const IDS = { razorpay_order_id: 'order_ABCDEFGHIJKLMN', razorpay_payment_id: 'pay_ABCDEFGHIJKLMN', razorpay_signature: 'a'.repeat(64) };

describe('hosted /pay page', () => {
  it('refuses an order id that is not a Razorpay order and loads nothing', () => {
    const load = vi.fn(async () => undefined);
    render(<PayView order="javascript:alert(1)" keyId="rzp_test_ABCDEFGHIJKLMN" deps={{ load, open: vi.fn(), go: vi.fn() }} />);
    expect(screen.getByText("This payment link isn't valid")).toBeTruthy();
    expect(load).not.toHaveBeenCalled();
  });
  it('says so when Razorpay is not set up', () => {
    const load = vi.fn(async () => undefined);
    render(<PayView order="order_ABCDEFGHIJKLMN" keyId="" deps={{ load, open: vi.fn(), go: vi.fn() }} />);
    expect(screen.getByText("Payments aren't set up yet")).toBeTruthy();
    expect(load).not.toHaveBeenCalled();
  });
  it('opens checkout with our key and returns to the app with the result', async () => {
    const open = vi.fn(async () => ({ status: 'success' as const, ids: IDS }));
    const go = vi.fn();
    render(<PayView order="order_ABCDEFGHIJKLMN" keyId="rzp_test_ABCDEFGHIJKLMN" deps={{ load: async () => undefined, open, go }} />);
    await waitFor(() => expect(go).toHaveBeenCalled());
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ key: 'rzp_test_ABCDEFGHIJKLMN', orderId: 'order_ABCDEFGHIJKLMN' }));
    expect(go.mock.calls[0]![0]).toMatch(/^pheri:\/\/membership\/return\?status=success&order_id=order_ABCDEFGHIJKLMN/);
  });
});

describe('security headers allow Razorpay Checkout only', () => {
  const prod = { supabaseUrl: 'https://abc.supabase.co', dev: false };
  it('script, frame and connect', () => {
    const csp = contentSecurityPolicy(prod);
    expect(csp).toContain("script-src 'self' 'unsafe-inline' https://checkout.razorpay.com");
    expect(csp).toMatch(/frame-src [^;]*https:\/\/api\.razorpay\.com/);
    expect(csp).toMatch(/connect-src [^;]*https:\/\/lumberjack\.razorpay\.com/);
  });
  it('payment permission for Razorpay, not for everyone', () => {
    const pp = securityHeaders(prod).find((h) => h.key === 'Permissions-Policy')!.value;
    expect(pp).not.toContain('payment=()');
    expect(pp).toContain('payment=(self "https://checkout.razorpay.com" "https://api.razorpay.com")');
  });
});

const status = (o: Partial<MembershipStatus> = {}): MembershipStatus => ({
  role: 'vendor', required: true, active: false, source: 'none', ends_at: null, grace_until: null, payments_enabled: true, vendor_verified: true,
  plan: { id: 'p', role: 'vendor', name: 'Pheri Vendor Membership', price_paise: 9900, duration_days: 30, perks: ['Publish your daily menu'], active: true },
  ...o,
});
const deps = (o: Partial<MembershipDeps> = {}): MembershipDeps => ({
  status: vi.fn(async () => status()),
  payments: vi.fn(async () => []),
  createOrder: vi.fn(async () => ({ key_id: 'rzp_test_ABCDEFGHIJKLMN', order_id: 'order_ABCDEFGHIJKLMN', amount_paise: 9900 })),
  open: vi.fn(async () => ({ status: 'success' as const, ids: IDS })),
  confirm: vi.fn(async () => 'activated' as const),
  ...o,
});

describe('vendor portal Membership page', () => {
  it('with online payment off, says to contact us', async () => {
    render(<MembershipView deps={deps({ status: vi.fn(async () => status({ payments_enabled: false })) })} />);
    expect(await screen.findByText('Contact us to become a member.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Pay/ })).toBeNull();
  });
  it('an unverified vendor is told to wait for verification', async () => {
    render(<MembershipView deps={deps({ status: vi.fn(async () => status({ vendor_verified: false })) })} />);
    expect(await screen.findByText('You can become a member once we verify you.')).toBeTruthy();
  });
  it('pays, confirms with the three ids, then shows the new end date', async () => {
    const st = vi.fn()
      .mockResolvedValueOnce(status())
      .mockResolvedValue(status({ active: true, source: 'paid', ends_at: '2027-01-06T20:00:00Z' }));
    const d = deps({ status: st });
    render(<MembershipView deps={d} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Pay ₹99' }));
    await waitFor(() => expect(d.confirm).toHaveBeenCalledWith(IDS));
    expect(await screen.findByText("You're a member until 7 Jan 2027")).toBeTruthy();
  });
});

describe('portal menu gate', () => {
  it('explains a membership_required error', () => {
    expect(friendly(new Error('membership_required'))).toBe('Your membership has ended. Renew it on the Membership page to publish your menu.');
  });
});
