import { json, type Env } from '../_shared/http.ts';
import { verifyWebhookSignature } from '../_shared/razorpay.ts';

export type WebhookDeps = {
  env: Env;
  log: (msg: string) => void;
  /** record_payment_event: true when this event id is new. */
  record: (eventId: string, type: string, payload: unknown) => Promise<boolean>;
  /** Drop the event record when processing failed, so Razorpay's retry is processed. */
  forget: (eventId: string) => Promise<void>;
  activate: (orderId: string, paymentId: string, amountPaise: number) => Promise<string>;
  failed: (orderId: string, reason: string) => Promise<void>;
  refunded: (paymentId: string, amountPaise: number) => Promise<void>;
};

type PaymentEntity = { id: string; order_id: string; amount: number; error_description?: string | null };
type RefundEntity = { id: string; payment_id: string; amount: number };
type Event = { event?: string; payload?: { payment?: { entity?: PaymentEntity }; refund?: { entity?: RefundEntity } } };

/**
 * Razorpay webhook (spec §6, the reliable path). Signature over the raw body with RAZORPAY_WEBHOOK_SECRET,
 * dedupe on X-Razorpay-Event-Id, then hand the result to SQL (which checks the amount and is idempotent).
 */
export async function handleRazorpayWebhook(req: Request, deps: WebhookDeps): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const secret = deps.env('RAZORPAY_WEBHOOK_SECRET');
  if (!secret) return json({ error: 'not_configured' }, 503);
  const raw = await req.text();
  if (!(await verifyWebhookSignature(raw, req.headers.get('X-Razorpay-Signature'), secret))) {
    return json({ error: 'bad_signature' }, 401);
  }
  const eventId = req.headers.get('X-Razorpay-Event-Id');
  if (!eventId) return json({ error: 'missing_event_id' }, 400);

  let event: Event;
  try {
    event = JSON.parse(raw) as Event;
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }
  const type = event.event ?? 'unknown';
  if (!(await deps.record(eventId, type, event))) return json({ duplicate: true });

  const payment = event.payload?.payment?.entity;
  const refund = event.payload?.refund?.entity;
  try {
    if ((type === 'payment.captured' || type === 'order.paid') && payment) {
      const result = await deps.activate(payment.order_id, payment.id, payment.amount);
      deps.log(`razorpay ${type} ${eventId} ${payment.order_id} → ${result}`);
    } else if (type === 'payment.failed' && payment) {
      await deps.failed(payment.order_id, payment.error_description ?? 'failed');
      deps.log(`razorpay ${type} ${eventId} ${payment.order_id}`);
    } else if (type === 'refund.processed' && refund) {
      await deps.refunded(refund.payment_id, refund.amount);
      deps.log(`razorpay ${type} ${eventId} ${refund.payment_id}`);
    } else {
      deps.log(`razorpay ${type} ${eventId} ignored`);
    }
  } catch {
    await deps.forget(eventId).catch(() => undefined);
    deps.log(`razorpay ${type} ${eventId} failed; will retry`);
    return json({ error: 'processing_failed' }, 500);
  }
  return json({ ok: true });
}
