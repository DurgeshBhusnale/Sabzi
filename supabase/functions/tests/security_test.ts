import { assert, assertEquals } from '@std/assert';
import { corsFor, json, withCors } from '../_shared/http.ts';
import { signWebhook, verifyWebhook } from '../_shared/webhook.ts';
import { handleSendSms } from '../send-sms-hook/handler.ts';

const env = (vals: Record<string, string>) => (k: string) => vals[k];
const ok = () => Promise.resolve(json({ ok: true }));

// ---------------------------------------------------------------- CONF-01 CORS allow-list
Deno.test('CONF-01: CORS echoes only an allowed origin, never *', () => {
  const e = env({ ALLOWED_ORIGINS: 'https://pheri.anchorlit.in, https://admin.example' });
  assertEquals(corsFor('https://pheri.anchorlit.in', e)['Access-Control-Allow-Origin'], 'https://pheri.anchorlit.in');
  assertEquals(corsFor('https://admin.example', e)['Access-Control-Allow-Origin'], 'https://admin.example');
  assertEquals(corsFor('https://evil.example', e)['Access-Control-Allow-Origin'], undefined);
  assertEquals(corsFor('http://localhost:3000', e)['Access-Control-Allow-Origin'], undefined, 'localhost not allowed once a list is set');
  assertEquals(corsFor(null, e), {}, 'native app / server calls get no CORS headers');
});

Deno.test('CONF-01: with no ALLOWED_ORIGINS only localhost is allowed (local dev)', () => {
  const e = env({});
  assertEquals(corsFor('http://localhost:3000', e)['Access-Control-Allow-Origin'], 'http://localhost:3000');
  assertEquals(corsFor('http://127.0.0.1:3000', e)['Access-Control-Allow-Origin'], 'http://127.0.0.1:3000');
  assertEquals(corsFor('https://evil.example', e)['Access-Control-Allow-Origin'], undefined);
  assertEquals(corsFor('http://localhost.evil.example', e)['Access-Control-Allow-Origin'], undefined);
});

Deno.test('CONF-01: preflight from an unknown origin is refused; allowed origin gets 204', async () => {
  const e = env({ ALLOWED_ORIGINS: 'https://pheri.anchorlit.in' });
  const bad = await withCors(new Request('http://x', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } }), e, ok);
  assertEquals(bad.status, 403);
  assertEquals(bad.headers.get('Access-Control-Allow-Origin'), null);
  const good = await withCors(new Request('http://x', { method: 'OPTIONS', headers: { Origin: 'https://pheri.anchorlit.in' } }), e, ok);
  assertEquals(good.status, 204);
  assertEquals(good.headers.get('Access-Control-Allow-Origin'), 'https://pheri.anchorlit.in');
});

Deno.test('CONF-01: responses carry CORS only for allowed origins; json() itself has none', async () => {
  assertEquals(json({}).headers.get('Access-Control-Allow-Origin'), null);
  const e = env({ ALLOWED_ORIGINS: 'https://pheri.anchorlit.in' });
  const res = await withCors(new Request('http://x', { method: 'POST', headers: { Origin: 'https://pheri.anchorlit.in' } }), e, ok);
  assertEquals(res.status, 200);
  assertEquals(res.headers.get('Access-Control-Allow-Origin'), 'https://pheri.anchorlit.in');
  assertEquals(res.headers.get('Content-Type'), 'application/json');
  const evil = await withCors(new Request('http://x', { method: 'POST', headers: { Origin: 'https://evil.example' } }), e, ok);
  assertEquals(evil.headers.get('Access-Control-Allow-Origin'), null);
});

// ---------------------------------------------------------------- CONF-02 webhook signature + replay
const SECRET = 'v1,whsec_' + btoa('secret-secret-secret');

async function hook(body: string, id = 'msg_replay'): Promise<Request> {
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = await signWebhook(SECRET, id, ts, body);
  return new Request('http://x', { method: 'POST', body, headers: { 'webhook-id': id, 'webhook-timestamp': ts, 'webhook-signature': sig } });
}

Deno.test('CONF-02: verifyWebhook accepts the right signature among several and rejects tampering', async () => {
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = await signWebhook(SECRET, 'm1', ts, 'b');
  assert(await verifyWebhook(SECRET, new Headers({ 'webhook-id': 'm1', 'webhook-timestamp': ts, 'webhook-signature': `v1,AAAA ${sig}` }), 'b'));
  assert(!(await verifyWebhook(SECRET, new Headers({ 'webhook-id': 'm1', 'webhook-timestamp': ts, 'webhook-signature': sig.slice(0, -2) + 'xx' }), 'b')));
  assert(!(await verifyWebhook(SECRET, new Headers({ 'webhook-id': 'm2', 'webhook-timestamp': ts, 'webhook-signature': sig }), 'b')));
});

Deno.test('CONF-02: a replayed SMS hook is refused and sends nothing', async () => {
  const seen = new Set<string>();
  let sends = 0;
  const deps = {
    env: env({ SEND_SMS_HOOK_SECRET: SECRET, MSG91_AUTH_KEY: 'k', MSG91_TEMPLATE_ID: 't' }),
    fetch: () => {
      sends++;
      return Promise.resolve(new Response('{}'));
    },
    blockedUntil: () => Promise.resolve(null),
    firstSeen: (id: string) => Promise.resolve(seen.has(id) ? false : (seen.add(id), true)),
  };
  const body = JSON.stringify({ user: { phone: '919999900021' }, sms: { otp: '123456' } });
  const req = await hook(body);
  const first = await handleSendSms(req.clone(), deps);
  assertEquals(first.status, 200);
  const replay = await handleSendSms(req.clone(), deps);
  assertEquals(replay.status, 409);
  assertEquals(sends, 1);
});

Deno.test('CONF-02: a bad signature is rejected before the replay store is touched', async () => {
  let touched = 0;
  const res = await handleSendSms(new Request('http://x', { method: 'POST', body: '{}' }), {
    env: env({ SEND_SMS_HOOK_SECRET: SECRET }),
    fetch,
    blockedUntil: () => Promise.resolve(null),
    firstSeen: () => {
      touched++;
      return Promise.resolve(true);
    },
  });
  assertEquals(res.status, 401);
  assertEquals(touched, 0);
});
