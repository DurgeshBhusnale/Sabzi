'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Card, Skeleton } from '../../../../components/ui';
import { useVendor } from '../../../../lib/vendor/session';

/** Google sign-in comes back here; supabase-js reads the session from the URL, then we route by account. */
export default function VendorAuthCallback() {
  const v = useVendor();
  const router = useRouter();
  useEffect(() => {
    if (v.loading) return;
    router.replace(v.gate === 'ok' ? '/vendor/today' : v.gate === 'needs_signup' || v.gate === 'needs_details' ? '/vendor/signup' : '/vendor/login');
  }, [v.loading, v.gate, router]);
  return (
    <main className="flex min-h-dvh items-center justify-center p-md">
      <Card className="w-full max-w-[360px]"><p className="mb-sm text-text-secondary">Signing you in…</p><Skeleton rows={2} /></Card>
    </main>
  );
}
