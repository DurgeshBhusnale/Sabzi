/**
 * SESS-01: security headers for every admin / vendor / public page.
 * Sessions live in localStorage (supabase-js), so the CSP is what stops injected script from reaching them.
 * Adding a new external host (fonts, images, analytics)? Add it here, or the browser will block it.
 */
export type HeaderOpts = { supabaseUrl: string; dev: boolean };

const RAZORPAY_CHECKOUT = 'https://checkout.razorpay.com';
const RAZORPAY_API = 'https://api.razorpay.com';

export function contentSecurityPolicy({ supabaseUrl, dev }: HeaderOpts): string {
  const supa = new URL(supabaseUrl);
  const supaHttp = supa.origin;
  const supaWs = `${supa.protocol === 'https:' ? 'wss:' : 'ws:'}//${supa.host}`;
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    // Next.js inlines its bootstrap scripts; dev mode also needs eval for fast refresh.
    // Razorpay Checkout.js (membership payments) loads from checkout.razorpay.com and frames api.razorpay.com.
    'script-src': ["'self'", "'unsafe-inline'", RAZORPAY_CHECKOUT, ...(dev ? ["'unsafe-eval'"] : [])],
    'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    'font-src': ["'self'", 'data:', 'https://fonts.gstatic.com'],
    'img-src': ["'self'", 'data:', 'blob:', supaHttp],
    'media-src': ["'self'", 'blob:'],
    'connect-src': ["'self'", supaHttp, supaWs, RAZORPAY_CHECKOUT, RAZORPAY_API, 'https://lumberjack.razorpay.com', ...(dev ? ['ws:'] : [])],
    'frame-src': ["'self'", 'blob:', RAZORPAY_CHECKOUT, RAZORPAY_API],
    'worker-src': ["'self'", 'blob:'],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  };
  const csp = Object.entries(directives).map(([k, v]) => `${k} ${v.join(' ')}`);
  if (!dev) csp.push('upgrade-insecure-requests');
  return csp.join('; ');
}

export function securityHeaders(opts: HeaderOpts): { key: string; value: string }[] {
  return [
    { key: 'Content-Security-Policy', value: contentSecurityPolicy(opts) },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Permissions-Policy', value: `camera=(), microphone=(), geolocation=(), payment=(self "${RAZORPAY_CHECKOUT}" "${RAZORPAY_API}"), usb=()` },
    ...(opts.dev ? [] : [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]),
  ];
}
