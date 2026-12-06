import { assertEquals } from '@std/assert';
import { hmacHex, verifyCheckoutSignature, verifyWebhookSignature, type RazorpayApi } from '../_shared/razorpay.ts';
import { withCors } from '../_shared/http.ts';
import { handleCreateOrder, type CreateOrderDeps } from '../payments-create-order/handler.ts';
import { handleConfirm, type ConfirmDeps } from '../payments-confirm/handler.ts';

const ENV: Record<string, string> = {
  RAZORPAY_KEY_ID: 'rzp_test_ABCDEFGHIJKLMN',
  RAZORPAY_KEY_SECRET: 'key_secret',
  RAZORPAY_WEBHOOK_SECRET: 'hook_secret',
};
const env = (k: string) => ENV[k];
const ORDER = 'order_ABCDEFGHIJKLMN';
const PAY = 'pay_ABCDEFGHIJKLMN';
const PAYMENT_ROW = '11111111-1111-4111-8111-111111111111';

const post = (body: unknown, auth = 'Bearer user-jwt') =>
  new Request('http://x', { method: 'POST', headers: { Authorization: auth, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

function api(payment: Partial<{ order_id: string; amount: number; status: string }> = {}) {
  const calls: { createOrder: unknown[]; fetchPayment: string[] } = { createOrder: [], fetchPayment: [] };
  const a: RazorpayApi = {
    createOrder: (o) => {
      calls.createOrder.push(o);
      return Promise.resolve({ id: ORDER });
    },
    fetchPayment: (id) => {
      calls.fetchPayment.push(id);
      return Promise.resolve({ id, order_id: ORDER, amount: 9900, status: 'captured', ...payment });
    },
  };
  return { api: a, calls };
}

// ---------------------------------------------------------------- signatures
Deno.test('hmacHex matches a known SHA-256 HMAC', async () => {
  assertEquals(await hmacHex('secret', 'a|b'), '8c8df7e38bfcb56516693c69ab8b28b82328b007ff30f842ef21b6e4cecdfd3c');
});

Deno.test('checkout signature: right one passes, one changed character fails', async () => {
  const sig = await hmacHex('key_secret', `${ORDER}|${PAY}`);
  assertEquals(await verifyCheckoutSignature(ORDER, PAY, sig, 'key_secret'), true);
  const bad = (sig[0] === 'a' ? 'b' : 'a') + sig.slice(1);
  assertEquals(await verifyCheckoutSignature(ORDER, PAY, bad, 'key_secret'), false);
});

Deno.test('webhook signature is over the raw body', async () => {
  const body = '{"event":"payment.captured"}';
  const sig = await hmacHex('hook_secret', body);
  assertEquals(await verifyWebhookSignature(body, sig, 'hook_secret'), true);
  assertEquals(await verifyWebhookSignature(body + ' ', sig, 'hook_secret'), false);
  assertEquals(await verifyWebhookSignature(body, null, 'hook_secret'), false);
});

// ---------------------------------------------------------------- create order
function createDeps(over: Partial<CreateOrderDeps> = {}) {
  const attached: [string, string][] = [];
  const r = api();
  const deps: CreateOrderDeps = {
    env,
    begin: () => Promise.resolve({ payment_id: PAYMENT_ROW, amount_paise: 9900, currency: 'INR', role: 'buyer' }),
    attach: (p, o) => {
      attached.push([p, o]);
      return Promise.resolve();
    },
    api: r.api,
    ...over,
  };
  return { deps, attached, calls: r.calls };
}

Deno.test('create-order: no Authorization → 401', async () => {
  const { deps, calls } = createDeps();
  const res = await handleCreateOrder(post({}, ''), deps);
  assertEquals(res.status, 401);
  assertEquals(calls.createOrder.length, 0);
});

Deno.test('create-order: a refusal from the database is passed on and nothing is created at Razorpay', async () => {
  const { deps, calls } = createDeps({ begin: () => Promise.resolve({ error: 'payments_disabled' }) });
  const res = await handleCreateOrder(post({}), deps);
  assertEquals(res.status, 400);
  assertEquals((await res.json()).error, 'payments_disabled');
  assertEquals(calls.createOrder.length, 0);
});

Deno.test('create-order: amount comes from the server; the request body is ignored', async () => {
  const { deps, attached, calls } = createDeps();
  const res = await handleCreateOrder(post({ amount: 1 }), deps);
  assertEquals(res.status, 200);
  const created = calls.createOrder[0] as { amount: number; receipt: string; currency: string };
  assertEquals(created.amount, 9900);
  assertEquals(created.receipt, PAYMENT_ROW);
  assertEquals(created.currency, 'INR');
  assertEquals(attached, [[PAYMENT_ROW, ORDER]]);
  assertEquals(await res.json(), { key_id: ENV.RAZORPAY_KEY_ID, order_id: ORDER, amount_paise: 9900, currency: 'INR' });
});

Deno.test('create-order: missing Razorpay keys → 503 payments_not_configured', async () => {
  const { deps } = createDeps({ env: () => undefined });
  const res = await handleCreateOrder(post({}), deps);
  assertEquals(res.status, 503);
  assertEquals((await res.json()).error, 'payments_not_configured');
});

Deno.test('create-order: Razorpay down → 502 and no order attached', async () => {
  const { deps, attached } = createDeps({
    api: { createOrder: () => Promise.reject(new Error('boom')), fetchPayment: () => Promise.reject(new Error('n/a')) },
  });
  const res = await handleCreateOrder(post({}), deps);
  assertEquals(res.status, 502);
  assertEquals(attached.length, 0);
});

// ---------------------------------------------------------------- confirm
async function confirmBody(signatureSecret = 'key_secret') {
  return { razorpay_order_id: ORDER, razorpay_payment_id: PAY, razorpay_signature: await hmacHex(signatureSecret, `${ORDER}|${PAY}`) };
}

function confirmDeps(payment: Partial<{ order_id: string; amount: number; status: string }> = {}, result = 'activated') {
  const activated: [string, string, number][] = [];
  const r = api(payment);
  const deps: ConfirmDeps = {
    env,
    userId: (auth) => Promise.resolve(auth === 'Bearer user-jwt' ? 'u1' : null),
    api: r.api,
    activate: (o, p, a) => {
      activated.push([o, p, a]);
      return Promise.resolve(result);
    },
  };
  return { deps, activated, calls: r.calls };
}

Deno.test('confirm: not signed in → 401', async () => {
  const { deps } = confirmDeps();
  assertEquals((await handleConfirm(post(await confirmBody(), 'Bearer nope'), deps)).status, 401);
});

Deno.test('confirm: a malformed body → 400 invalid_body', async () => {
  const { deps } = confirmDeps();
  const res = await handleConfirm(post({ razorpay_order_id: ORDER }), deps);
  assertEquals(res.status, 400);
  assertEquals((await res.json()).error, 'invalid_body');
});

Deno.test('confirm: a bad signature never activates', async () => {
  const { deps, activated, calls } = confirmDeps();
  const res = await handleConfirm(post(await confirmBody('wrong_secret')), deps);
  assertEquals(res.status, 400);
  assertEquals((await res.json()).error, 'bad_signature');
  assertEquals(activated.length, 0);
  assertEquals(calls.fetchPayment.length, 0);
});

Deno.test('confirm: Razorpay says not captured → 409 not_captured', async () => {
  const { deps, activated } = confirmDeps({ status: 'authorized' });
  const res = await handleConfirm(post(await confirmBody()), deps);
  assertEquals(res.status, 409);
  assertEquals((await res.json()).error, 'not_captured');
  assertEquals(activated.length, 0);
});

Deno.test('confirm: the payment belongs to another order → 409 order_mismatch', async () => {
  const { deps, activated } = confirmDeps({ order_id: 'order_ZZZZZZZZZZZZZZ' });
  const res = await handleConfirm(post(await confirmBody()), deps);
  assertEquals(res.status, 409);
  assertEquals((await res.json()).error, 'order_mismatch');
  assertEquals(activated.length, 0);
});

Deno.test('confirm: all checks pass → activate with the amount Razorpay reports', async () => {
  const { deps, activated, calls } = confirmDeps();
  const res = await handleConfirm(post(await confirmBody()), deps);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { result: 'activated' });
  assertEquals(calls.fetchPayment, [PAY]);
  assertEquals(activated, [[ORDER, PAY, 9900]]);
});

Deno.test('confirm: an amount mismatch from the database → 409 mismatch', async () => {
  const { deps } = confirmDeps({}, 'mismatch');
  const res = await handleConfirm(post(await confirmBody()), deps);
  assertEquals(res.status, 409);
  assertEquals((await res.json()).error, 'mismatch');
});

// ---------------------------------------------------------------- CORS
Deno.test('an unknown browser origin gets no CORS allow header', async () => {
  const { deps } = createDeps();
  const req = new Request('http://x', { method: 'POST', headers: { Origin: 'https://evil.example', Authorization: 'Bearer user-jwt' }, body: '{}' });
  const res = await withCors(req, (k) => (k === 'ALLOWED_ORIGINS' ? 'https://pheri.anchorlit.in' : env(k)), (r) => handleCreateOrder(r, deps));
  assertEquals(res.headers.get('Access-Control-Allow-Origin'), null);
});
