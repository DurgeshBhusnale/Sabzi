import { assertEquals, assertStringIncludes } from '@std/assert';
import { handleNotify, type Context, type ExpoMessage, type NotifyDeps } from '../notify/handler.ts';

// Membership (2026-12-05): expiry reminders, 3 days and 1 day before, and when it ends. Transactional (no quiet hours).
function deps(ctx: Context | null, now = '2026-12-10T17:30:00Z') {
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
const ctxFor = (reminder: 'd3' | 'd1' | 'expired', role: 'buyer' | 'vendor' = 'vendor'): Context => ({
  membership: { id: 'm1', role, ends_at: '2026-12-11T10:00:00Z', reminder },
  recipients: [{ user_id: 'v1', push_token: 'ExponentPushToken[v1]', prefs: { vendor_requests: false } }],
});

Deno.test('membership d1: "ends tomorrow", pushed even at night, with the membership id', async () => {
  const { d, sent, inserted } = deps(ctxFor('d1'), '2026-12-10T17:30:00Z'); // 23:00 IST
  const res = await handleNotify(req({ kind: 'membership', ref: 'm1' }), d);
  assertEquals((await res.json()).sent, 1);
  assertEquals(inserted[0]!.type, 'membership_expiring');
  assertEquals(inserted[0]!.payload.membership_id, 'm1');
  assertStringIncludes(sent[0]![0]!.title, 'tomorrow');
  assertStringIncludes(sent[0]![0]!.body, 'publishing your menu');
});

Deno.test('membership d3: "ends in 3 days"', async () => {
  const { d, sent } = deps(ctxFor('d3', 'buyer'));
  await handleNotify(req({ kind: 'membership', ref: 'm1' }), d);
  assertStringIncludes(sent[0]![0]!.title, '3 days');
  assertStringIncludes(sent[0]![0]!.body, 'ordering');
});

Deno.test('membership expired: "has ended"', async () => {
  const { d, inserted } = deps(ctxFor('expired'));
  await handleNotify(req({ kind: 'membership', ref: 'm1' }), d);
  assertEquals(inserted[0]!.type, 'membership_expired');
});
