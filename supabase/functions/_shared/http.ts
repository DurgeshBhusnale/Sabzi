export type Env = (key: string) => string | undefined;
export const denoEnv: Env = (key) => Deno.env.get(key);

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/**
 * CONF-01: CORS only for known web origins (never `*`). `ALLOWED_ORIGINS` is a comma-separated list, e.g.
 * "https://pheri.anchorlit.in". When it is unset (local dev) only localhost may call from a browser.
 * The mobile app and server-to-server calls send no Origin and are unaffected.
 */
export function corsFor(origin: string | null, env: Env): Record<string, string> {
  if (!origin) return {};
  const list = (env('ALLOWED_ORIGINS') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const ok = list.length > 0 ? list.includes(origin) : LOCAL_ORIGIN.test(origin);
  if (!ok) return { Vary: 'Origin' };
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

/** Answers preflight and adds CORS headers for allowed origins around a handler. */
export async function withCors(req: Request, env: Env, handler: (req: Request) => Promise<Response>): Promise<Response> {
  const cors = corsFor(req.headers.get('Origin'), env);
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: cors['Access-Control-Allow-Origin'] ? 204 : 403, headers: cors });
  }
  const res = await handler(req);
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(cors)) headers.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

/** Constant-time string compare for shared secrets (no early exit on the first differing byte). */
export function safeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}
