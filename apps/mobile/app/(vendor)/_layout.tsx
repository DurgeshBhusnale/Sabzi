import { Redirect, Tabs, router, usePathname } from 'expo-router';
import { Linking, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CalendarCheck, ClipboardList, MapPinned, User } from 'lucide-react-native';
import { SUPPORT_PHONE } from '@sabzi/shared';
import { useSession } from '../../src/features/auth/session';
import { TypeModeScope, useTheme } from '../../src/theme/ThemeProvider';
import type { NavItem } from '../../src/ui/BottomNav';
import { Screen, SkeletonBlock } from '../../src/ui';
import { BottomInsetContext } from '../../src/ui/Screen';
import { ArriveFab, showArriveFab } from '../../src/features/vendor/ArriveFab';
import { ArriveSheet } from '../../src/features/vendor/ArriveSheet';
import { VendorShellProvider, useVendorShell } from '../../src/features/vendor/VendorShell';
import { useInvalidateVendor, useMyVendor, useStopsToday, useTodayMenu, vendorKeys } from '../../src/features/vendor/hooks';
import { currentStop } from '../../src/features/vendor/arrival';
import { arrive, undoStopEvent } from '../../src/features/vendor/api';
import { currentPosition, locationPermission, openAppSettings, requestLocationPermission } from '../../src/lib/permissions';
import { VendorTabBar } from '../../src/features/vendor-orders/VendorTabBar';
import { useVendorOrders } from '../../src/features/vendor-orders/hooks';
import { newOrderCount } from '../../src/features/vendor-orders/UnmarkedOrdersCard';
import { SystemScreen } from '../../src/features/system/SystemScreen';
import { useOffline } from '../../src/lib/offline/OfflineProvider';
import { en } from '../../src/i18n/en';
import { useSuperProps } from '../../src/features/system/AnalyticsBridge';

const TABS: NavItem[] = [
  { key: 'today', label: en.nav.vendorTabs.today, icon: CalendarCheck },
  { key: 'stops', label: en.nav.vendorTabs.stops, icon: MapPinned },
  { key: 'orders', label: en.vendorOrders.tab, icon: ClipboardList },
  { key: 'me', label: en.nav.vendorTabs.me, icon: User },
];

/** Orders tab badge: new orders waiting for an answer. */
function TabBar(props: Omit<Parameters<typeof VendorTabBar>[0], 'items' | 'badges'>) {
  const orders = useVendorOrders({ refetchInterval: 60_000 });
  return <VendorTabBar {...props} items={TABS} badges={{ orders: newOrderCount(orders.data) }} />;
}

/** Every vendor event carries the vendor id and verification status. */
function VendorAnalytics() {
  const vendor = useMyVendor();
  useSuperProps({ vendor_id: vendor.data?.user_id ?? null, vendor_status: vendor.data?.status ?? null, vehicle: vendor.data?.vehicle ?? null });
  return null;
}

function ArriveLayer() {
  const path = usePathname();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { arriveOpen, openArrive, closeArrive } = useVendorShell();
  const vendor = useMyVendor();
  const stops = useStopsToday();
  const menu = useTodayMenu();
  const invalidate = useInvalidateVendor();
  const offline = useOffline();
  const verified = vendor.data?.status === 'verified';
  const live = currentStop(stops.data ?? []);
  const showFab = showArriveFab(path, !!live, !!menu.data?.publishedAt);
  return (
    <>
      {showFab ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: t.layout.bottomNav + insets.bottom }}>
          <ArriveFab onPress={openArrive} disabled={!verified} />
        </View>
      ) : null}
      <ArriveSheet
        visible={arriveOpen}
        stops={stops.data ?? []}
        onClose={closeArrive}
        deps={{
          locationAllowed: async () => (await locationPermission()) === 'granted' || (await requestLocationPermission()) === 'granted',
          getPosition: () => currentPosition(),
          isOnline: () => offline.online,
          send: async (s, pos) => {
            const r = await offline.runOrQueue('vendor_arrive', { gate_id: s.gateId, pos }, 'arrival', (cid) => arrive(s.gateId, pos, cid));
            return r.queued ? { queued: true as const } : r.result;
          },
          undo: (id) => undoStopEvent(id),
          openSettings: openAppSettings,
          onDone: () => {
            closeArrive();
            invalidate(vendorKeys.stops, vendorKeys.stats);
            router.push('/vendor/live');
          },
        }}
      />
    </>
  );
}

/** TECH-06: a crash in one tab shows a retry screen, not a blank app. */
export { ReportingErrorBoundary as ErrorBoundary } from '../../src/features/system/AppErrorBoundary';

export default function VendorLayout() {
  const { status, step } = useSession();
  const vendor = useMyVendor();
  // index decides between welcome and sign-in (TECH-02, TECH-13)
  if (status === 'signedOut') return <Redirect href="/" />;
  if (status === 'signedIn' && step !== 'vendor') return <Redirect href="/" />;
  if (vendor.isLoading) return <Screen><SkeletonBlock kind="vendorCard" count={3} /></Screen>;
  if (vendor.isSuccess && !vendor.data) return <Redirect href="/vendor-setup/details" />;
  if (vendor.data?.status === 'suspended') {
    return (
      <SystemScreen illustration="lock" title={en.vendor.suspendedTitle} actionLabel={en.common.callSupport} onAction={() => Linking.openURL(`tel:${SUPPORT_PHONE}`)} testID="x15" />
    );
  }
  if (vendor.data?.status === 'verified' && !vendor.data.verified_seen_at) return <Redirect href="/vendor-setup/status" />;
  return (
    <TypeModeScope mode="vendor">
      <VendorShellProvider>
        <VendorAnalytics />
        <View style={{ flex: 1 }}>
          <BottomInsetContext.Provider value={false}>
            <Tabs tabBar={(p) => <TabBar {...p} />} screenOptions={{ headerShown: false }}>
              <Tabs.Screen name="today" />
              <Tabs.Screen name="stops" />
              <Tabs.Screen name="orders" />
              {/* Old request flow: no longer linked; the orchestrator removes it after all lanes merge. */}
              <Tabs.Screen name="requests" options={{ href: null }} />
              <Tabs.Screen name="me" />
            </Tabs>
          </BottomInsetContext.Provider>
          <ArriveLayer />
        </View>
      </VendorShellProvider>
    </TypeModeScope>
  );
}
