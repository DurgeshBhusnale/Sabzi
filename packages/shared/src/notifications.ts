import { APP_NAME } from './constants.ts';
import { formatPriceCompact, isQuietHours } from './format.ts';
import type { PriceUnit } from './constants.ts';
import { slotPhrase, type MissReason } from './requests.ts';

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

export type ReplyStatus = 'will_bring' | 'cant_bring' | 'vendor_cancelled' | 'not_delivered';
export type ReplyInput = { item: string; qty: string | null; status: ReplyStatus; price?: number | null; unit?: PriceUnit | null; slot_start?: string | null; missed_reason?: MissReason | null };

/** Owner review 2026-11-21: the society a buyer asked for is now on the app. */
export function societyAddedMessage(society: string): Message {
  return { title: `${society} is now on ${APP_NAME}`, body: 'Tap to pick your society and see which vendors come to your gate.' };
}

/** Request flow v2: the vendor accepted with a price (buyer must confirm), denied, or backed out after confirming. */
export function requestReplyMessage(vendor: string, r: ReplyInput, now: Date = new Date()): Message {
  const who = firstName(vendor);
  const item = lower(r.item);
  const when = r.slot_start ? slotPhrase(r.slot_start, now) : 'tomorrow';
  if (r.status === 'will_bring') {
    const price = r.price != null ? `About ${formatPriceCompact(Number(r.price), r.unit ?? 'kg')}` : 'He can bring it';
    return { title: `${who} accepted your request for ${item}`, body: `${price} for ${when}. Tap to confirm your order.` };
  }
  if (r.status === 'not_delivered') {
    const why =
      r.missed_reason === 'buyer_not_there' ? `${who} says no one was at the gate ${when}.`
      : r.missed_reason === 'vendor_unavailable' ? `${who} couldn't get it ${when}.`
      : 'Tap to see what happened.';
    return { title: `Sorry, ${who} couldn't hand over your ${item}`, body: why };
  }
  if (r.status === 'vendor_cancelled') {
    return { title: `Sorry, ${who} can't bring ${item} after all`, body: `Your order for ${when} is cancelled.` };
  }
  return { title: `Sorry, ${who} can't bring ${item}`, body: `Your request${r.qty ? ` for ${r.qty}` : ''} for ${when} wasn't accepted.` };
}

export function vendorRequestsMessage(groups: { name: string; count: number }[]): Message {
  const total = groups.reduce((n, g) => n + g.count, 0);
  const sorted = [...groups].sort((a, b) => b.count - a.count);
  return {
    title: `${total} ${total === 1 ? 'request needs' : 'requests need'} your reply`,
    body: sorted.slice(0, 3).map((g) => `${plainItem(g.name)} ×${g.count}`).join(', ') + (sorted.length > 3 ? ` + ${sorted.length - 3} more` : ''),
  };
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

/** Buyer with a confirmed order: the vendor tapped "I've arrived" at that visit. */
export function orderArrivalMessage(vendor: string, gate: string, fulfilment: 'pickup' | 'door'): Message {
  const who = firstName(vendor);
  return {
    title: `${who} is at ${gate} with your order`,
    body: fulfilment === 'door' ? "He'll bring it to your door soon. Pay in cash or UPI." : 'Go down to collect it. Pay in cash or UPI.',
  };
}

export type NotifKind =
  | 'arrival'
  | 'leaving_soon'
  | 'deal'
  | 'not_coming'
  | 'request_reply'
  | 'vendor_new_requests'
  | 'vendor_new_rating'
  | 'society_added'
  | 'order_update'
  | 'vendor_order_update'
  | 'vendor_new_orders'
  | 'order_arrival';

/**
 * NOT-3: evening deals and new-rating alerts are not pushed between 21:00 and 06:00 IST.
 * Arrivals, orders and everything in the request flow are transactional — a buyer must hear the vendor's reply
 * the same night to act on it before the slot cutoff — so they are always pushed (DECISIONS 2026-11-21).
 */
export function pushAllowedNow(kind: NotifKind, now: Date = new Date()): boolean {
  if (kind === 'deal' || kind === 'vendor_new_rating' || kind === 'society_added') return !isQuietHours(now);
  return true;
}

/** Android channel per kind. Every channel is HIGH importance so the alert shows even when the app is closed. */
export function channelFor(kind: NotifKind): 'arrivals' | 'alerts' {
  return kind === 'arrival' || kind === 'leaving_soon' || kind === 'order_arrival' ? 'arrivals' : 'alerts';
}
