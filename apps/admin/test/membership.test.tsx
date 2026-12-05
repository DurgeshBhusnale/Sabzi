import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { canAccess } from '../lib/nav';
import { needsFreeUntilWarning, problemsPayments, settingsFormFrom, toPlanPayload, toSettingsPayload } from '../lib/membership';

const rpc = vi.fn();
vi.mock('../lib/supabase', () => ({ rpc: (...a: unknown[]) => rpc(...a), sb: () => ({}) }));

const DEFAULTS = {
  payments_enabled: false,
  membership_required: { buyer: false, vendor: false },
  grace_days: { buyer: 0, vendor: 2 },
  trial_days: { buyer: 0, vendor: 0 },
  free_until: null,
};

describe('membership settings form', () => {
  it('reads stored settings into the form and back', () => {
    const form = settingsFormFrom(DEFAULTS);
    expect(form.vendor_grace).toBe('2');
    expect(toSettingsPayload(form)).toEqual(DEFAULTS);
  });
  it('an empty free-until date is null', () => {
    expect(toSettingsPayload({ ...settingsFormFrom(DEFAULTS), free_until: '2027-01-31' }).free_until).toBe('2027-01-31');
    expect(toSettingsPayload({ ...settingsFormFrom(DEFAULTS), free_until: '' }).free_until).toBeNull();
  });
  it('rejects more than 30 grace days', () => {
    expect(() => toSettingsPayload({ ...settingsFormFrom(DEFAULTS), vendor_grace: '31' })).toThrow();
  });
});

describe('plan form', () => {
  const form = { name: 'Pheri Membership', price: '99', days: '30', perks: 'Order from your vendors\n\n  Pay in person  ', active: true };
  it('turns rupees into paise and perks into lines', () => {
    expect(toPlanPayload('buyer', form)).toEqual({
      role: 'buyer', name: 'Pheri Membership', price_paise: 9900, duration_days: 30, perks: ['Order from your vendors', 'Pay in person'],
    });
    expect(toPlanPayload('buyer', { ...form, price: '99.50' }).price_paise).toBe(9950);
  });
  it('rejects a price under ₹1', () => {
    expect(() => toPlanPayload('buyer', { ...form, price: '0.5' })).toThrow();
  });
  it('rejects a price that is not a number', () => {
    expect(() => toPlanPayload('buyer', { ...form, price: 'abc' })).toThrow();
  });
});

describe('free-until warning', () => {
  const on = (role: 'buyer' | 'vendor', free_until: string | null = null) => ({
    ...DEFAULTS, free_until, membership_required: { ...DEFAULTS.membership_required, [role]: true },
  });
  it('warns when a gate turns on with no free-until date', () => {
    expect(needsFreeUntilWarning(DEFAULTS, on('buyer'))).toBe(true);
    expect(needsFreeUntilWarning(DEFAULTS, on('vendor'))).toBe(true);
  });
  it('stays quiet with a free-until date or when the gate was already on', () => {
    expect(needsFreeUntilWarning(DEFAULTS, on('buyer', '2027-01-31'))).toBe(false);
    expect(needsFreeUntilWarning(on('buyer'), on('buyer'))).toBe(false);
  });
});

describe('owner-only pages', () => {
  it('field staff cannot open Members or Payments', () => {
    expect(canAccess('field_staff', '/members')).toBe(false);
    expect(canAccess('field_staff', '/payments')).toBe(false);
    expect(canAccess('owner', '/members')).toBe(true);
  });
});

describe('payments problems filter', () => {
  beforeEach(() => {
    rpc.mockReset();
  });
  it('asks for failed and mismatch payments and merges them newest first', async () => {
    rpc.mockImplementation((_n: string, a: { p_status: string }) =>
      Promise.resolve(a.p_status === 'failed' ? [{ id: 'f', created_at: '2026-12-01T00:00:00Z' }] : [{ id: 'm', created_at: '2026-12-02T00:00:00Z' }]),
    );
    const rows = await problemsPayments();
    expect(rpc).toHaveBeenCalledWith('admin_payments', { p_status: 'failed', p_limit: 200 });
    expect(rpc).toHaveBeenCalledWith('admin_payments', { p_status: 'mismatch', p_limit: 200 });
    expect(rows.map((r) => r.id)).toEqual(['m', 'f']);
  });
});

describe('Members page', () => {
  beforeEach(() => {
    rpc.mockReset();
  });
  it('lists members and gives days only with a note', async () => {
    rpc.mockImplementation((name: string) =>
      Promise.resolve(name === 'admin_members'
        ? [{ user_id: 'u1', name: 'Priya Kulkarni', role: 'buyer', status: 'never', ends_at: null, source: null }]
        : 'm1'),
    );
    const { default: MembersPage } = await import('../app/(panel)/members/page');
    render(<MembersPage />);
    expect(await screen.findByText('Priya Kulkarni')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Give days' }));
    fireEvent.change(screen.getByLabelText('Days'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Give' }));
    expect(await screen.findByText('Add a note so the team knows why.')).toBeTruthy();
    expect(rpc).not.toHaveBeenCalledWith('admin_grant_membership', expect.anything());
    fireEvent.change(screen.getByLabelText(/^Note/), { target: { value: 'pilot' } });
    fireEvent.click(screen.getByRole('button', { name: 'Give' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('admin_grant_membership', { p_user_id: 'u1', p_days: 30, p_note: 'pilot' }));
  });
});
