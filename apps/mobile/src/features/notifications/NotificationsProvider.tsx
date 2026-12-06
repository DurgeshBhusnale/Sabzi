import * as Notifications from 'expo-notifications';
import { router, useRootNavigationState } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { InAppBanner, type InAppMessage } from './InAppBanner';
import { registerForPush } from './push';
import { markOpened } from '../buyer/api';
import { notificationPermission } from '../../lib/permissions';
import { track } from '../../lib/analytics';
import { useSession } from '../auth/session';
import { targetOf, tapDecision, type Data } from './notificationTap';
import { setPendingRoute } from '../../lib/pendingRoute';
import { orderKeys } from '../orders/api';
import { markOrderAnnounced } from '../vendor-orders/NewOrderAlert';

// Foreground: we show our own banner instead of the system alert (§9.2).
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

export async function ensureAndroidChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;
  // eslint-disable-next-line import/namespace -- enum exists at runtime and in types
  await Notifications.setNotificationChannelAsync('arrivals', { name: 'Vendor arrivals', importance: Notifications.AndroidImportance.HIGH, sound: 'default' });
  // Android never lets an app raise a channel's importance after creation, so the old DEFAULT 'updates'
  // channel is replaced by a new HIGH 'alerts' channel (heads-up even when the app is closed).
  // eslint-disable-next-line import/namespace
  await Notifications.setNotificationChannelAsync('alerts', { name: 'Request replies and deals', importance: Notifications.AndroidImportance.HIGH, sound: 'default' });
  await Notifications.deleteNotificationChannelAsync('updates').catch(() => undefined);
  // Vendor revamp (2026-12-06): a new order rings with its own sound (bundled through app.json → expo-notifications
  // `sounds`, so it needs a new native build). A channel's sound can't change later, hence a new channel id.
  await Notifications.setNotificationChannelAsync('orders', {
    name: 'New orders',
    // eslint-disable-next-line import/namespace
    importance: Notifications.AndroidImportance.MAX,
    sound: 'new_order.wav',
    vibrationPattern: [0, 400, 200, 400],
  });
}


export function openFromData(data: Data, via: 'push' | 'in_app_banner' = 'push'): void {
  if (data.notification_id) {
    markOpened(data.notification_id).catch(() => undefined);
    track('alert_opened', { type: data.type ?? null, via, vendor_id: data.vendor_id ?? null, cold_start: false });
  }
  router.push(targetOf(data) as never);
}

/** Registers the push token after login, handles taps (NOT-4 metric) and foreground banners. */
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { status, account } = useSession();
  const qc = useQueryClient();
  const [banner, setBanner] = useState<InAppMessage | null>(null);
  const dismiss = useCallback(() => setBanner(null), []);
  // TECH-09: covers the tap that cold-started the app as well as later taps; routes once the navigator is mounted.
  const lastResponse = Notifications.useLastNotificationResponse();
  const navReady = !!useRootNavigationState()?.key;
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (!lastResponse || !navReady) return;
    const id = lastResponse.notification.request.identifier;
    if (handled.current === id) return;
    const data = (lastResponse.notification.request.content.data ?? {}) as Data;
    const d = tapDecision(data, { status, role: account?.role });
    if (d.kind === 'wait') return;
    handled.current = id;
    if (d.kind === 'go') openFromData(data);
    else if (d.kind === 'pending') {
      // Tapped while signed out or still loading: counted now, opened after sign-in.
      track('alert_opened', { type: data.type ?? null, via: 'push', vendor_id: data.vendor_id ?? null, cold_start: true });
      setPendingRoute(d.href);
    }
  }, [lastResponse, navReady, status, account?.role]);

  useEffect(() => {
    ensureAndroidChannels().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (status !== 'signedIn' || !account?.role) return;
    notificationPermission()
      .then((p) => (p === 'granted' ? registerForPush() : null))
      .catch(() => undefined);
  }, [status, account?.role]);

  useEffect(() => {
    const received = Notifications.addNotificationReceivedListener((n) => {
      const data = (n.request.content.data ?? {}) as Data;
      track('alert_received_in_app', { type: data.type ?? null, vendor_id: data.vendor_id ?? null });
      qc.invalidateQueries({ queryKey: ['buyer'] });
      qc.invalidateQueries({ queryKey: ['vendor'] });
      // Order news (accepted, new price, delivered…) refreshes the Orders tab and order detail at once.
      qc.invalidateQueries({ queryKey: orderKeys.all });
      // The push banner below announces this order; the vendor tabs' own new-order banner leaves it out.
      if (data.type === 'vendor_new_order' && data.order_id) markOrderAnnounced(data.order_id);
      setBanner({
        id: n.request.identifier,
        title: n.request.content.title ?? '',
        body: n.request.content.body ?? '',
        vendorName: n.request.content.title?.split(' ')[0],
        onView: () => openFromData(data, 'in_app_banner'),
      });
    });
    return () => {
      received.remove();
    };
  }, [qc]);

  return (
    <>
      {children}
      <InAppBanner message={banner} onDismiss={dismiss} />
    </>
  );
}
