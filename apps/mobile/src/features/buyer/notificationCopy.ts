import { APP_NAME } from '@sabzi/shared';
import type { NotificationRow } from './api';

/** In-app list text for each notification type (mirrors push copy, design brief §9.1). */
export function notificationText(n: NotificationRow): { title: string; body: string } {
  const p = n.payload as Record<string, string | undefined>;
  return { title: p.title ?? APP_NAME, body: p.body ?? '' };
}

/** Where tapping a notification goes. */
export function notificationTarget(n: NotificationRow): { pathname: string; params?: Record<string, string> } {
  const p = n.payload as Record<string, string | undefined>;
  switch (n.type) {
    case 'deal':
      return { pathname: '/buyer/deals' };
    case 'request_reply':
      // Open the very request so the buyer can confirm the price in one tap.
      return p.request_id ? { pathname: '/buyer/requests/[id]', params: { id: p.request_id } } : { pathname: '/(buyer)/orders' };
    case 'order_update':
    case 'order_arrival':
      // Buyer shop revamp §5.5: order news opens that order (the Orders tab when the id is missing).
      return p.order_id ? { pathname: '/buyer/orders/[id]', params: { id: p.order_id } } : { pathname: '/(buyer)/orders' };
    case 'vendor_new_order':
      // Vendor revamp 4/4: one push per order opens that order.
      return p.order_id ? { pathname: '/vendor/order/[id]', params: { id: p.order_id } } : { pathname: '/(vendor)/orders' };
    case 'vendor_new_requests':
    case 'vendor_new_orders':
    case 'vendor_order_update':
      // Shop revamp: the vendor's Requests tab is now Orders.
      return { pathname: '/(vendor)/orders' };
    case 'vendor_new_rating':
      return { pathname: '/vendor/reviews' };
    case 'vendor_item_review':
      // Vendor catalogue: the team approved or turned down one of his own products.
      return { pathname: '/(vendor)/menu', params: { segment: 'products', tab: 'own' } };
    case 'membership_expiring':
    case 'membership_expired':
      // Membership reminders (spec 2026-12-05 §8): the same screen for buyers and vendors.
      return { pathname: '/account/membership' };
    case 'society_added':
      // The society the buyer asked for is on the app: open the picker so they can add it.
      return { pathname: '/buyer-setup/society' };
    default:
      return p.vendor_id ? { pathname: '/buyer/vendor/[id]', params: { id: p.vendor_id, ...(p.society_id ? { society: p.society_id } : {}) } } : { pathname: '/' };
  }
}
