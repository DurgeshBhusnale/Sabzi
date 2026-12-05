'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Card, Skeleton } from '../../../../components/ui';
import { useVendor } from '../../../../lib/vendor/session';
import { track } from '../../../../lib/analytics';

/** Google sign-in comes back here; supabase-js reads the session from the URL, then we route by account. */
export default function VendorAuthCallback() {
  const v = useVendor();
  const router = useRouter();
  useEffect(() => {
    if (v.loading) return;
    track(v.gate === 'signed_out' ? 'sign_in_failed' : 'signed_in', v.gate === 'signed_out' ? { method: 'google', step: 'callback', reason_code: 'no_session' } : { method: 'google', gate: v.gate });
    router.replace(v.gate === 'ok' ? '/vendor/today' : v.gate === 'needs_signup' || v.gate === 'needs_details' ? '/vendor/signup' : '/vendor/login');
  }, [v.loading, v.gate, router]);
  return (
    <main className="flex min-h-dvh items-center justify-center p-md">
      <Card className="w-full max-w-[360px]"><p className="mb-sm text-text-secondary">Signing you in…</p><Skeleton rows={2} /></Card>
    </main>
  );
}
