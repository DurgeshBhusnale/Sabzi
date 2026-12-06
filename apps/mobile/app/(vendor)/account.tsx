import { router } from 'expo-router';
import { useState } from 'react';
import { Screen, SkeletonBlock, TopAppBar } from '../../src/ui';
import { AccountView } from '../../src/features/vendor/AccountView';
import { setVendorToggles } from '../../src/features/vendor/api';
import { useInvalidateVendor, useMyVendor, useStats, useStopsWeek, vendorKeys } from '../../src/features/vendor/hooks';
import { useMembershipRow } from '../../src/features/membership/hooks';
import { statusLine } from '../../src/features/membership/logic';
import { en } from '../../src/i18n/en';

/** Vendor Account tab (spec §6.6), replaces V-14 Me. */
export default function VendorAccount() {
  const vendor = useMyVendor();
  const stats = useStats();
  const week = useStopsWeek();
  const invalidate = useInvalidateVendor();
  const membership = useMembershipRow();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stopsPerWeek = (week.data ?? []).reduce((n, w) => n + w.days.length, 0);
  return (
    <Screen header={<TopAppBar title={en.vendorHome.accountTitle} />} refreshing={vendor.isRefetching} onRefresh={() => invalidate(vendorKeys.me, vendorKeys.stats, vendorKeys.week)}>
      {vendor.isLoading ? (
        <SkeletonBlock kind="list" count={4} />
      ) : (
        <AccountView
          vendor={vendor.data}
          stats={stats.data}
          stopsPerWeek={stopsPerWeek}
          membershipLine={membership ? statusLine(membership, 'vendor') : null}
          toggleBusy={busy}
          toggleError={error}
          actions={{
            onQr: () => router.push('/vendor/qr'),
            onReviews: () => router.push('/vendor/reviews'),
            onInsights: () => router.push('/vendor/insights'),
            onEditShop: () => router.push('/vendor-setup/details'),
            onStops: () => router.push('/vendor/stops'),
            onProducts: () => router.navigate({ pathname: '/(vendor)/menu', params: { segment: 'products' } }),
            onMembership: () => router.push('/account/membership'),
            onNotifications: () => router.push('/account/notifications'),
            onSettings: () => router.push('/account/settings'),
            onHelp: () => router.push('/account/help'),
            onProfile: () => router.push('/account/profile'),
            onToggle: async (key, value) => {
              setBusy(true);
              setError(null);
              try {
                await setVendorToggles({ [key]: value });
                await invalidate(vendorKeys.me);
              } catch {
                setError(en.vendorHome.toggleFailed);
              } finally {
                setBusy(false);
              }
            },
          }}
        />
      )}
    </Screen>
  );
}
