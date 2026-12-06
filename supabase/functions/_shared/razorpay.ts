import { safeEqual, type Env } from './http.ts';

/**
 * Razorpay helpers (membership payments, spec §6). The key secret and webhook secret live only in edge function
 * secrets: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET.
 */

/** HMAC-SHA256 of `content`, lowercase hex (Razorpay's signature format). */
export async function hmacHex(secret: string, content: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(content)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Checkout handler signature: HMAC(order_id|payment_id, key secret). */
export async function verifyCheckoutSignature(orderId: string, paymentId: string, signature: string, keySecret: string): Promise<boolean> {
  return safeEqual(await hmacHex(keySecret, `${orderId}|${paymentId}`), signature);
}

/** X-Razorpay-Signature: HMAC(raw request body, webhook secret). */
export async function verifyWebhookSignature(rawBody: string, signature: string | null, webhookSecret: string): Promise<boolean> {
  if (!signature) return false;
  return safeEqual(await hmacHex(webhookSecret, rawBody), signature);
}

export type RazorpayPayment = { id: string; order_id: string; amount: number; status: string };

export type RazorpayApi = {
  createOrder(a: { amount: number; currency: 'INR'; receipt: string; notes: Record<string, string> }): Promise<{ id: string }>;
  fetchPayment(id: string): Promise<RazorpayPayment>;
};

export function razorpayConfigured(env: Env): boolean {
  return Boolean(env('RAZORPAY_KEY_ID') && env('RAZORPAY_KEY_SECRET'));
}

const BASE = 'https://api.razorpay.com/v1';

export function razorpayApi(env: Env, f: typeof fetch = fetch): RazorpayApi {
  const auth = () => `Basic ${btoa(`${env('RAZORPAY_KEY_ID') ?? ''}:${env('RAZORPAY_KEY_SECRET') ?? ''}`)}`;
  const call = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
    const res = await f(`${BASE}${path}`, {
      ...init,
      headers: { Authorization: auth(), 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    });
    // Never echo Razorpay's body: it can contain customer details.
    if (!res.ok) throw new Error(`razorpay_${res.status}`);
    return (await res.json()) as T;
  };
  return {
    createOrder: (a) => call<{ id: string }>('/orders', { method: 'POST', body: JSON.stringify(a) }),
    fetchPayment: (id) => call<RazorpayPayment>(`/payments/${encodeURIComponent(id)}`),
  };
}
