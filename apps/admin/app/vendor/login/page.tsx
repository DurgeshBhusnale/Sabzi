'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Skeleton } from '../../../components/ui';
import { LoginView } from '../../../components/vendor/LoginView';
import { googleSignIn, sendEmailCode, verifyEmailCode } from '../../../lib/vendor/api';
import { useVendor } from '../../../lib/vendor/session';

export default function VendorLogin() {
  const v = useVendor();
  const router = useRouter();
  useEffect(() => {
    if (v.loading) return;
    if (v.gate === 'ok') router.replace('/vendor/today');
    else if (v.gate === 'needs_signup' || v.gate === 'needs_details') router.replace('/vendor/signup');
  }, [v.loading, v.gate, router]);
  if (v.loading) return <div className="p-xl"><Skeleton rows={4} /></div>;
  return (
    <LoginView
      gate={v.gate}
      deps={{
        google: () => googleSignIn(),
        sendCode: sendEmailCode,
        verifyCode: async (email, code) => {
          await verifyEmailCode(email, code);
          await v.reload();
        },
        signOut: v.signOut,
      }}
    />
  );
}
