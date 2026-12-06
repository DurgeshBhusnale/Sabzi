import { APP_NAME } from './constants.ts';
import { formatIstTime, formatPriceCompact, isQuietHours } from './format.ts';
import type { PriceUnit } from './constants.ts';
import { slotPhrase, type MissReason } from './visits.ts';
import { istDateLabel, type MemberRole } from './membership.ts';

/** Push copy from DESIGN_BRIEF §9.1. Shared by edge functions (Deno) and the app (in-app list). */
export type Message = { title: string; body: string };
export type MsgItem = { name: string; price: number; unit: PriceUnit; sold_out?: boolean; deal_price?: number | null };

export const firstName = (displayName: string) => displayName.trim().split(/\s+/)[0] ?? displayName;
/** "Green Park Residency" → "Green Park"; "Nandanvan Society" → "Nandanvan" */
export const shortSociety = (name: string) => name.replace(/\s+(Residency|Society|CHS|Co-op Housing Society)$/i, '').trim();
const plainItem = (name: string) => name.replace(/\s*\(.*\)\s*/, '').trim();
const lower = (s: string) => plainItem(s).toLowerCase();

export function arrivalMessage(vendor: string, gate: string, items: MsgItem[]): Message {
  const available = items.filter((i) => !i.sold_out);
  const top = available.slice(0, 3).map((i) => `${plainItem(i.name)} ${formatPriceCompact(i.price, i.unit)}`);
  const more = available.length - top.length;
  return {
    title: `${firstName(vendor)} is at ${gate} now`,
    body: top.length ? top.join(' · ') + (more > 0 ? ` + ${more} more` : '') : "Tap to see today's menu",
  };
}

export function leavingSoonMessage(vendor: string, gate: string, items: MsgItem[]): Message {
  const left = items.filter((i) => !i.sold_out).slice(0, 3).map((i) => lower(i.name));
  return {
    title: `${firstName(vendor)} leaves ${gate} in 10 min`,
    body: left.length ? `Still has ${left.join(', ')}` : 'Last chance to catch him today',
  };
}

export function dealMessage(vendor: string, items: MsgItem[]): Message {
  const deals = items.filter((i) => i.deal_price != null && !i.sold_out);
  const parts = deals.slice(0, 3).map((i, idx) =>
    idx === 0
      ? `${plainItem(i.name)} now ${formatPriceCompact(i.deal_price!, i.unit)} (was ₹${i.price})`
      : `${plainItem(i.name)} ${formatPriceCompact(i.deal_price!, i.unit)}`,
  );
  const more = deals.length - parts.length;
  return { title: `Evening deal from ${firstName(vendor)}`, body: parts.join(' · ') + (more > 0 ? ` + ${more} more` : '') };
}

export function notComingMessage(vendor: string, society: string): Message {
  return { title: `${firstName(vendor)} isn't coming to ${shortSociety(society)} today`, body: "We'll tell you when he's back" };
}

/** Owner review 2026-11-21: the society a buyer asked for is now on the app. */
export function societyAddedMessage(society: string): Message {
  return { title: `${society} is now on ${APP_NAME}`, body: 'Tap to pick your society and see which vendors come to your gate.' };
}

export function vendorRatingMessage(stars: number, society: string | null, text: string | null, tagLabels: string[]): Message {
  const quote = text?.trim() || tagLabels.join(', ');
  return {
    title: `New ${stars}★ rating${society ? ` from ${shortSociety(society)}` : ''}`,
    body: quote ? `"${quote.length > 80 ? `${quote.slice(0, 79)}…` : quote}"` : 'Tap to see it',
  };
}

// ---------------------------------------------------------------- orders (buyer shop revamp, 2026-11-29)
export type OrderMsgStatus = 'confirmed' | 'price_changed' | 'rejected' | 'expired' | 'delivered' | 'not_delivered';
export type OrderMsgInput = {
  status: OrderMsgStatus;
  number: string;
  total: number;
  vendor_note?: string | null;
  slot_start?: string | null;
  missed_reason?: MissReason | null;
};

/** Buyer: the vendor (or the system) moved an order. */
export function orderUpdateMessage(vendor: string, o: OrderMsgInput, now: Date = new Date()): Message {
  const who = firstName(vendor);
  const when = o.slot_start ? slotPhrase(o.slot_start, now) : 'his next visit';
  const total = `₹${Math.round(Number(o.total))}`;
  const note = o.vendor_note?.trim();
  switch (o.status) {
    case 'confirmed':
      return { title: `${who} accepted your order`, body: note ? `"${note}" · ${total} for ${when}.` : `Order #${o.number} · ${total} for ${when}. Pay at handover.` };
    case 'price_changed':
      return { title: `${who} changed a price on your order`, body: `New total ${total}. Tap to accept or cancel.` };
    case 'rejected':
      return { title: `${who} can't take your order`, body: note ? `"${note}"` : `Order #${o.number} wasn't accepted.` };
    case 'expired':
      return { title: `${who} didn't answer your order`, body: `Order #${o.number} wasn't accepted before the visit. Try ordering again.` };
    case 'delivered':
      return { title: 'Order delivered', body: `${who} marked order #${o.number} as delivered. Didn't get it? Tell us.` };
    case 'not_delivered': {
      const why =
        o.missed_reason === 'buyer_not_there' ? `${who} says no one was at the gate ${when}.`
        : o.missed_reason === 'vendor_unavailable' ? `${who} couldn't bring it ${when}.`
        : 'Tap to see what happened.';
      return { title: `Sorry, ${who} couldn't hand over your order`, body: why };
    }
  }
}

export type VendorOrderEvent = 'cancelled' | 'price_accepted' | 'price_declined';

/** Vendor: the buyer cancelled or answered a new price. */
export function vendorOrderUpdateMessage(buyer: string, event: VendorOrderEvent, number: string): Message {
  const who = firstName(buyer) || 'A buyer';
  if (event === 'price_accepted') return { title: `${who} accepted your new price`, body: `Order #${number} is confirmed.` };
  if (event === 'price_declined') return { title: `${who} declined your new price`, body: `Order #${number} is cancelled.` };
  return { title: `${who} cancelled an order`, body: `Order #${number} is cancelled. No need to bring it.` };
}

/** Vendor: new orders are waiting for an answer (throttled ping). */
export function vendorNewOrdersMessage(count: number): Message {
  return {
    title: count === 1 ? 'New order waiting' : `${count} new orders waiting`,
    body: 'Accept or reject them before your visit.',
  };
}

/**
 * Vendor revamp (2026-12-06, spec §7): one push per new order, with its own sound.
 * "New order from Priya · ₹240" / "Green Park, tomorrow morning (8:00 AM). Accept it before your visit."
 */
export function vendorNewOrderMessage(buyer: string, total: number, slotStart: string | null, society: string | null, now: Date = new Date()): Message {
  const who = firstName(buyer) || 'a buyer';
  const where = society ? shortSociety(society) : null;
  const when = slotStart ? `${slotPhrase(slotStart, now)} (${formatIstTime(slotStart)})` : null;
  const place = [where, when].filter(Boolean).join(', ');
  return {
    title: `New order from ${who} · ₹${Math.round(Number(total))}`,
    body: `${place ? `${place.charAt(0).toUpperCase()}${place.slice(1)}. ` : ''}Accept it before your visit.`,
  };
}

/** Buyer with a confirmed order: the vendor tapped "I've arrived" at that visit. */
export function orderArrivalMessage(vendor: string, gate: string, fulfilment: 'pickup' | 'door'): Message {
  const who = firstName(vendor);
  return {
    title: `${who} is at ${gate} with your order`,
    body: fulfilment === 'door' ? "He'll bring it to your door soon. Pay in cash or UPI." : 'Go down to collect it. Pay in cash or UPI.',
  };
}

/** Vendor: the team approved or turned down one of his own products (vendor catalogue, 2026-11-29). */
export function itemReviewMessage(item: string, status: 'approved' | 'rejected', reason: string | null): Message {
  if (status === 'approved') return { title: `${item} is live`, body: 'Buyers can now add it to their cart.' };
  const why = reason?.trim();
  return { title: `${item} was not approved`, body: why ? `Reason: ${why.length > 100 ? `${why.slice(0, 99)}…` : why}` : 'Tap to see why and fix it.' };
}

export type NotifKind =
  | 'arrival'
  | 'leaving_soon'
  | 'deal'
  | 'not_coming'
  | 'vendor_new_rating'
  | 'society_added'
  | 'order_update'
  | 'vendor_order_update'
  | 'vendor_new_orders'
  | 'vendor_new_order'
  | 'order_arrival'
  | 'vendor_item_review'
  | 'membership_expiring'
  | 'membership_expired';

/** What a lapsed membership stops: ordering for buyers, publishing for vendors. */
const membershipKeeps = (role: MemberRole) => (role === 'vendor' ? 'publishing your menu' : 'ordering');

export function membershipExpiringMessage(role: MemberRole, days: 1 | 3, endsAtIso: string): Message {
  return {
    title: days === 1 ? 'Your membership ends tomorrow' : 'Your membership ends in 3 days',
    body: `It ends on ${istDateLabel(endsAtIso)}. Renew to keep ${membershipKeeps(role)}.`,
  };
}

export function membershipExpiredMessage(role: MemberRole): Message {
  return {
    title: 'Your membership has ended',
    body: `Renew to keep ${membershipKeeps(role)}.`,
  };
}

/**
 * NOT-3: evening deals and new-rating alerts are not pushed between 21:00 and 06:00 IST.
 * Arrivals and order updates are transactional — a buyer must hear the vendor's reply
 * the same night to act on it before the slot cutoff — so they are always pushed (DECISIONS 2026-11-21).
 */
export function pushAllowedNow(kind: NotifKind, now: Date = new Date()): boolean {
  if (kind === 'deal' || kind === 'vendor_new_rating' || kind === 'society_added') return !isQuietHours(now);
  return true;
}

/**
 * Android channel per kind. Every channel is HIGH importance so the alert shows even when the app is closed. A new
 * order rings on its own 'orders' channel (MAX importance, the new_order sound) so a vendor can tell it apart.
 */
export function channelFor(kind: NotifKind): 'arrivals' | 'alerts' | 'orders' {
  if (kind === 'vendor_new_order') return 'orders';
  return kind === 'arrival' || kind === 'leaving_soon' || kind === 'order_arrival' ? 'arrivals' : 'alerts';
}
