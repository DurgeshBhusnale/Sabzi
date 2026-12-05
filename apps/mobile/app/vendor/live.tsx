import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { canMarkDelivery, formatIstTime } from '@sabzi/shared';
import { useTheme } from '../../src/theme/ThemeProvider';
import { BottomSheet, Button, EmptyState, Eyebrow, Screen, SectionHeader, Snackbar, Text, TopAppBar } from '../../src/ui';
import { DeliveryList } from '../../src/features/vendor-orders/DeliveryList';
import { useInvalidateVendorOrders, useVendorOrders } from '../../src/features/vendor-orders/hooks';
import { visitForStop } from '../../src/features/vendor-orders/logic';
import { markOrderDelivery } from '../../src/features/orders/api';
import { SoldOutList } from '../../src/features/vendor/SoldOutList';
import { currentStop } from '../../src/features/vendor/arrival';
import { eventOpenCount, leavingSoon, left } from '../../src/features/vendor/api';
import { useInvalidateVendor, useSoldOut, useStopsToday, useTodayMenu, vendorKeys } from '../../src/features/vendor/hooks';
import { en } from '../../src/i18n/en';
import { useOffline } from '../../src/lib/offline/OfflineProvider';
import { track } from '../../src/lib/analytics';

/**
 * V-09: live banner, leaving soon / I've left, quick sold-out list, live open count.
 * After Leaving soon or I've left, "Hand over these orders?" lists this stop's accepted orders for today
 * (Delivered / Not delivered). The same list stays reachable from the screen and from Orders → Confirmed.
 */
export default function AtTheStop() {
  const t = useTheme();
  const stops = useStopsToday();
  const menu = useTodayMenu();
  const sold = useSoldOut();
  const invalidate = useInvalidateVendor();
  const offline = useOffline();
  const live = currentStop(stops.data ?? []);
  const opens = useQuery({ queryKey: ['vendor', 'opens', live?.arrivalEventId], queryFn: () => eventOpenCount(live!.arrivalEventId!), enabled: !!live?.arrivalEventId, refetchInterval: 15_000 });
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState<'leaving' | 'left' | null>(null);
  const all = useVendorOrders();
  const invalidateOrders = useInvalidateVendorOrders();
  const [handOver, setHandOver] = useState<null | 'leaving' | 'left'>(null);
  const orders = live && all.data ? visitForStop(all.data, live.stopId) : [];
  const deliverable = orders.length > 0 && canMarkDelivery(orders[0]!.slot_start);
  const pending = orders.filter((o) => o.status === 'confirmed').length;
  const closeHandOver = () => {
    const after = handOver;
    setHandOver(null);
    if (after === 'left') router.replace('/(vendor)/today');
  };

  if (!live) {
    return (
      <Screen header={<TopAppBar onBack={() => router.back()} />}>
        <EmptyState title={en.vendor.todaysStops} body={en.vendor.noStopsToday} actionLabel={en.common.goHome} onAction={() => router.replace('/(vendor)/today')} />
      </Screen>
    );
  }
  return (
    <Screen
      tone="forest"
      header={<TopAppBar tone="forest" compact onBack={() => router.back()} />}
      footer={
        <View style={{ gap: t.spacing.sm }}>
          <View>
            <Button
              size="xl"
              variant="secondary"
              label={live.leavingAt ? en.vendor.toldLeaving : en.vendor.leaving10}
              disabled={!!live.leavingAt}
              loading={busy === 'leaving'}
              testID="leaving-soon"
              onPress={async () => {
                setBusy('leaving');
                try {
                  const r = await offline.runOrQueue('vendor_leaving_soon', { gate_id: live.gateId }, 'leaving', (cid) => leavingSoon(live.gateId, cid));
                  track('vendor_leaving_soon', { stop_id: live.stopId, queued: r.queued, followers: live.followers, pending_orders: pending });
                  setToast(r.queued ? en.system.queuedAction : en.vendor.toldLeavingSnack(live.followers));
                  await invalidate(vendorKeys.stops);
                  if (pending) setHandOver('leaving');
                } finally {
                  setBusy(null);
                }
              }}
            />
          </View>
          <View>
            <Button
              size="xl"
              label={en.vendor.iveLeft}
              loading={busy === 'left'}
              testID="ive-left"
              onPress={async () => {
                setBusy('left');
                try {
                  const r = await offline.runOrQueue('vendor_left', { gate_id: live.gateId }, 'left', (cid) => left(live.gateId, cid));
                  // Minutes at the gate tell us how long a stop really takes.
                  const minutes = live.arrivedAt ? Math.round((Date.now() - Date.parse(live.arrivedAt)) / 60_000) : null;
                  track('vendor_left', { stop_id: live.stopId, queued: r.queued, minutes_at_stop: minutes, pending_orders: pending });
                  await invalidate(vendorKeys.stops);
                  if (pending) setHandOver('left');
                  else router.replace('/(vendor)/today');
                } finally {
                  setBusy(null);
                }
              }}
            />
          </View>
        </View>
      }
      hero={
        <View style={{ gap: t.spacing.sm }} testID="live-mode">
          <Eyebrow live onDark>{en.vendor.live}</Eyebrow>
          <Text variant="h1" color="onForest">{`${en.vendor.youreAt(live.societyName, live.gateName)} ${en.vendor.sinceTime(formatIstTime(live.arrivedAt!))}`}</Text>
          <Text variant="bodySmall" color="onForestMuted">{en.vendor.openedAlert(opens.data ?? 0)}</Text>
        </View>
      }
    >
      {toast ? <Snackbar kind="success" message={toast} /> : null}
      {orders.length ? (
        <View style={{ gap: t.spacing.xs }} testID="live-orders">
          <SectionHeader title={en.vendorOrders.ordersTitle} />
          <Button size="xl" variant={pending ? 'primary' : 'secondary'} label={en.vendorOrders.handOverOpen(pending)} onPress={() => setHandOver('leaving')} testID="open-hand-over" />
        </View>
      ) : null}
      <SectionHeader title={en.vendor.soldOutQ} />
      {menu.data ? <SoldOutList menu={menu.data} onToggle={(itemId, soldOut) => sold.mutate({ itemId, soldOut })} /> : null}
      <Button label={en.vendor.eveningDealLink} variant="tertiary" onPress={() => router.push('/vendor/deal')} testID="live-deal-link" />
      <BottomSheet visible={!!handOver && orders.length > 0} onClose={closeHandOver} title={en.vendorOrders.handOverTitle} testID="hand-over-sheet"
        footer={<Button label={en.vendorOrders.handOverDone} onPress={closeHandOver} testID="hand-over-done" />}>
        <Text variant="bodySmall" color="textSecondary">{en.vendorOrders.handOverSub}</Text>
        <DeliveryList orders={orders} enabled={deliverable} onMark={async (ids, outcome, opts) => {
          await markOrderDelivery(ids, outcome, opts);
          await invalidateOrders();
        }} testID="hand-over-orders" />
      </BottomSheet>
    </Screen>
  );
}
