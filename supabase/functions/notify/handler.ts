import {
  arrivalMessage,
  channelFor,
  dealMessage,
  leavingSoonMessage,
  notComingMessage,
  orderArrivalMessage,
  orderUpdateMessage,
  pushAllowedNow,
  vendorNewOrdersMessage,
  vendorNewOrderMessage,
  vendorOrderUpdateMessage,
  societyAddedMessage,
  itemReviewMessage,
  membershipExpiredMessage,
  membershipExpiringMessage,
  vendorRatingMessage,
  type Message,
  type MsgItem,
  type NotifKind,
  type OrderMsgStatus,
  type VendorOrderEvent,
} from '@sabzi/shared/notifications.ts';
import { LIMITS, REVIEW_TAG_LABELS, type ReviewTag } from '@sabzi/shared/constants.ts';
import { json, safeEqual, type Env } from '../_shared/http.ts';

export type Recipient = {
  user_id: string;
  push_token: string | null;
  notify_arrival?: boolean;
  notify_deals?: boolean;
  notify_requests?: boolean;
  prefs?: Partial<Record<'arrival' | 'deals' | 'replies' | 'vendor_requests' | 'vendor_ratings', boolean>> | null;
  deleted?: boolean;
  society_id?: string;
  /** Buyer with a confirmed order for this visit (arrival with your order). */
  order_buyer?: boolean;
  order_id?: string;
  fulfilment?: 'pickup' | 'door';
};

type Menu = { stock_photo_path: string | null; items: MsgItem[] } | null;

export type Context = {
  event?: { id: string; type: 'arrived' | 'leaving_soon' | 'not_going'; created_at: string };
  deal?: { id: string };
  review?: { id: string; stars: number; tags: string[]; text: string | null; society: string | null };
  order?: {
    id: string;
    number: string;
    status: OrderMsgStatus | 'placed' | 'cancelled';
    total: number;
    vendor_note: string | null;
    slot_start: string | null;
    missed_reason: 'buyer_not_there' | 'vendor_unavailable' | 'other' | null;
    event?: VendorOrderEvent;
    buyer_name?: string;
    /** vendor_order_new only */
    society_name?: string | null;
    line_count?: number;
  };
  order_count?: number;
  /** Vendor catalogue: one of the vendor's own products was reviewed. */
  item?: { id: string; name: string; status: 'approved' | 'rejected'; reason: string | null };
  /** Membership expiry reminder (no vendor involved). */
  membership?: { id: string; role: 'buyer' | 'vendor'; ends_at: string; reminder: 'd3' | 'd1' | 'expired' };
  /** Absent for society_added and membership (no vendor involved). */
  vendor?: { id: string; display_name: string; verified: boolean };
  gate?: { id: string; name: string };
  society?: { id: string; name: string };
  menu?: Menu;
  recipients: Recipient[];
};

export type ExpoMessage = {
  to: string;
  title: string;
  body: string;
  sound: 'default' | 'new_order.wav';
  priority: 'high';
  channelId: string;
  data: Record<string, string>;
  richContent?: { image: string };
};

export type NotifyDeps = {
  env: Env;
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
  context: (kind: string, ref: string) => Promise<Context | null>;
  /** Inserts notification rows and returns their ids in the same order. */
  insertNotifications: (rows: { user_id: string; type: NotifKind; payload: Record<string, unknown> }[]) => Promise<string[]>;
  sendExpo: (batch: ExpoMessage[]) => Promise<void>;
  log?: (msg: string) => void;
};

const pref = (r: Recipient, k: keyof NonNullable<Recipient['prefs']>) => r.prefs?.[k] !== false;

/** Who gets a notification for each kind (BUY-4 per-vendor flags + S-13 global prefs; deleted accounts never). */
export function selectRecipients(kind: NotifKind, recipients: Recipient[]): Recipient[] {
  const seen = new Set<string>();
  // Buyers with an order for this visit get `order_arrival`; they are left out of follower alerts.
  const orderBuyers = new Set(recipients.filter((r) => r.order_buyer).map((r) => r.user_id));
  return recipients.filter((r) => {
    if (r.deleted || seen.has(r.user_id)) return false;
    let ok: boolean;
    switch (kind) {
      case 'arrival':
        // Buyers with an order for this visit get the order_arrival message instead (never both).
        ok = !orderBuyers.has(r.user_id) && r.notify_arrival !== false && pref(r, 'arrival');
        break;
      case 'leaving_soon':
      case 'not_coming':
        ok = !r.order_buyer && r.notify_arrival !== false && pref(r, 'arrival');
        break;
      case 'order_arrival':
        // Order-related: sent even when arrivals are muted (spec §5.5).
        ok = r.order_buyer === true;
        break;
      case 'order_update':
      case 'vendor_order_update':
        ok = true;
        break;
      case 'vendor_new_orders':
      case 'vendor_new_order':
        ok = pref(r, 'vendor_requests');
        break;
      case 'deal':
        ok = r.notify_deals !== false && pref(r, 'deals');
        break;
      case 'vendor_new_rating':
        ok = pref(r, 'vendor_ratings');
        break;
      case 'society_added':
        // The buyer asked for exactly this message.
        ok = true;
        break;
      case 'vendor_item_review':
        // Transactional: the answer to the vendor's own request.
        ok = true;
        break;
      case 'membership_expiring':
      case 'membership_expired':
        // Transactional: about the user's own membership.
        ok = true;
        break;
    }
    if (ok) seen.add(r.user_id);
    return ok;
  });
}

export function buildMessage(kind: NotifKind, c: Context, now: Date = new Date()): Message {
  const vendor = c.vendor?.display_name ?? '';
  const items = c.menu?.items ?? [];
  switch (kind) {
    case 'arrival':
      return arrivalMessage(vendor, c.gate!.name, items);
    case 'leaving_soon':
      return leavingSoonMessage(vendor, c.gate!.name, items);
    case 'not_coming':
      return notComingMessage(vendor, c.society!.name);
    case 'deal':
      return dealMessage(vendor, items);
    case 'society_added':
      return societyAddedMessage(c.society!.name);
    case 'vendor_new_rating':
      return vendorRatingMessage(c.review!.stars, c.review!.society, c.review!.text, c.review!.tags.map((t) => REVIEW_TAG_LABELS[t as ReviewTag] ?? t));
    case 'order_update':
      return orderUpdateMessage(vendor, { ...c.order!, status: c.order!.status as OrderMsgStatus }, now);
    case 'vendor_order_update':
      return vendorOrderUpdateMessage(c.order!.buyer_name ?? '', c.order!.event ?? 'cancelled', c.order!.number);
    case 'vendor_new_orders':
      return vendorNewOrdersMessage(c.order_count ?? 1);
    case 'vendor_new_order':
      return vendorNewOrderMessage(c.order!.buyer_name ?? '', c.order!.total, c.order!.slot_start, c.order!.society_name ?? null, now);
    case 'vendor_item_review':
      return itemReviewMessage(c.item!.name, c.item!.status, c.item!.reason);
    case 'membership_expiring':
      return membershipExpiringMessage(c.membership!.role, c.membership!.reminder === 'd1' ? 1 : 3, c.membership!.ends_at);
    case 'membership_expired':
      return membershipExpiredMessage(c.membership!.role);
    case 'order_arrival':
      // Copy depends on each recipient's fulfilment; this is the pickup version (see handleNotify).
      return orderArrivalMessage(vendor, c.gate!.name, 'pickup');
  }
}

const ORDER_UPDATE_STATUSES = new Set(['confirmed', 'price_changed', 'rejected', 'expired', 'delivered', 'not_delivered']);

function kindFor(input: string, c: Context): NotifKind | null {
  if (input === 'stop_event') return c.event?.type === 'arrived' ? 'arrival' : c.event?.type === 'leaving_soon' ? 'leaving_soon' : c.event?.type === 'not_going' ? 'not_coming' : null;
  if (input === 'deal') return 'deal';
  if (input === 'rating') return 'vendor_new_rating';
  if (input === 'society_added') return 'society_added';
  if (input === 'order') return c.order && ORDER_UPDATE_STATUSES.has(c.order.status) ? 'order_update' : null;
  // A new order: only while it still waits for the vendor (a quick cancel before delivery sends nothing).
  if (input === 'vendor_order_new') return c.order?.status === 'placed' ? 'vendor_new_order' : null;
  if (input.startsWith('vendor_order_')) return c.order ? 'vendor_order_update' : null;
  if (input === 'item_review') return c.item && (c.item.status === 'approved' || c.item.status === 'rejected') ? 'vendor_item_review' : null;
  if (input === 'membership') {
    if (!c.membership) return null;
    return c.membership.reminder === 'expired' ? 'membership_expired' : 'membership_expiring';
  }
  if (input === 'vendor_orders') return (c.order_count ?? 0) > 0 ? 'vendor_new_orders' : null;
  return null;
}

export function chunk<T>(xs: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
}

/** Edge function `notify`: called by Postgres triggers via pg_net with { kind, ref }. */
export async function handleNotify(req: Request, deps: NotifyDeps): Promise<Response> {
  const t0 = Date.now();
  // SEC-02: fail closed. Without NOTIFY_SECRET configured, nobody may trigger pushes.
  const secret = deps.env('NOTIFY_SECRET');
  if (!secret || !safeEqual(req.headers.get('x-notify-secret') ?? '', secret)) return json({ error: 'forbidden' }, 403);
  const body = (await req.json().catch(() => null)) as { kind?: string; ref?: string } | null;
  if (!body?.kind || !body.ref) return json({ error: 'invalid_input' }, 400);

  let ctx = await deps.context(body.kind, body.ref);
  if (!ctx) return json({ skipped: 'not_found' });

  // VEN-8 undo: wait out the 5 s undo window for arrivals, then make sure the event still exists.
  if (body.kind === 'stop_event' && ctx.event?.type === 'arrived') {
    const wait = Number(deps.env('UNDO_WAIT_MS') ?? LIMITS.undoSeconds * 1000 + 500);
    const elapsed = deps.now().getTime() - Date.parse(ctx.event.created_at);
    if (wait - elapsed > 0) await deps.sleep(wait - elapsed);
    ctx = await deps.context(body.kind, body.ref);
    if (!ctx) return json({ skipped: 'undone' });
  }
  if (ctx.vendor && !ctx.vendor.verified) return json({ skipped: 'vendor_not_verified' });
  if (!ctx.vendor && body.kind !== 'society_added' && body.kind !== 'membership') return json({ skipped: 'not_found' });

  const kind = kindFor(body.kind, ctx);
  if (!kind) return json({ skipped: 'no_notification_for_event' });

  // One arrival event can produce two kinds: followers get `arrival`, buyers with an order for the visit
  // get `order_arrival` (spec §5.5). Everything else is one kind.
  const groups: { kind: NotifKind; recipients: Recipient[] }[] = [{ kind, recipients: selectRecipients(kind, ctx.recipients) }];
  if (kind === 'arrival') groups.push({ kind: 'order_arrival', recipients: selectRecipients('order_arrival', ctx.recipients) });

  let sent = 0;
  let total = 0;
  let quiet = false;
  for (const g of groups) {
    if (g.recipients.length === 0) continue;
    const r = await deliver(g.kind, g.recipients, ctx, deps, t0);
    sent += r.sent;
    total += g.recipients.length;
    quiet = quiet || r.quiet;
  }
  if (total === 0) return json({ sent: 0, recipients: 0 });
  return json({ sent, recipients: total, ...(quiet ? { quiet: true } : {}) });
}

async function deliver(kind: NotifKind, recipients: Recipient[], ctx: Context, deps: NotifyDeps, t0: number): Promise<{ sent: number; quiet: boolean }> {
  const base = buildMessage(kind, ctx, deps.now());
  const msgFor = (r: Recipient) =>
    kind === 'order_arrival' && r.fulfilment === 'door' ? orderArrivalMessage(ctx.vendor?.display_name ?? '', ctx.gate!.name, 'door') : base;
  const payloadBase: Record<string, string> = {};
  if (ctx.vendor) payloadBase.vendor_id = ctx.vendor.id;
  if (ctx.society) payloadBase.society_id = ctx.society.id;
  if (ctx.event) payloadBase.event_id = ctx.event.id;
  if (ctx.deal) payloadBase.deal_id = ctx.deal.id;
  if (ctx.order) payloadBase.order_id = ctx.order.id;
  if (ctx.item) payloadBase.item_id = ctx.item.id;
  if (ctx.membership) payloadBase.membership_id = ctx.membership.id;
  const payloadFor = (r: Recipient) => {
    const m = msgFor(r);
    return {
      title: m.title,
      body: m.body,
      ...payloadBase,
      ...(r.society_id ? { society_id: r.society_id } : {}),
      ...(r.order_id ? { order_id: r.order_id } : {}),
    } as Record<string, string>;
  };

  const ids = await deps.insertNotifications(recipients.map((r) => ({ user_id: r.user_id, type: kind, payload: payloadFor(r) })));

  if (!pushAllowedNow(kind, deps.now())) {
    deps.log?.(`[notify] ${kind}: quiet hours, ${ids.length} in-app only`);
    return { sent: 0, quiet: true };
  }

  const photo = ctx.menu?.stock_photo_path && deps.env('SUPABASE_URL') ? `${deps.env('SUPABASE_URL')}/storage/v1/object/public/stock-photos/${ctx.menu.stock_photo_path}` : null;
  const messages: ExpoMessage[] = [];
  recipients.forEach((r, i) => {
    if (!r.push_token) return;
    const data = payloadFor(r);
    messages.push({
      to: r.push_token,
      title: data.title!,
      body: data.body!,
      // iOS plays the named file; on Android the 'orders' channel carries the sound.
      sound: kind === 'vendor_new_order' ? 'new_order.wav' : 'default',
      // Always high: normal-priority FCM messages are held by Android Doze when the app is closed.
      priority: 'high',
      channelId: channelFor(kind),
      data: { ...data, notification_id: ids[i]!, type: kind },
      ...(photo && kind === 'arrival' ? { richContent: { image: photo } } : {}),
    });
  });
  for (const batch of chunk(messages, LIMITS.pushBatchSize)) await deps.sendExpo(batch);
  deps.log?.(`[notify] ${kind}: ${messages.length} pushes to Expo in ${Date.now() - t0} ms after wait`);
  return { sent: messages.length, quiet: false };
}

/** Expo Push API sender (https://exp.host/--/api/v2/push/send). */
export function expoSender(env: Env, fetchImpl: typeof fetch = fetch) {
  return async (batch: ExpoMessage[]) => {
    const token = env('EXPO_ACCESS_TOKEN');
    const res = await fetchImpl('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(batch),
    });
    if (!res.ok) throw new Error(`expo push failed: ${res.status}`);
  };
}
