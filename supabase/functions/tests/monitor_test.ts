import { assert, assertEquals } from '@std/assert';
import { buildEnvelope, envelopeUrl, parseDsn, report, stackFrames, withMonitoring, type MonitorDeps } from '../_shared/monitor.ts';

const DSN = 'https://abc123@o42.ingest.de.sentry.io/4507';

function fakeDeps(dsn: string | undefined = DSN) {
  const sent: { url: string; body: string }[] = [];
  const deps: MonitorDeps = {
    env: (k) => (k === 'SENTRY_DSN' ? dsn : undefined),
    fetch: ((url: string, init: RequestInit) => {
      sent.push({ url, body: String(init.body) });
      return Promise.resolve(new Response('{}', { status: 200 }));
    }) as typeof fetch,
    now: () => new Date('2026-12-05T10:00:00Z'),
    id: () => 'e'.repeat(32),
  };
  return { deps, sent };
}

const parseEvent = (body: string) => JSON.parse(body.trim().split('\n')[2]!);

Deno.test('MON-01: DSN parsing accepts only a real https Sentry DSN', () => {
  assertEquals(parseDsn(DSN), { origin: 'https://o42.ingest.de.sentry.io', key: 'abc123', projectId: '4507' });
  assertEquals(envelopeUrl(parseDsn(DSN)!), 'https://o42.ingest.de.sentry.io/api/4507/envelope/?sentry_version=7&sentry_key=abc123');
  assertEquals(parseDsn(undefined), null);
  assertEquals(parseDsn('http://abc@o1.ingest.sentry.io/1'), null);
  assertEquals(parseDsn('https://o1.ingest.sentry.io/1'), null);
  assertEquals(parseDsn('not a url'), null);
});

Deno.test('MON-02: nothing is sent without SENTRY_DSN', async () => {
  const { deps, sent } = fakeDeps('');
  assertEquals(await report({ fn: 'notify', error: new Error('boom') }, deps), false);
  assertEquals(sent.length, 0);
});

Deno.test('MON-03: the envelope scrubs phone numbers, emails and tokens', () => {
  const err = new Error('send failed for +919876543210 / ramesh@example.com with Bearer abc.def');
  const body = buildEnvelope(parseDsn(DSN)!, { fn: 'send-sms-hook', error: err, extra: { phone: '+919876543210', kind: 'otp' } }, () => undefined, new Date(0), 'f'.repeat(32));
  assert(!body.includes('9876543210'));
  assert(!body.includes('ramesh@example.com'));
  assert(!body.includes('abc.def'));
  const ev = parseEvent(body);
  assertEquals(ev.tags.function, 'send-sms-hook');
  assertEquals(ev.extra, { phone: '[redacted]', kind: 'otp' });
  assertEquals(ev.exception.values[0].type, 'Error');
  assert(ev.exception.values[0].stacktrace.frames.length > 0);
});

Deno.test('MON-04: stack frames are parsed oldest first', () => {
  const frames = stackFrames('Error: x\n    at inner (file:///a/handler.ts:10:5)\n    at outer (file:///a/index.ts:3:1)');
  assertEquals(frames.map((f) => f.function), ['outer', 'inner']);
  assertEquals(frames[1]!.lineno, 10);
});

Deno.test('MON-05: withMonitoring reports a crash and answers a bare 500', async () => {
  const { deps, sent } = fakeDeps();
  const handler = withMonitoring('notify', () => Promise.reject(new Error('db down')), deps);
  const res = await handler(new Request('http://x/notify', { method: 'POST', body: '{"phone":"+919876543210"}' }));
  assertEquals(res.status, 500);
  assertEquals(await res.json(), { error: 'internal' });
  assertEquals(sent.length, 1);
  assert(sent[0]!.url.includes('/api/4507/envelope/'));
  assert(!sent[0]!.body.includes('9876543210'), 'request bodies are never sent');
  assertEquals(parseEvent(sent[0]!.body).exception.values[0].value, 'db down');
});

Deno.test('MON-06: 5xx answers are reported, everything else passes through', async () => {
  const { deps, sent } = fakeDeps();
  const ok = withMonitoring('notify', () => Promise.resolve(new Response('fine', { status: 200 })), deps);
  const bad = withMonitoring('notify', () => Promise.resolve(new Response('nope', { status: 401 })), deps);
  const down = withMonitoring('notify', () => Promise.resolve(new Response('x', { status: 503 })), deps);
  assertEquals(await (await ok(new Request('http://x'))).text(), 'fine');
  assertEquals((await bad(new Request('http://x'))).status, 401);
  assertEquals((await down(new Request('http://x'))).status, 503);
  assertEquals(sent.length, 1);
  assertEquals(parseEvent(sent[0]!.body).message.formatted, 'notify answered 503');
});

Deno.test('MON-07: a failing Sentry never breaks the function', async () => {
  const deps: MonitorDeps = { env: () => DSN, fetch: (() => Promise.reject(new Error('offline'))) as typeof fetch };
  const handler = withMonitoring('notify', () => Promise.reject(new Error('boom')), deps);
  assertEquals((await handler(new Request('http://x'))).status, 500);
});
