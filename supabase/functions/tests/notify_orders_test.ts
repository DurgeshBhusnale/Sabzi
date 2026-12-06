import { assertEquals } from '@std/assert';
import { handleNotify, type Context, type ExpoMessage, type NotifyDeps, type Recipient } from '../notify/handler.ts';

// Buyer shop revamp (2026-11-29): order notifications and "arrival with your order".
const r = (id: string, o: Partial<Recipient> = {}): Recipient => ({ user_id: id, push_token: `ExponentPushToken[${id}]`, notify_arrival: true, notify_deals: true, notify_requests: true, prefs: {}, deleted: false, ...o });
const vendor = { id: 'v1', display_name: 'Ramesh Sabzi', verified: true };

function deps(ctx: Context | null, now = '2026-11-29T15:30:00Z') {
  const sent: ExpoMessage[][] = [];
  const inserted: { user_id: string; type: string; payload: Record<string, unknown> }[] = [];
  const d: NotifyDeps = {
    env: (k) => ({ NOTIFY_SECRET: 's3cret', UNDO_WAIT_MS: '0' } as Record<string, string>)[k],
    now: () => new Date(now),
    sleep: () => Promise.resolve(),
    context: () => Promise.resolve(ctx),
    insertNotifications: (rows) => {
      inserted.push(...rows);
      return Promise.resolve(rows.map((_, i) => `n${inserted.length - rows.length + i}`));
    },
    sendExpo: (b) => {
      sent.push(b);
      return Promise.resolve();
    },
  };
  return { d, sent, inserted };
}
const req = (body: unknown) => new Request('http://x/notify', { method: 'POST', body: JSON.stringify(body), headers: { 'x-notify-secret': 's3cret' } });

Deno.test('arrival: followers get the arrival, order buyers get "with your order" even when muted, never both', async () => {
  const ctx: Context = {
    event: { id: 'e1', type: 'arrived', created_at: '2026-11-29T02:35:00Z' },
    vendor,
    gate: { id: 'g1', name: 'Gate 1' },
    society: { id: 's1', name: 'Green Park Residency' },
    menu: { stock_photo_path: null, items: [{ name: 'Tomato', price: 40, unit: 'kg' }] },
    recipients: [
      r('follower'),
      r('priya', { order_buyer: true, order_id: 'o1', fulfilment: 'pickup' }),
      r('priya'), // also follows: must not get a second push
      r('arjun', { order_buyer: true, order_id: 'o2', fulfilment: 'door', notify_arrival: false, prefs: { arrival: false } }),
    ],
  };
  const { d, sent, inserted } = deps(ctx, '2026-11-29T02:35:10Z');
  const res = await handleNotify(req({ kind: 'stop_event', ref: 'e1' }), d);
  assertEquals(res.status, 200);
  const msgs = sent.flat();
  assertEquals(msgs.map((m) => `${m.to}:${m.data.type}`).sort(), [
    'ExponentPushToken[arjun]:order_arrival',
    'ExponentPushToken[follower]:arrival',
    'ExponentPushToken[priya]:order_arrival',
  ]);
  const priya = msgs.find((m) => m.to.includes('priya'))!;
  assertEquals(priya.title, 'Ramesh is at Gate 1 with your order');
  assertEquals(priya.body, 'Go down to collect it. Pay in cash or UPI.');
  assertEquals(priya.data.order_id, 'o1');
  assertEquals(priya.channelId, 'arrivals');
  assertEquals(msgs.find((m) => m.to.includes('arjun'))!.body, "He'll bring it to your door soon. Pay in cash or UPI.");
  assertEquals(inserted.length, 3);
});

Deno.test('order_update: buyer told about accept, pushed in quiet hours, carries order_id', async () => {
  const ctx: Context = {
    vendor,
    order: { id: 'o1', number: 'K7Q2M9', status: 'confirmed', total: 100, vendor_note: null, slot_start: '2026-11-30T02:30:00Z', missed_reason: null },
    recipients: [r('priya', { notify_requests: false, prefs: { replies: false } })],
  };
  const { d, sent } = deps(ctx, '2026-11-29T17:30:00Z'); // 11 PM IST
  await handleNotify(req({ kind: 'order', ref: 'o1' }), d);
  const m = sent.flat()[0]!;
  assertEquals(m.title, 'Ramesh accepted your order');
  assertEquals(m.data.type, 'order_update');
  assertEquals(m.data.order_id, 'o1');
});

Deno.test('order context in a non-notifying state (placed, cancelled) sends nothing', async () => {
  const ctx: Context = {
    vendor,
    order: { id: 'o1', number: 'K7Q2M9', status: 'cancelled', total: 100, vendor_note: null, slot_start: null, missed_reason: null },
    recipients: [r('priya')],
  };
  const { d, sent } = deps(ctx);
  await handleNotify(req({ kind: 'order', ref: 'o1' }), d);
  assertEquals(sent.length, 0);
});

Deno.test('vendor_order_update and vendor_new_orders', async () => {
  const cancelled: Context = {
    vendor,
    order: { id: 'o1', number: 'K7Q2M9', status: 'cancelled', total: 100, vendor_note: null, slot_start: null, missed_reason: null, event: 'cancelled', buyer_name: 'Priya Kulkarni' },
    recipients: [r('ramesh')],
  };
  let x = deps(cancelled);
  await handleNotify(req({ kind: 'vendor_order_cancelled', ref: 'o1' }), x.d);
  assertEquals(x.sent.flat()[0]!.title, 'Priya cancelled an order');

  const ping: Context = { vendor, order_count: 3, recipients: [r('ramesh'), r('muted', { prefs: { vendor_requests: false } })] };
  x = deps(ping);
  await handleNotify(req({ kind: 'vendor_orders', ref: 'v1' }), x.d);
  assertEquals(x.sent.flat().map((m) => m.title), ['3 new orders waiting']);

  x = deps({ ...ping, order_count: 0 });
  await handleNotify(req({ kind: 'vendor_orders', ref: 'v1' }), x.d);
  assertEquals(x.sent.length, 0, 'nothing waiting: no ping');
});

// Vendor revamp 4/4 (2026-12-06): every new order notifies the vendor on the 'orders' channel with its own sound.
const newOrderCtx = (o: Partial<NonNullable<Context['order']>> = {}, recipient: Partial<Recipient> = {}): Context => ({
  order: { id: 'o9', number: 'K7Q2M9', status: 'placed', total: 240, vendor_note: null, slot_start: '2026-11-30T02:30:00Z', missed_reason: null,
    buyer_name: 'Priya', society_name: 'Green Park Residency', line_count: 3, ...o },
  vendor,
  recipients: [r('v1', recipient)],
});

Deno.test('vendor_order_new: one push to the vendor, orders channel, new_order sound, order id in data', async () => {
  const { d, sent, inserted } = deps(newOrderCtx());
  const res = await handleNotify(req({ kind: 'vendor_order_new', ref: 'o9' }), d);
  assertEquals((await res.json()).sent, 1);
  assertEquals(inserted[0]!.type, 'vendor_new_order');
  const m = sent[0]![0]!;
  assertEquals(m.title, 'New order from Priya · ₹240');
  assertEquals(m.body, 'Green Park, tomorrow morning (8:00 AM). Accept it before your visit.');
  assertEquals(m.channelId, 'orders');
  assertEquals(m.sound, 'new_order.wav');
  assertEquals(m.data.order_id, 'o9');
  assertEquals(m.data.type, 'vendor_new_order');
});

Deno.test('vendor_order_new: pushed at night too (transactional)', async () => {
  const { d, sent } = deps(newOrderCtx(), '2026-11-29T18:30:00Z');
  await handleNotify(req({ kind: 'vendor_order_new', ref: 'o9' }), d);
  assertEquals(sent.length, 1);
});

Deno.test('vendor_order_new: nothing once the order was cancelled or answered', async () => {
  const { d, sent } = deps(newOrderCtx({ status: 'cancelled' }));
  const res = await handleNotify(req({ kind: 'vendor_order_new', ref: 'o9' }), d);
  assertEquals((await res.json()).skipped, 'no_notification_for_event');
  assertEquals(sent.length, 0);
});

Deno.test('vendor_order_new: respects the vendor turning off order alerts', async () => {
  const { d, sent } = deps(newOrderCtx({}, { prefs: { vendor_requests: false } }));
  await handleNotify(req({ kind: 'vendor_order_new', ref: 'o9' }), d);
  assertEquals(sent.length, 0);
});
