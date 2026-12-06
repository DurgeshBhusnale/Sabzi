import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { QueryClientProvider, focusManager, type QueryClient } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import type { MembershipStatus, TypeMode } from '@sabzi/shared';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (...a: unknown[]) => mockPush(...a), replace: jest.fn(), back: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => ({}),
  useFocusEffect: jest.fn(),
}));
jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: jest.fn() }));
let mockNet = { online: true, weak: false };
jest.mock('../src/lib/offline/OfflineProvider', () => ({ useOffline: () => mockNet }));
const mockStatus = jest.fn();
const mockPayments = jest.fn();
jest.mock('../src/features/membership/api', () => ({
  ...jest.requireActual('../src/features/membership/api'),
  membershipStatus: (...a: unknown[]) => mockStatus(...a),
  myPayments: (...a: unknown[]) => mockPayments(...a),
}));

/* eslint-disable import/first */
import { payReducer, type PayState } from '../src/features/membership/logic';
import { payInBrowser } from '../src/features/membership/checkout';
import { MembershipSheet, type MembershipSheetDeps } from '../src/features/membership/MembershipSheet';
import { MembershipView, ReceiptView } from '../src/features/membership/MembershipView';
import { en } from '../src/i18n/en';
import { flat, renderUi } from '../src/test/render';
import { testQueryClient } from '../src/test/shopFixtures';
import { wireAppFocus } from '../src/lib/queryClient';
/* eslint-enable import/first */

const IDS = { razorpay_order_id: 'order_ABCDEFGHIJKLMN', razorpay_payment_id: 'pay_ABCDEFGHIJKLMN', razorpay_signature: 'a'.repeat(64) };
const PLAN = { id: 'p', role: 'vendor' as const, name: 'Pheri Vendor Membership', price_paise: 9900, duration_days: 30, perks: ['Publish your daily menu'], active: true };
const status = (o: Partial<MembershipStatus> = {}): MembershipStatus => ({
  role: 'vendor', required: true, active: false, source: 'none', ends_at: null, grace_until: null, payments_enabled: true, vendor_verified: true, plan: PLAN, ...o,
});

const renderQ = (ui: ReactElement, mode: TypeMode = 'buyer', qc: QueryClient = testQueryClient()) => renderUi(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>, { mode });

beforeEach(() => {
  mockNet = { online: true, weak: false };
  mockStatus.mockReset();
  mockPayments.mockReset().mockResolvedValue([]);
  mockPush.mockReset();
});

describe('payReducer', () => {
  const run = (from: PayState, ...events: Parameters<typeof payReducer>[1][]) => events.reduce(payReducer, from);
  it('walks a successful payment', () => {
    expect(run('idle', { type: 'start' })).toBe('creating');
    expect(run('creating', { type: 'created' })).toBe('paying');
    expect(run('paying', { type: 'result', result: { status: 'success', ids: IDS } })).toBe('confirming');
    expect(run('confirming', { type: 'confirmed' })).toBe('success');
  });
  it('a closed browser whose payment went through anyway ends in success', () => {
    expect(run('paying', { type: 'result', result: { status: 'cancelled' } })).toBe('cancelled');
    expect(run('cancelled', { type: 'statusActive' })).toBe('success');
  });
  it('a confirm that never lands is failed', () => {
    expect(run('confirming', { type: 'confirmFailed' })).toBe('failed');
  });
});

describe('payInBrowser', () => {
  const ok = `pheri://membership/return?status=success&order_id=order_ABCDEFGHIJKLMN&payment_id=pay_ABCDEFGHIJKLMN&signature=${'a'.repeat(64)}`;
  it('opens our /pay page and returns the ids', async () => {
    const open = jest.fn(async () => ({ type: 'success', url: ok }));
    expect(await payInBrowser('order_ABCDEFGHIJKLMN', 'https://pheri.example', { openAuthSessionAsync: open })).toEqual({ status: 'success', ids: IDS });
    expect(open).toHaveBeenCalledWith('https://pheri.example/pay?order=order_ABCDEFGHIJKLMN', 'pheri://membership/return');
  });
  it('a malformed signature is a failure', async () => {
    const open = jest.fn(async () => ({ type: 'success', url: ok.replace('a'.repeat(64), 'zz') }));
    expect((await payInBrowser('order_ABCDEFGHIJKLMN', 'https://pheri.example', { openAuthSessionAsync: open })).status).toBe('failed');
  });
  it('a dismissed browser is cancelled', async () => {
    const open = jest.fn(async () => ({ type: 'dismiss' }));
    expect(await payInBrowser('order_ABCDEFGHIJKLMN', 'https://pheri.example', { openAuthSessionAsync: open })).toEqual({ status: 'cancelled' });
  });
});

const deps = (o: Partial<MembershipSheetDeps> = {}): MembershipSheetDeps => ({
  createOrder: jest.fn(async () => ({ key_id: 'rzp_test_ABCDEFGHIJKLMN', order_id: 'order_ABCDEFGHIJKLMN', amount_paise: 9900 })),
  pay: jest.fn(async () => ({ status: 'success' as const, ids: IDS })),
  confirm: jest.fn(async () => 'activated' as const),
  sleep: async () => undefined,
  ...o,
});

describe('MembershipSheet', () => {
  it('with online payment off, says to contact us and has no Pay button', async () => {
    mockStatus.mockResolvedValue(status({ payments_enabled: false }));
    await renderQ(<MembershipSheet visible role="buyer" onClose={jest.fn()} onMember={jest.fn()} deps={deps()} />);
    expect(await screen.findByText(en.membership.contactUs)).toBeTruthy();
    expect(screen.queryByText(/^Pay /)).toBeNull();
  });
  it('an unverified vendor is told to wait', async () => {
    mockStatus.mockResolvedValue(status({ vendor_verified: false }));
    await renderQ(<MembershipSheet visible role="vendor" onClose={jest.fn()} onMember={jest.fn()} deps={deps()} />, 'vendor');
    expect(await screen.findByText(en.membership.notVerified)).toBeTruthy();
  });
  it('shows the plan with price, length and a Pay button', async () => {
    mockStatus.mockResolvedValue(status());
    await renderQ(<MembershipSheet visible role="vendor" onClose={jest.fn()} onMember={jest.fn()} deps={deps()} />, 'vendor');
    expect(await screen.findByText('Pay ₹99')).toBeTruthy();
    expect(screen.getByText('₹99 / 30 days')).toBeTruthy();
    expect(screen.getByText('Publish your daily menu')).toBeTruthy();
  });
  it('offline shows the offline banner', async () => {
    mockNet = { online: false, weak: false };
    mockStatus.mockRejectedValue(new Error('network'));
    await renderQ(<MembershipSheet visible role="buyer" onClose={jest.fn()} onMember={jest.fn()} deps={deps()} />);
    expect(await screen.findByTestId('membership-offline')).toBeTruthy();
  });
  it('a failed load offers a retry', async () => {
    mockStatus.mockRejectedValueOnce(new Error('boom')).mockResolvedValue(status());
    await renderQ(<MembershipSheet visible role="buyer" onClose={jest.fn()} onMember={jest.fn()} deps={deps()} />);
    await fireEvent.press(await screen.findByText(en.common.retry));
    expect(await screen.findByText('Pay ₹99')).toBeTruthy();
  });
  it('vendor Pay button is at least 56 dp tall', async () => {
    mockStatus.mockResolvedValue(status());
    await renderQ(<MembershipSheet visible role="vendor" onClose={jest.fn()} onMember={jest.fn()} deps={deps()} />, 'vendor');
    await screen.findByText('Pay ₹99');
    expect(flat(screen.getByTestId('membership-pay').props.style).minHeight).toBeGreaterThanOrEqual(56);
  });
  it('pays, confirms with the three ids and calls onMember', async () => {
    mockStatus.mockResolvedValue(status());
    const onMember = jest.fn();
    const d = deps();
    await renderQ(<MembershipSheet visible role="vendor" onClose={jest.fn()} onMember={onMember} deps={d} />, 'vendor');
    await fireEvent.press(await screen.findByText('Pay ₹99'));
    await waitFor(() => expect(onMember).toHaveBeenCalled());
    expect(d.pay).toHaveBeenCalledWith('order_ABCDEFGHIJKLMN');
    expect(d.confirm).toHaveBeenCalledWith(IDS);
  });
  it('a closed browser still succeeds when the webhook already made them a member', async () => {
    mockStatus.mockResolvedValueOnce(status()).mockResolvedValue(status({ active: true, source: 'paid', ends_at: '2027-01-06T20:00:00Z' }));
    const onMember = jest.fn();
    const d = deps({ pay: jest.fn(async () => ({ status: 'cancelled' as const })) });
    await renderQ(<MembershipSheet visible role="buyer" onClose={jest.fn()} onMember={onMember} deps={d} />);
    await fireEvent.press(await screen.findByText('Pay ₹99'));
    await waitFor(() => expect(onMember).toHaveBeenCalled());
    expect(d.confirm).not.toHaveBeenCalled();
  });
  it('a closed browser keeps checking: the webhook landing a few seconds later still counts', async () => {
    const active = status({ active: true, source: 'paid', ends_at: '2027-01-06T20:00:00Z' });
    mockStatus.mockResolvedValueOnce(status()).mockResolvedValueOnce(status()).mockResolvedValue(active);
    const onMember = jest.fn();
    const d = deps({ pay: jest.fn(async () => ({ status: 'cancelled' as const })) });
    await renderQ(<MembershipSheet visible role="buyer" onClose={jest.fn()} onMember={onMember} deps={d} />);
    await fireEvent.press(await screen.findByText('Pay ₹99'));
    await waitFor(() => expect(onMember).toHaveBeenCalled());
  });
  it('after "not completed", a later status refresh that shows the payment closes the sheet as a member', async () => {
    mockStatus.mockResolvedValue(status());
    const onMember = jest.fn();
    const qc = testQueryClient();
    const d = deps({ pay: jest.fn(async () => ({ status: 'cancelled' as const })) });
    await renderQ(<MembershipSheet visible role="buyer" onClose={jest.fn()} onMember={onMember} deps={d} />, 'buyer', qc);
    await fireEvent.press(await screen.findByText('Pay ₹99'));
    expect(await screen.findByText(en.membership.cancelled)).toBeTruthy();
    expect(onMember).not.toHaveBeenCalled();
    mockStatus.mockResolvedValue(status({ active: true, source: 'paid', ends_at: '2027-01-06T20:00:00Z' }));
    await qc.refetchQueries({ queryKey: ['membership', 'status'] });
    await waitFor(() => expect(onMember).toHaveBeenCalled());
  });
  it('a confirm error polls status, then says it is still confirming', async () => {
    mockStatus.mockResolvedValue(status());
    const d = deps({ confirm: jest.fn(async () => { throw new Error('gateway_error'); }) });
    await renderQ(<MembershipSheet visible role="buyer" onClose={jest.fn()} onMember={jest.fn()} deps={d} />);
    await fireEvent.press(await screen.findByText('Pay ₹99'));
    expect(await screen.findByText(en.membership.confirmLate)).toBeTruthy();
    expect(mockStatus.mock.calls.length).toBeGreaterThanOrEqual(10);
  });
  it('a declined payment says so and keeps the Pay button', async () => {
    mockStatus.mockResolvedValue(status());
    const d = deps({ pay: jest.fn(async () => ({ status: 'failed' as const, reason: 'Card declined' })) });
    await renderQ(<MembershipSheet visible role="buyer" onClose={jest.fn()} onMember={jest.fn()} deps={d} />);
    await fireEvent.press(await screen.findByText('Pay ₹99'));
    expect(await screen.findByText(en.membership.failed('Card declined'))).toBeTruthy();
    expect(screen.getByText('Pay ₹99')).toBeTruthy();
  });
  it('a server refusal (3 months ahead) explains itself', async () => {
    mockStatus.mockResolvedValue(status());
    const d = deps({ createOrder: jest.fn(async () => { throw new Error('membership_cap'); }) });
    await renderQ(<MembershipSheet visible role="buyer" onClose={jest.fn()} onMember={jest.fn()} deps={d} />);
    await fireEvent.press(await screen.findByText('Pay ₹99'));
    expect(await screen.findByText(en.errors.membership_cap)).toBeTruthy();
  });
});

describe('Profile → Membership screen', () => {
  it('an active paid member sees the end date and their payments', async () => {
    mockStatus.mockResolvedValue(status({ role: 'buyer', active: true, source: 'paid', ends_at: '2027-01-06T20:00:00Z' }));
    mockPayments.mockResolvedValue([
      { id: 'pp1', role: 'buyer', amount_paise: 9900, currency: 'INR', status: 'paid', refunded_paise: 0, paid_at: '2026-12-07T05:00:00Z', razorpay_payment_id: 'pay_ABCDEFGHIJKLMN', plan_name: 'Pheri Membership', starts_at: '2026-12-07T05:00:00Z', ends_at: '2027-01-06T20:00:00Z' },
    ]);
    await renderQ(<MembershipView role="buyer" />);
    expect(await screen.findByText('Member until 7 Jan 2027')).toBeTruthy();
    await fireEvent.press(await screen.findByText('₹99 · 7 Dec 2026'));
    expect(mockPush).toHaveBeenCalledWith('/account/receipt?id=pp1');
  });
  it('a buyer who needs a membership is told why', async () => {
    mockStatus.mockResolvedValue(status({ role: 'buyer' }));
    await renderQ(<MembershipView role="buyer" />);
    expect(await screen.findByText(en.membership.notMemberRequired('buyer'))).toBeTruthy();
    expect(screen.getByText(en.membership.become)).toBeTruthy();
  });
  it('a receipt shows amount, period and the Razorpay payment id', async () => {
    mockPayments.mockResolvedValue([
      { id: 'pp1', role: 'buyer', amount_paise: 9900, currency: 'INR', status: 'paid', refunded_paise: 0, paid_at: '2026-12-07T05:00:00Z', razorpay_payment_id: 'pay_ABCDEFGHIJKLMN', plan_name: 'Pheri Membership', starts_at: '2026-12-07T05:00:00Z', ends_at: '2027-01-06T20:00:00Z' },
    ]);
    await renderQ(<ReceiptView id="pp1" />);
    expect(await screen.findByText('pay_ABCDEFGHIJKLMN')).toBeTruthy();
    expect(screen.getByText('7 Dec 2026 – 7 Jan 2027')).toBeTruthy();
    expect(screen.getByText('₹99')).toBeTruthy();
  });
});

describe('app focus', () => {
  it('coming back to the app counts as focus, so membership status refetches', () => {
    let cb: (s: string) => void = () => undefined;
    const fake = { addEventListener: (_e: string, f: (s: string) => void) => { cb = f; return { remove: jest.fn() }; } };
    wireAppFocus(fake);
    cb('background');
    expect(focusManager.isFocused()).toBe(false);
    cb('active');
    expect(focusManager.isFocused()).toBe(true);
  });
});
