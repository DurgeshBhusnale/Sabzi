import { confirmPaymentSchema } from '@sabzi/shared/membership.ts';
import { json, type Env } from '../_shared/http.ts';
import { razorpayConfigured, verifyCheckoutSignature, type RazorpayApi } from '../_shared/razorpay.ts';

export type ConfirmDeps = {
  env: Env;
  /** The signed-in user's id from their JWT, or null. */
  userId: (authHeader: string) => Promise<string | null>;
  api: RazorpayApi;
  /** Service role: activate_payment(order, payment, amount) → activated | already | mismatch | unknown_order */
  activate: (orderId: string, paymentId: string, amountPaise: number) => Promise<string>;
};

/**
 * Membership checkout, step 2 (fast path; the webhook is the reliable path). The app's ids are only a hint:
 * we check Razorpay's signature with our key secret, then fetch the payment from Razorpay's API and require it to be
 * captured, for this order. activate_payment compares the amount with what we stored.
 */
export async function handleConfirm(req: Request, deps: ConfirmDeps): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ') || !(await deps.userId(auth))) return json({ error: 'unauthorized' }, 401);
  const parsed = confirmPaymentSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: 'invalid_body' }, 400);
  if (!razorpayConfigured(deps.env)) return json({ error: 'payments_not_configured' }, 503);

  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = parsed.data;
  if (!(await verifyCheckoutSignature(orderId, paymentId, signature, deps.env('RAZORPAY_KEY_SECRET')!))) {
    return json({ error: 'bad_signature' }, 400);
  }

  let payment;
  try {
    payment = await deps.api.fetchPayment(paymentId);
  } catch {
    return json({ error: 'gateway_error' }, 502);
  }
  if (payment.order_id !== orderId) return json({ error: 'order_mismatch' }, 409);
  if (payment.status !== 'captured') return json({ error: 'not_captured' }, 409);

  const result = await deps.activate(orderId, paymentId, payment.amount);
  if (result === 'activated' || result === 'already') return json({ result });
  if (result === 'unknown_order') return json({ error: 'unknown_order' }, 404);
  return json({ error: result }, 409);
}
