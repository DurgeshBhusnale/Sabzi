import { json, type Env } from '../_shared/http.ts';
import { razorpayConfigured, type RazorpayApi } from '../_shared/razorpay.ts';

export type BeginResult = { payment_id: string; amount_paise: number; currency: 'INR'; role: 'buyer' | 'vendor' } | { error: string };

export type CreateOrderDeps = {
  env: Env;
  /** begin_membership_payment() run with the caller's own JWT: every rule (role, switch, plan, cap, rate) is in SQL. */
  begin: (authHeader: string) => Promise<BeginResult>;
  /** Service role: store Razorpay's order id on our payment row. */
  attach: (paymentId: string, orderId: string) => Promise<void>;
  api: RazorpayApi;
};

/**
 * Membership checkout, step 1 (spec §6). The amount is the plan price stored in our database; nothing in the
 * request body is read. Returns what Checkout.js needs.
 */
export async function handleCreateOrder(req: Request, deps: CreateOrderDeps): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return json({ error: 'unauthorized' }, 401);
  if (!razorpayConfigured(deps.env)) return json({ error: 'payments_not_configured' }, 503);

  const begun = await deps.begin(auth);
  if ('error' in begun) return json({ error: begun.error }, 400);

  let orderId: string;
  try {
    const order = await deps.api.createOrder({
      amount: begun.amount_paise,
      currency: 'INR',
      receipt: begun.payment_id,
      notes: { payment_id: begun.payment_id, role: begun.role },
    });
    orderId = order.id;
  } catch {
    return json({ error: 'gateway_error' }, 502);
  }
  await deps.attach(begun.payment_id, orderId);
  return json({ key_id: deps.env('RAZORPAY_KEY_ID'), order_id: orderId, amount_paise: begun.amount_paise, currency: 'INR' });
}
