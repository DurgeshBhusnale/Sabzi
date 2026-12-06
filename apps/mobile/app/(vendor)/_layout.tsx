import { Redirect, Tabs, router } from 'expo-router';
import { Linking, View } from 'react-native';
import { ClipboardList, House, Store, UserRound } from 'lucide-react-native';
import { openOrdersForStop, SUPPORT_PHONE, toIstDate } from '@sabzi/shared';
import { useSession } from '../../src/features/auth/session';
import { TypeModeScope } from '../../src/theme/ThemeProvider';
import type { NavItem } from '../../src/ui/BottomNav';
import { Screen, SkeletonBlock } from '../../src/ui';
import { BottomInsetContext } from '../../src/ui/Screen';
import { LiveBar } from '../../src/features/vendor/LiveBar';
import { NewOrderAlert } from '../../src/features/vendor-orders/NewOrderAlert';
import { useQuery } from '@tanstack/react-query';
import { ArriveSheet } from '../../src/features/vendor/ArriveSheet';
import { VendorShellProvider, useVendorShell } from '../../src/features/vendor/VendorShell';
import { useInvalidateVendor, useMyVendor, useStopsToday, useTodayMenu, vendorKeys } from '../../src/features/vendor/hooks';
import { currentStop } from '../../src/features/vendor/arrival';
import { arrive, eventOpenCount, undoStopEvent } from '../../src/features/vendor/api';
import { currentPosition, locationPermission, openAppSettings, requestLocationPermission } from '../../src/lib/permissions';
import { VendorTabBar } from '../../src/features/vendor-orders/VendorTabBar';
import { useVendorOrders } from '../../src/features/vendor-orders/hooks';
import { newOrderCount } from '../../src/features/vendor-orders/UnmarkedOrdersCard';
import { SystemScreen } from '../../src/features/system/SystemScreen';
import { useOffline } from '../../src/lib/offline/OfflineProvider';
import { en } from '../../src/i18n/en';
import { useSuperProps } from '../../src/features/system/AnalyticsBridge';

/** Vendor revamp (spec §6.1): Home · Orders · Menu · Account. Stops moved to Home's route and Account. */
const TABS: NavItem[] = [
  { key: 'home', label: en.vendorHome.tabs.home, icon: House },
  { key: 'orders', label: en.vendorHome.tabs.orders, icon: ClipboardList },
  { key: 'menu', label: en.vendorHome.tabs.menu, icon: Store },
  { key: 'account', label: en.vendorHome.tabs.account, icon: UserRound },
];

/** Live bar while at a gate (spec §6.3), then the tabs. Orders badge = new orders to answer; Menu shows 1 until today's menu is live. */
function TabBar(props: Omit<Parameters<typeof VendorTabBar>[0], 'items' | 'badges'>) {
  const orders = useVendorOrders({ refetchInterval: 60_000 });
  const stops = useStopsToday();
  const menu = useTodayMenu();
  const vendor = useMyVendor();
  const live = currentStop(stops.data ?? []);
  const opens = useQuery({ queryKey: ['vendor', 'opens', live?.arrivalEventId], queryFn: () => eventOpenCount(live!.arrivalEventId!), enabled: !!live?.arrivalEventId, refetchInterval: 30_000 });
  const menuMissing = vendor.data?.status === 'verified' && menu.isSuccess && !(menu.data?.publishedAt && menu.data.lines.length);
  return (
    <View>
      {live ? <LiveBar stop={live} opens={opens.data ?? 0} toHandOver={openOrdersForStop(orders.data ?? [], live.stopId, toIstDate())} onOpen={() => router.push('/vendor/live')} /> : null}
      <VendorTabBar {...props} items={TABS} badges={{ orders: newOrderCount(orders.data), menu: menuMissing ? 1 : 0 }} />
    </View>
  );
}

/** Every vendor event carries the vendor id and verification status. */
function VendorAnalytics() {
  const vendor = useMyVendor();
  useSuperProps({ vendor_id: vendor.data?.user_id ?? null, vendor_status: vendor.data?.status ?? null, vehicle: vendor.data?.vehicle ?? null });
  return null;
}

/** In-app alert for a new order while the app is open (spec §6.4). */
function OrderAlertLayer() {
  const orders = useVendorOrders({ refetchInterval: 60_000 });
  return <NewOrderAlert orders={orders.data} onView={(id) => router.push({ pathname: '/vendor/order/[id]', params: { id } })} />;
}

function ArriveLayer() {
  const { arriveOpen, arriveStopId, closeArrive } = useVendorShell();
  const stops = useStopsToday();
  const invalidate = useInvalidateVendor();
  const offline = useOffline();
  return (
    <>
      <ArriveSheet
        visible={arriveOpen}
        stops={stops.data ?? []}
        preferStopId={arriveStopId}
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
              <Tabs.Screen name="home" />
              <Tabs.Screen name="orders" />
              <Tabs.Screen name="menu" />
              <Tabs.Screen name="account" />
              {/* Old tabs (before 2026-12-06) redirect, so saved links and pushes still land. */}
              <Tabs.Screen name="today" options={{ href: null }} />
              <Tabs.Screen name="stops" options={{ href: null }} />
              <Tabs.Screen name="me" options={{ href: null }} />
            </Tabs>
          </BottomInsetContext.Provider>
          <ArriveLayer />
          <OrderAlertLayer />
        </View>
      </VendorShellProvider>
    </TypeModeScope>
  );
}
