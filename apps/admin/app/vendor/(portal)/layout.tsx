'use client';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { toAnswerCount } from '@sabzi/shared/vendorOrders';
import { Skeleton } from '../../../components/ui';
import { PortalSidebar } from '../../../components/vendor/PortalSidebar';
import { useVendor } from '../../../lib/vendor/session';
import { useVendorOrders, VendorOrdersProvider } from '../../../lib/vendor/ordersStore';
import { alertNewOrders } from '../../../lib/vendor/alerts';

function Shell({ children }: { children: ReactNode }) {
  const v = useVendor();
  const o = useVendorOrders();
  const pathname = usePathname();
  const vendor = v.vendor!;
  return (
    <div className="flex min-h-dvh bg-bg">
      <PortalSidebar pathname={pathname} vendorName={vendor.display_name} status={vendor.status} rating={null} newOrders={o.orders ? toAnswerCount(o.orders) : 0} onSignOut={v.signOut} />
      <main className="min-w-0 flex-1 px-xl py-xl print:p-0">{children}</main>
    </div>
  );
}

/** Portal pages need a signed-in vendor with business details; everyone else goes to sign-in or sign-up. */
export default function PortalLayout({ children }: { children: ReactNode }) {
  const v = useVendor();
  const router = useRouter();
  useEffect(() => {
    if (v.loading) return;
    if (v.gate === 'signed_out' || v.gate === 'buyer' || v.gate === 'admin') router.replace('/vendor/login');
    else if (v.gate === 'needs_signup' || v.gate === 'needs_details') router.replace('/vendor/signup');
  }, [v.loading, v.gate, router]);
  if (v.loading || v.gate !== 'ok') return <div className="p-xl"><Skeleton rows={6} /></div>;
  return (
    <VendorOrdersProvider onNew={alertNewOrders}>
      <Shell>{children}</Shell>
    </VendorOrdersProvider>
  );
}
