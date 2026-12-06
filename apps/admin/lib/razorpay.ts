'use client';
import { confirmPaymentSchema, type CheckoutResult } from '@sabzi/shared/membership';
import { lightColors } from '@sabzi/shared/tokens';

/** Razorpay Checkout.js on our own pages (/pay for the app, /vendor/membership). Host allowed in securityHeaders.ts. */
const SRC = 'https://checkout.razorpay.com/v1/checkout.js';

type RazorpayResponse = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type RazorpayInstance = { open(): void; on(event: 'payment.failed', cb: (r: { error?: { description?: string } }) => void): void };
type RazorpayCtor = new (options: Record<string, unknown>) => RazorpayInstance;

let loading: Promise<void> | null = null;

export function loadCheckout(): Promise<void> {
  if ((window as unknown as { Razorpay?: RazorpayCtor }).Razorpay) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SRC;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      loading = null;
      reject(new Error('checkout_unavailable'));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export type CheckoutOptions = { key: string; orderId: string; name: string; description: string; prefillContact?: string };

/**
 * Opens Razorpay Checkout. Resolves once: success (ids checked), or when the user closes it (failed with the last
 * reason if an attempt failed, else cancelled). A failed attempt keeps the modal open so the user can retry.
 */
export function openCheckout(o: CheckoutOptions): Promise<CheckoutResult> {
  const Razorpay = (window as unknown as { Razorpay: RazorpayCtor }).Razorpay;
  return new Promise((resolve) => {
    let lastFailure: string | null = null;
    const rzp = new Razorpay({
      key: o.key,
      order_id: o.orderId,
      name: o.name,
      description: o.description,
      prefill: o.prefillContact ? { contact: o.prefillContact } : undefined,
      theme: { color: lightColors.primary },
      handler: (r: RazorpayResponse) => {
        const ids = confirmPaymentSchema.safeParse(r);
        resolve(ids.success ? { status: 'success', ids: ids.data } : { status: 'failed', reason: 'invalid_response' });
      },
      modal: { ondismiss: () => resolve(lastFailure ? { status: 'failed', reason: lastFailure } : { status: 'cancelled' }) },
    });
    rzp.on('payment.failed', (r) => {
      lastFailure = r.error?.description ?? 'Payment failed';
    });
    rzp.open();
  });
}
