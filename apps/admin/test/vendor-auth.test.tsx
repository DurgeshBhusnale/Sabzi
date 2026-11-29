import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { vendorGate } from '../lib/vendor/session';
import { checkUpload } from '../lib/vendor/api';
import { LoginView, type LoginDeps } from '../components/vendor/LoginView';
import { SignupProfileForm } from '../components/vendor/SignupForms';

// Vendor web portal (2026-11-29): sign-in with Google or an email code, same account as the app.
afterEach(cleanup);
const acc = (o: Record<string, unknown> = {}) => ({ user_id: 'u1', role: 'vendor', name: 'Ramesh', has_phone: true, email: 'r@x.in', ...o }) as never;
const vendorRow = { user_id: 'u1', display_name: 'Ramesh Sabzi', status: 'verified' } as never;

describe('who gets into the portal', () => {
  it('routes each kind of account', () => {
    expect(vendorGate(false, null, null)).toBe('signed_out');
    expect(vendorGate(true, acc({ role: 'buyer' }), null)).toBe('buyer');
    expect(vendorGate(true, acc({ role: 'admin' }), null)).toBe('admin');
    expect(vendorGate(true, acc({ role: null }), null)).toBe('needs_signup');
    expect(vendorGate(true, acc({ name: null }), null)).toBe('needs_signup');
    expect(vendorGate(true, acc({ has_phone: false }), null)).toBe('needs_signup');
    expect(vendorGate(true, acc(), null)).toBe('needs_details');
    expect(vendorGate(true, acc(), vendorRow)).toBe('ok');
  });
});

const deps = (o: Partial<LoginDeps> = {}): LoginDeps => ({
  google: vi.fn(async () => undefined),
  sendCode: vi.fn(async () => undefined),
  verifyCode: vi.fn(async () => undefined),
  signOut: vi.fn(async () => undefined),
  ...o,
});

describe('vendor sign-in', () => {
  it('Google sign-in', async () => {
    const d = deps();
    render(<LoginView gate="signed_out" deps={d} />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));
    await waitFor(() => expect(d.google).toHaveBeenCalled());
  });
  it('email code: send then verify the 6 digits', async () => {
    const d = deps();
    render(<LoginView gate="signed_out" deps={d} />);
    fireEvent.click(screen.getByRole('button', { name: 'Use email instead' }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ramesh@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    await waitFor(() => expect(d.sendCode).toHaveBeenCalledWith('ramesh@example.com'));
    fireEvent.change(await screen.findByLabelText('6-digit code'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(d.verifyCode).toHaveBeenCalledWith('ramesh@example.com', '123456'));
  });
  it('a wrong email is caught before sending', async () => {
    const d = deps();
    render(<LoginView gate="signed_out" deps={d} />);
    fireEvent.click(screen.getByRole('button', { name: 'Use email instead' }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ramesh' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    expect(await screen.findByText('Enter a valid email')).toBeTruthy();
    expect(d.sendCode).not.toHaveBeenCalled();
  });
  it('a buyer account is told it is not a vendor account and can sign out', async () => {
    const d = deps();
    render(<LoginView gate="buyer" deps={d} />);
    expect(screen.getByText('This is a buyer account')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(d.signOut).toHaveBeenCalled());
  });
  it('a team account is sent to the admin sign-in', () => {
    render(<LoginView gate="admin" deps={deps()} />);
    expect(screen.getByRole('link', { name: 'Go to the admin sign-in' }).getAttribute('href')).toBe('/login');
  });
});

describe('vendor sign-up', () => {
  it('needs terms, a name and a 10-digit mobile number', async () => {
    const save = vi.fn(async () => undefined);
    render(<SignupProfileForm onSave={save} />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Please accept the terms to continue')).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/I agree/));
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Ramesh Pawar' } });
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '98765' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Enter a 10-digit mobile number')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(save).toHaveBeenCalledWith('Ramesh Pawar', '9876543210'));
  });
});

describe('uploads', () => {
  it('checks type and size like the storage buckets', () => {
    expect(checkUpload('item-images', { type: 'image/jpeg', size: 900_000 })).toBeNull();
    expect(checkUpload('item-images', { type: 'image/jpeg', size: 2_000_000 })).toBe('file_too_large');
    expect(checkUpload('pmc-docs', { type: 'application/pdf', size: 1_000_000 })).toBeNull();
    expect(checkUpload('vendor-photos', { type: 'application/pdf', size: 1000 })).toBe('file_type');
  });
});
