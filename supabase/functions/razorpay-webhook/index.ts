import { createClient } from '@supabase/supabase-js';
import { denoEnv } from '../_shared/http.ts';
import { handleRazorpayWebhook } from './handler.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const rpc = async <T>(fn: string, args: Record<string, unknown>): Promise<T> => {
  const { data, error } = await admin.rpc(fn, args);
  if (error) throw error;
  return data as T;
};

// Server to server: no CORS, no JWT (verify_jwt = false); the Razorpay signature is the authentication.
Deno.serve((req) =>
  handleRazorpayWebhook(req, {
    env: denoEnv,
    log: console.log,
    record: (id, type, payload) => rpc<boolean>('record_payment_event', { p_event_id: id, p_type: type, p_payload: payload }),
    forget: (id) => rpc<void>('forget_payment_event', { p_event_id: id }),
    activate: (o, p, a) => rpc<string>('activate_payment', { p_order_id: o, p_payment_id: p, p_amount_paise: a }),
    failed: (o, reason) => rpc<void>('mark_payment_failed', { p_order_id: o, p_reason: reason }),
    refunded: (p, a) => rpc<void>('mark_payment_refunded', { p_payment_id: p, p_refunded_paise: a }),
  }),
);
