'use client';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { APP_NAME } from '@sabzi/shared/constants';
import { emailSchema } from '@sabzi/shared/schemas';
import { Button, Card, Field, Input } from '../ui';
import { friendly } from '../../lib/vendor/strings';
import type { VendorGate } from '../../lib/vendor/session';

export type LoginDeps = {
  google: () => Promise<void>;
  sendCode: (email: string) => Promise<void>;
  verifyCode: (email: string, code: string) => Promise<void>;
  signOut: () => Promise<void>;
};

/** Vendor portal sign-in: Google or a 6-digit email code (same as the vendor app). */
export function LoginView({ gate, deps }: { gate: VendorGate; deps: LoginDeps }) {
  const [mode, setMode] = useState<'choose' | 'email' | 'code'>('choose');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  };
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (!emailSchema.safeParse(email.trim()).success) return setError('Enter a valid email');
    void run(async () => {
      await deps.sendCode(email.trim());
      setMode('code');
    });
  };
  const verify = (e: FormEvent) => {
    e.preventDefault();
    void run(() => deps.verifyCode(email.trim(), code));
  };

  const wrong = gate === 'buyer' || gate === 'admin';
  return (
    <main className="flex min-h-dvh items-center justify-center p-md" style={{ background: 'linear-gradient(rgba(15,61,42,.88),rgba(15,61,42,.88)), url(/images/photos/cta-band-texture.jpg) center/cover' }}>
      <Card className="flex w-full max-w-[400px] flex-col gap-lg rounded-[16px] p-xxl shadow-[0_24px_48px_-12px_rgba(0,0,0,.4)]">
        <span className="flex items-center gap-xs font-heading text-xl">
          <img src="/images/brand/app-icon.png" alt="" width={28} height={28} className="rounded-[8px]" />
          {`${APP_NAME} for vendors`}
        </span>
        {wrong ? (
          <div className="flex flex-col gap-md">
            <h1 className="font-heading text-[28px] leading-[32px]">{gate === 'buyer' ? 'This is a buyer account' : 'This is a team account'}</h1>
            <p className="text-sm text-text-secondary">
              {gate === 'buyer' ? 'Vendors sign in with their vendor account. One account is either a buyer or a vendor.' : `Team members use the ${APP_NAME} admin console.`}
            </p>
            {gate === 'admin' ? <Link className="font-semibold text-accent" href="/login">Go to the admin sign-in</Link> : null}
            <Button variant="secondary" onClick={() => run(deps.signOut)}>Sign out</Button>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-[6px]">
              <h1 className="font-heading text-[28px] leading-[32px]">{mode === 'code' ? 'Check your email' : 'Sign in to your shop'}</h1>
              <p className="text-[13px] text-text-secondary">
                {mode === 'code' ? `We sent a 6-digit code to ${email.trim()}.` : 'Use the same account as your Pheri vendor app. New vendors can sign up here too.'}
              </p>
            </div>
            {mode === 'choose' ? (
              <div className="flex flex-col gap-sm">
                <Button className="min-h-12" loading={busy} onClick={() => run(deps.google)}>Continue with Google</Button>
                <Button variant="secondary" className="min-h-12" onClick={() => setMode('email')}>Use email instead</Button>
              </div>
            ) : mode === 'email' ? (
              <form onSubmit={send} noValidate className="flex flex-col gap-md" aria-label="Email sign-in">
                <Field label="Email"><Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
                <Button type="submit" loading={busy} className="min-h-12">Send code</Button>
                <Button type="button" variant="tertiary" onClick={() => setMode('choose')}>Back</Button>
              </form>
            ) : (
              <form onSubmit={verify} className="flex flex-col gap-md" aria-label="Enter code">
                <Field label="6-digit code"><Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></Field>
                <Button type="submit" loading={busy} disabled={code.length !== 6} className="min-h-12">Sign in</Button>
                <Button type="button" variant="tertiary" onClick={() => run(() => deps.sendCode(email.trim()))}>Send a new code</Button>
              </form>
            )}
            {error ? <p role="alert" className="text-sm text-error">{error}</p> : null}
            <p className="text-xs text-text-muted">
              By continuing you agree to the <Link className="underline" href="/terms">terms</Link> and <Link className="underline" href="/privacy">privacy policy</Link>.
            </p>
          </>
        )}
      </Card>
    </main>
  );
}
