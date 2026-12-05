import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, securityHeaders } from '../lib/securityHeaders';

const prod = { supabaseUrl: 'https://abc.supabase.co', dev: false };

describe('SESS-01 security headers', () => {
  it('locks scripts, framing, plugins and forms to this site', () => {
    const csp = contentSecurityPolicy(prod);
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    // Membership payments (2026-12-05): Razorpay Checkout.js is the only outside script.
    expect(csp).toMatch(/script-src 'self' 'unsafe-inline' https:\/\/checkout\.razorpay\.com(;|$)/);
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).toContain('upgrade-insecure-requests');
  });

  it('allows the Supabase project for API, realtime and images only', () => {
    const csp = contentSecurityPolicy(prod);
    expect(csp).toContain("connect-src 'self' https://abc.supabase.co wss://abc.supabase.co");
    expect(csp).toContain("img-src 'self' data: blob: https://abc.supabase.co");
    expect(csp).not.toMatch(/\*(?!\.)/);
  });

  it('relaxes only what Next dev mode needs', () => {
    const csp = contentSecurityPolicy({ supabaseUrl: 'http://127.0.0.1:54321', dev: true });
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).toContain('ws://127.0.0.1:54321');
    expect(csp).not.toContain('upgrade-insecure-requests');
  });

  it('sends the standard hardening headers', () => {
    const h = Object.fromEntries(securityHeaders(prod).map((x) => [x.key, x.value]));
    expect(h['X-Content-Type-Options']).toBe('nosniff');
    expect(h['X-Frame-Options']).toBe('DENY');
    expect(h['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(h['Strict-Transport-Security']).toContain('max-age=');
    expect(h['Permissions-Policy']).toContain('camera=()');
  });

  it('next.config applies the headers to every route', () => {
    const cfg = readFileSync(join(__dirname, '../next.config.ts'), 'utf8');
    expect(cfg).toContain("source: '/:path*'");
    expect(cfg).toContain('securityHeaders(');
  });
});

describe('SESS-02 PKCE', () => {
  it('the browser Supabase client uses the PKCE flow', () => {
    const src = readFileSync(join(__dirname, '../lib/supabase.ts'), 'utf8');
    expect(src).toContain("flowType: 'pkce'");
  });
});
