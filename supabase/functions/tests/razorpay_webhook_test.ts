import { assertEquals } from '@std/assert';
import { hmacHex } from '../_shared/razorpay.ts';
import { handleRazorpayWebhook, type WebhookDeps } from '../razorpay-webhook/handler.ts';

const SECRET = 'hook_secret';
const env = (k: string) => (k === 'RAZORPAY_WEBHOOK_SECRET' ? SECRET : undefined);

const captured = {
  event: 'payment.captured',
  payload: { payment: { entity: { id: 'pay_ABCDEFGHIJKLMN', order_id: 'order_ABCDEFGHIJKLMN', amount: 9900, status: 'captured' } } },
};
const failed = {
  event: 'payment.failed',
  payload: { payment: { entity: { id: 'pay_ABCDEFGHIJKLMN', order_id: 'order_ABCDEFGHIJKLMN', amount: 9900, status: 'failed', error_description: 'Payment declined by bank' } } },
};
const refunded = {
  event: 'refund.processed',
  payload: { refund: { entity: { id: 'rfnd_1', payment_id: 'pay_ABCDEFGHIJKLMN', amount: 4900 } } },
};

async function req(body: unknown, opts: { eventId?: string | null; secret?: string; signedBody?: string } = {}) {
  const raw = JSON.stringify(body);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (opts.secret !== '') headers['X-Razorpay-Signature'] = await hmacHex(opts.secret ?? SECRET, opts.signedBody ?? raw);
  if (opts.eventId !== null) headers['X-Razorpay-Event-Id'] = opts.eventId ?? 'evt_1';
  return new Request('http://x', { method: 'POST', headers, body: raw });
}

function deps(over: Partial<WebhookDeps> = {}) {
  const seen = new Set<string>();
  const calls = { activate: [] as unknown[][], failed: [] as unknown[][], refunded: [] as unknown[][], forgot: [] as string[] };
  const d: WebhookDeps = {
    env,
    log: () => {},
    record: (id) => {
      if (seen.has(id)) return Promise.resolve(false);
      seen.add(id);
      return Promise.resolve(true);
    },
    forget: (id) => {
      seen.delete(id);
      calls.forgot.push(id);
      return Promise.resolve();
    },
    activate: (...a) => {
      calls.activate.push(a);
      return Promise.resolve('activated');
    },
    failed: (...a) => {
      calls.failed.push(a);
      return Promise.resolve();
    },
    refunded: (...a) => {
      calls.refunded.push(a);
      return Promise.resolve();
    },
    ...over,
  };
  return { d, calls };
}

Deno.test('webhook: a signed payment.captured activates once', async () => {
  const { d, calls } = deps();
  const res = await handleRazorpayWebhook(await req(captured), d);
  assertEquals(res.status, 200);
  assertEquals(calls.activate, [['order_ABCDEFGHIJKLMN', 'pay_ABCDEFGHIJKLMN', 9900]]);
});

Deno.test('webhook: a repeated event id is acknowledged but not processed again', async () => {
  const { d, calls } = deps();
  await handleRazorpayWebhook(await req(captured), d);
  const res = await handleRazorpayWebhook(await req(captured), d);
  assertEquals(res.status, 200);
  assertEquals((await res.json()).duplicate, true);
  assertEquals(calls.activate.length, 1);
});

Deno.test('webhook: a signature over a different body → 401', async () => {
  const { d, calls } = deps();
  const res = await handleRazorpayWebhook(await req(captured, { signedBody: '{"event":"other"}' }), d);
  assertEquals(res.status, 401);
  assertEquals(calls.activate.length, 0);
});

Deno.test('webhook: no signature header → 401', async () => {
  const { d } = deps();
  assertEquals((await handleRazorpayWebhook(await req(captured, { secret: '' }), d)).status, 401);
});

Deno.test('webhook: no webhook secret configured → 503', async () => {
  const { d } = deps({ env: () => undefined });
  assertEquals((await handleRazorpayWebhook(await req(captured), d)).status, 503);
});

Deno.test('webhook: no event id → 400', async () => {
  const { d } = deps();
  assertEquals((await handleRazorpayWebhook(await req(captured, { eventId: null }), d)).status, 400);
});

Deno.test('webhook: refund.processed records the refunded amount', async () => {
  const { d, calls } = deps();
  await handleRazorpayWebhook(await req(refunded, { eventId: 'evt_r' }), d);
  assertEquals(calls.refunded, [['pay_ABCDEFGHIJKLMN', 4900]]);
});

Deno.test('webhook: payment.failed marks the payment failed', async () => {
  const { d, calls } = deps();
  await handleRazorpayWebhook(await req(failed, { eventId: 'evt_f' }), d);
  assertEquals(calls.failed, [['order_ABCDEFGHIJKLMN', 'Payment declined by bank']]);
});

Deno.test('webhook: an event we do not use → 200 and nothing called', async () => {
  const { d, calls } = deps();
  const res = await handleRazorpayWebhook(await req({ event: 'payment.authorized', payload: {} }, { eventId: 'evt_x' }), d);
  assertEquals(res.status, 200);
  assertEquals(calls.activate.length + calls.failed.length + calls.refunded.length, 0);
});

Deno.test('webhook: if processing fails the event is forgotten so Razorpay can retry', async () => {
  const { d, calls } = deps({ activate: () => Promise.reject(new Error('db down')) });
  const res = await handleRazorpayWebhook(await req(captured, { eventId: 'evt_retry' }), d);
  assertEquals(res.status, 500);
  assertEquals(calls.forgot, ['evt_retry']);
});
