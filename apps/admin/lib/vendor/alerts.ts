'use client';
import type { VendorOrder } from '@sabzi/shared/orders';

/** New-order alert while the portal tab is open: a short sound and, if the vendor allowed it, a browser notification. */
export function alertNewOrders(ids: string[], orders: VendorOrder[], deps: { play?: () => void; notify?: (title: string, body: string) => void } = {}) {
  const fresh = orders.filter((o) => ids.includes(o.id));
  const play = deps.play ?? (() => void new Audio('/sounds/new-order.wav').play().catch(() => undefined));
  const notify =
    deps.notify ??
    ((title: string, body: string) => {
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') new Notification(title, { body, icon: '/images/brand/app-icon.png' });
    });
  play();
  const first = fresh[0];
  notify(fresh.length === 1 ? 'New order' : `${fresh.length} new orders`, first ? `${first.buyer_name} · ₹${Number(first.total)}${fresh.length > 1 ? ` and ${fresh.length - 1} more` : ''}` : 'Open Orders to answer.');
}

export const canAskNotifications = () => typeof Notification !== 'undefined' && Notification.permission === 'default';
export const askNotifications = async () => (typeof Notification === 'undefined' ? 'denied' : Notification.requestPermission());
