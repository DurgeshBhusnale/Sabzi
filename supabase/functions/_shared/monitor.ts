import { scrubSensitiveText, scrubSensitiveValue } from '@sabzi/shared/analytics.ts';
import type { Env } from './http.ts';

/**
 * Error reporting for edge functions: a crash (or a 5xx answer) is sent to Sentry as one small event over
 * its plain HTTP "envelope" API, so no SDK is bundled into the functions. Off unless the `SENTRY_DSN`
 * function secret is set. Same privacy rules as the app and website (DECISIONS 2026-12-05): no request
 * bodies, headers or IPs; phone numbers, emails and tokens are scrubbed from the message and stack.
 */

export type Dsn = { origin: string; key: string; projectId: string };

export function parseDsn(dsn: string | undefined | null): Dsn | null {
  if (!dsn) return null;
  try {
    const u = new URL(dsn);
    const projectId = u.pathname.replace(/^\/+|\/+$/g, '');
    if (u.protocol !== 'https:' || !u.username || !/^\d+$/.test(projectId)) return null;
    return { origin: u.origin, key: u.username, projectId };
  } catch {
    return null;
  }
}

export const envelopeUrl = (d: Dsn) => `${d.origin}/api/${d.projectId}/envelope/?sentry_version=7&sentry_key=${d.key}`;

type Frame = { function?: string; filename?: string; lineno?: number; colno?: number; in_app: boolean };

/** V8 stack lines ("at fn (file:line:col)") as Sentry frames, oldest call first, as Sentry expects. */
export function stackFrames(stack: string | undefined): Frame[] {
  if (!stack) return [];
  const frames: Frame[] = [];
  for (const line of stack.split('\n').slice(1, 40)) {
    const m = /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/.exec(line);
    if (!m) continue;
    const filename = scrubSensitiveText(m[2]!);
    frames.push({ function: m[1] ?? '<anonymous>', filename, lineno: Number(m[3]), colno: Number(m[4]), in_app: !/node_modules|deno\.land|jsr\.io|esm\.sh|ext:/.test(filename) });
  }
  return frames.reverse();
}

export type ReportInput = { fn: string; error?: unknown; message?: string; status?: number; extra?: Record<string, unknown> };

export function buildEnvelope(d: Dsn, input: ReportInput, env: Env, now: Date, eventId: string): string {
  const err = input.error instanceof Error ? input.error : input.error !== undefined ? new Error(String(input.error)) : null;
  const event = {
    event_id: eventId,
    timestamp: now.getTime() / 1000,
    platform: 'javascript',
    level: 'error',
    logger: 'edge-function',
    environment: env('SENTRY_ENVIRONMENT') ?? env('APP_ENV') ?? 'production',
    server_name: input.fn,
    tags: { function: input.fn, runtime: 'supabase-edge', ...(input.status ? { status: String(input.status) } : {}) },
    extra: input.extra ? scrubSensitiveValue(input.extra) : undefined,
    ...(err
      ? { exception: { values: [{ type: err.name || 'Error', value: scrubSensitiveText(err.message || 'Error'), stacktrace: { frames: stackFrames(err.stack) }, mechanism: { type: 'edge-function', handled: false } }] } }
      : { message: { formatted: scrubSensitiveText(input.message ?? `${input.fn} failed`) } }),
  };
  const header = { event_id: eventId, sent_at: now.toISOString(), dsn: `${d.origin.replace('://', `://${d.key}@`)}/${d.projectId}` };
  const body = JSON.stringify(event);
  return `${JSON.stringify(header)}\n${JSON.stringify({ type: 'event', content_type: 'application/json', length: new TextEncoder().encode(body).length })}\n${body}\n`;
}

export type MonitorDeps = { env: Env; fetch: typeof fetch; now?: () => Date; id?: () => string };

const newId = () => crypto.randomUUID().replace(/-/g, '');

/** Sends one report; never throws and gives up after 2 seconds, so reporting cannot hang a function. */
export async function report(input: ReportInput, deps: MonitorDeps): Promise<boolean> {
  const d = parseDsn(deps.env('SENTRY_DSN'));
  if (!d) return false;
  try {
    const res = await deps.fetch(envelopeUrl(d), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-sentry-envelope' },
      body: buildEnvelope(d, input, deps.env, (deps.now ?? (() => new Date()))(), (deps.id ?? newId)()),
      signal: AbortSignal.timeout(2000),
    });
    await res.body?.cancel();
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Wraps a function's handler: an uncaught error is reported and answered with a plain 500 (no details),
 * and a 5xx answer the handler chose is reported too. Every other answer passes through untouched.
 */
export function withMonitoring(fn: string, handler: (req: Request) => Promise<Response>, deps: MonitorDeps): (req: Request) => Promise<Response> {
  return async (req) => {
    let res: Response;
    try {
      res = await handler(req);
    } catch (error) {
      await report({ fn, error, extra: { method: req.method } }, deps);
      return new Response(JSON.stringify({ error: 'internal' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
    }
    if (res.status >= 500) await report({ fn, message: `${fn} answered ${res.status}`, status: res.status, extra: { method: req.method } }, deps);
    return res;
  };
}
