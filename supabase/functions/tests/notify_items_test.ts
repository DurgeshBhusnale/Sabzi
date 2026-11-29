import { assertEquals, assertStringIncludes } from '@std/assert';
import { handleNotify, type Context, type ExpoMessage, type NotifyDeps } from '../notify/handler.ts';

// Vendor catalogue (2026-11-29): the vendor hears when the team approves or turns down an own product.
function deps(ctx: Context | null, now = '2026-11-29T17:30:00Z') {
  const sent: ExpoMessage[][] = [];
  const inserted: { user_id: string; type: string; payload: Record<string, unknown> }[] = [];
  const d: NotifyDeps = {
    env: (k) => ({ NOTIFY_SECRET: 's3cret' } as Record<string, string>)[k],
    now: () => new Date(now),
    sleep: () => Promise.resolve(),
    context: () => Promise.resolve(ctx),
    insertNotifications: (rows) => {
      inserted.push(...rows);
      return Promise.resolve(rows.map((_, i) => `n${i}`));
    },
    sendExpo: (b) => {
      sent.push(b);
      return Promise.resolve();
    },
  };
  return { d, sent, inserted };
}
const req = (body: unknown) => new Request('http://x/notify', { method: 'POST', body: JSON.stringify(body), headers: { 'x-notify-secret': 's3cret' } });
const ctxFor = (status: 'approved' | 'rejected' | 'pending', reason: string | null = null): Context => ({
  item: { id: 'i1', name: 'Ragi sprouts', status: status as 'approved', reason },
  vendor: { id: 'v1', display_name: 'Sunita Fresh', verified: true },
  recipients: [{ user_id: 'v1', push_token: 'ExponentPushToken[v1]', prefs: { vendor_requests: false } }],
});

Deno.test('item_review approved: vendor gets "is live" with the item id, even in quiet hours', async () => {
  const { d, sent, inserted } = deps(ctxFor('approved'), '2026-11-29T17:30:00Z'); // 23:00 IST
  const res = await handleNotify(req({ kind: 'item_review', ref: 'i1' }), d);
  assertEquals((await res.json()).sent, 1);
  assertEquals(inserted[0]!.type, 'vendor_item_review');
  assertEquals(sent[0]![0]!.title, 'Ragi sprouts is live');
  assertEquals(sent[0]![0]!.data.item_id, 'i1');
});

Deno.test('item_review rejected: the reason is in the message', async () => {
  const { d, sent } = deps(ctxFor('rejected', 'Please add a clear photo.'));
  await handleNotify(req({ kind: 'item_review', ref: 'i1' }), d);
  assertEquals(sent[0]![0]!.title, 'Ragi sprouts was not approved');
  assertStringIncludes(sent[0]![0]!.body, 'Please add a clear photo.');
});

Deno.test('item_review for a product back in review sends nothing', async () => {
  const { d, sent } = deps(ctxFor('pending'));
  const res = await handleNotify(req({ kind: 'item_review', ref: 'i1' }), d);
  assertEquals((await res.json()).skipped, 'no_notification_for_event');
  assertEquals(sent.length, 0);
});
