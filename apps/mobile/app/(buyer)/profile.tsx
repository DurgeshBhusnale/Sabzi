import { router } from 'expo-router';
import { useState } from 'react';
import { Screen, TopAppBar } from '../../src/ui';
import { BuyerProfileView } from '../../src/features/account-shop/BuyerProfileView';
import { useMyOrders, useRateableVendors } from '../../src/features/account-shop/hooks';
import { useReorder } from '../../src/features/account-shop/useReorder';
import { SignOutDialog } from '../../src/features/account/SignOutDialog';
import { useSession } from '../../src/features/auth/session';
import { en } from '../../src/i18n/en';

/** Buyer Profile tab (spec §4.11, ref 07). The vendor's profile stays on /account/profile. */
export default function BuyerProfile() {
  const { account } = useSession();
  const orders = useMyOrders();
  const re = useReorder();
  const [signOut, setSignOut] = useState(false);
  const recent = (orders.data ?? []).slice(0, 2);
  const rateable = useRateableVendors(recent.filter((o) => o.status === 'delivered').map((o) => o.vendor_id));
  if (!account) return null;
  return (
    <Screen header={<TopAppBar title={en.profile.title} />} refreshing={orders.isRefetching} onRefresh={() => orders.refetch()}>
      <BuyerProfileView
        name={account.name ?? ''}
        phoneLast4={account.phone_last4}
        orders={orders.data}
        ordersLoading={orders.isLoading}
        ordersError={orders.isError}
        rateable={rateable}
        reorderBusyId={re.busyId}
        reorderNoticeFor={re.noticeFor}
        handlers={{
          onEditAccount: () => router.push('/account/profile'),
          onAddresses: () => router.push('/buyer/addresses'),
          onFollowing: () => router.push('/buyer/following'),
          onNotifications: () => router.push('/buyer/notifications'),
          onSeeAllOrders: () => router.navigate('/(buyer)/orders'),
          onShop: () => router.navigate('/(buyer)/home'),
          onSettings: () => router.push('/account/settings'),
          onHelp: () => router.push('/account/help'),
          onSignOut: () => setSignOut(true),
          onRetryOrders: () => void orders.refetch(),
          onOpen: (o) => router.push({ pathname: '/buyer/orders/[id]', params: { id: o.id } }),
          onCancel: (o) => router.push({ pathname: '/buyer/orders/[id]', params: { id: o.id } }),
          onReorder: (o) => void re.reorder(o),
          onRate: (o) => router.push({ pathname: '/buyer/review', params: { vendorId: o.vendor_id, name: o.vendor_name } }),
        }}
      />
      <SignOutDialog visible={signOut} onClose={() => setSignOut(false)} />
      {re.dialog}
    </Screen>
  );
}
