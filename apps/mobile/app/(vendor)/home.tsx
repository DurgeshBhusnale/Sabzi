import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Linking, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { membershipBanner, SUPPORT_PHONE, toIstDate, unmarkedCount } from '@sabzi/shared';
import { useTheme } from '../../src/theme/ThemeProvider';
import { Banner, IllustrationImage, Screen, Snackbar } from '../../src/ui';
import { en } from '../../src/i18n/en';
import { HomeView } from '../../src/features/vendor/HomeView';
import { attentionItems, type AttentionKey } from '../../src/features/vendor/homeLogic';
import { useTakingOrders } from '../../src/features/vendor/TakingOrders';
import { useVendorShell } from '../../src/features/vendor/VendorShell';
import { PendingActionsChip } from '../../src/features/system/PendingActions';
import { NetworkBanner } from '../../src/features/system/NetworkBanner';
import { NotificationsBlockedBanner } from '../../src/features/notifications/BlockedBanner';
import { MyMembershipBanner } from '../../src/features/membership/MembershipBanner';
import { useMembershipStatus } from '../../src/features/membership/hooks';
import { newOrderCount, UnmarkedOrdersCard } from '../../src/features/vendor-orders/UnmarkedOrdersCard';
import { SkipStopDialog } from '../../src/features/vendor-orders/SkipStopDialog';
import { useInvalidateVendorOrders, useVendorOrders } from '../../src/features/vendor-orders/hooks';
import { useInvalidateVendor, useMyVendor, useStats, useStopsToday, useTodayMenu, vendorKeys } from '../../src/features/vendor/hooks';
import { currentStop, type TodayStop } from '../../src/features/vendor/arrival';
import { eventOpenCount, skipStop, unskipStop } from '../../src/features/vendor/api';
import { orderKeys } from '../../src/features/orders/api';
import { notificationPermission } from '../../src/lib/permissions';
import { useOffline } from '../../src/lib/offline/OfflineProvider';
import { useLocalFlag } from '../../src/lib/localFlag';
import { AppErrorException } from '../../src/lib/errors';
import { WhatsNewSheet } from '../../src/features/vendor/WhatsNewSheet';

const HIDE_AMOUNTS_KEY = 'pheri.vendor.hideAmounts';

/** Vendor Home (spec §6.2): replaces V-04 Today. */
export default function VendorHome() {
  const t = useTheme();
  const vendor = useMyVendor();
  const menu = useTodayMenu();
  const stops = useStopsToday();
  const stats = useStats();
  const invalidate = useInvalidateVendor();
  const invalidateOrders = useInvalidateVendorOrders();
  const orders = useVendorOrders({ refetchInterval: 120_000 });
  const offline = useOffline();
  const membership = useMembershipStatus();
  const perm = useQuery({ queryKey: ['perm', 'notifications'], queryFn: notificationPermission, staleTime: 60_000 });
  const taking = useTakingOrders();
  const { openArrive } = useVendorShell();
  const [hide, setHide] = useLocalFlag(HIDE_AMOUNTS_KEY);
  const [skipFor, setSkipFor] = useState<TodayStop | null>(null);
  const [toast, setToast] = useState<{ message: string; kind: 'success' | 'error'; stopId?: string } | null>(null);

  const live = currentStop(stops.data ?? []);
  const opens = useQuery({ queryKey: ['vendor', 'opens', live?.arrivalEventId], queryFn: () => eventOpenCount(live!.arrivalEventId!), enabled: !!live?.arrivalEventId, refetchInterval: 30_000 });

  // "Menu published" moment after publishing (kept from V-04).
  const { published } = useLocalSearchParams<{ published?: string }>();
  const [dismissed, setDismissed] = useState<string | null>(null);
  const publishedToast = published && dismissed !== published ? en.vendor.liveFor(Number(published)) : null;
  useEffect(() => {
    if (!published) return;
    const id = setTimeout(() => setDismissed(published), 4000);
    return () => clearTimeout(id);
  }, [published]);

  const now = new Date();
  const verified = vendor.data?.status === 'verified';
  const unmarked = orders.data ? unmarkedCount(orders.data, now) : 0;
  const nodes: Record<AttentionKey, ReactNode> = {
    not_verified: <Banner kind="info" reveal={false} message={en.vendor.notVerifiedBanner} actionLabel={en.vendor.call} onAction={() => Linking.openURL(`tel:${SUPPORT_PHONE}`)} testID="not-verified" />,
    offline: <NetworkBanner dataUpdatedAt={menu.dataUpdatedAt || undefined} />,
    pending_actions: <PendingActionsChip />,
    unmarked: <UnmarkedOrdersCard orders={orders.data} onOpen={() => router.push({ pathname: '/(vendor)/orders', params: { tab: 'handover' } })} />,
    orders_paused: <Banner kind="pending" reveal={false} message={en.vendorItems.pausedBanner} actionLabel={en.vendorItems.resume} onAction={() => taking.request(true)} testID="orders-paused" />,
    membership: <MyMembershipBanner role="vendor" />,
    notifications_blocked: <NotificationsBlockedBanner role="vendor" />,
  };
  const attention = attentionItems({
    not_verified: !!vendor.data && !verified,
    offline: !offline.online || offline.weak,
    pending_actions: offline.pending.length > 0,
    unmarked: unmarked > 0,
    orders_paused: taking.paused === true,
    membership: !!membership.data && membershipBanner(membership.data, now) !== 'none',
    notifications_blocked: perm.data === 'denied',
  }).map((key) => ({ key, node: nodes[key] }));

  const refresh = () => invalidate(vendorKeys.today, vendorKeys.stops, vendorKeys.stats, vendorKeys.me, orderKeys.vendor);

  return (
    <Screen refreshing={menu.isRefetching || stops.isRefetching} onRefresh={refresh}>
      <HomeView
        vendor={vendor.data}
        menu={menu.data}
        stops={stops.data}
        stats={stats.data}
        orders={orders.data}
        loading={menu.isLoading || stops.isLoading}
        now={now}
        openCount={opens.data ?? 0}
        newOrders={newOrderCount(orders.data)}
        hideAmounts={hide === true}
        paused={taking.paused === true}
        pauseBusy={taking.busy}
        pauseError={taking.error}
        attention={attention}
        actions={{
          onSetMenu: () => router.navigate('/(vendor)/menu'),
          onEditMenu: () => router.push('/(vendor)/menu'),
          onAddPhoto: () => router.push('/vendor/photo'),
          onOpenLive: () => router.push('/vendor/live'),
          onSendDeal: () => router.push('/vendor/deal'),
          onOrders: () => router.push('/(vendor)/orders'),
          onArrive: (s) => openArrive(s.stopId),
          onStopMenu: async (s) => {
            if (!s.skipped) {
              setSkipFor(s);
              return;
            }
            try {
              await unskipStop(s.stopId);
              await invalidate(vendorKeys.stops);
            } catch (e) {
              setToast({ kind: 'error', message: e instanceof AppErrorException ? e.message : en.errors.unknown });
            }
          },
          onWeek: () => router.push('/vendor/stops'),
          onInsights: () => router.push('/vendor/insights'),
          onShareQr: () => router.push('/vendor/qr'),
          onTogglePause: () => taking.request(taking.paused === true),
          onToggleHide: () => setHide(!(hide === true)),
        }}
      />
      {toast ? (
        <Snackbar
          kind={toast.kind}
          message={toast.message}
          actionLabel={toast.stopId ? en.vendor.undo : undefined}
          onAction={
            toast.stopId
              ? async () => {
                  const id = toast.stopId!;
                  setToast(null);
                  await unskipStop(id).catch(() => undefined);
                  await invalidate(vendorKeys.stops);
                }
              : undefined
          }
          undoSeconds={toast.stopId ? 5 : 6}
          onTimeout={() => setToast(null)}
        />
      ) : null}
      {publishedToast ? (
        <View style={{ alignItems: 'center', gap: t.spacing.sm }} testID="menu-published">
          <IllustrationImage art="menuPublished" size={160} />
          <View style={{ alignSelf: 'stretch' }}>
            <Snackbar kind="success" message={publishedToast} />
          </View>
        </View>
      ) : null}
      {taking.dialog}
      <SkipStopDialog
        stop={skipFor}
        orders={orders.data}
        date={toIstDate(now)}
        onCancel={() => setSkipFor(null)}
        onConfirm={async () => {
          const s = skipFor!;
          setSkipFor(null);
          try {
            const r = await skipStop(s.stopId);
            setToast({ kind: 'success', message: en.vendorHome.skipped(r.followers), stopId: s.stopId });
            await Promise.all([invalidate(vendorKeys.stops), invalidateOrders()]);
          } catch (e) {
            setToast({ kind: 'error', message: e instanceof AppErrorException ? e.message : en.errors.unknown });
          }
        }}
      />
      <WhatsNewSheet />
    </Screen>
  );
}

