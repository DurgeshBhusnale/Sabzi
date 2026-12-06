import { createClient } from '@supabase/supabase-js';
import { denoEnv, withCors } from '../_shared/http.ts';
import { razorpayApi } from '../_shared/razorpay.ts';
import { handleCreateOrder, type BeginResult } from './handler.ts';

const url = Deno.env.get('SUPABASE_URL')!;
const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

Deno.serve((req) =>
  withCors(req, denoEnv, (r) =>
    handleCreateOrder(r, {
      env: denoEnv,
      begin: async (authHeader) => {
        // The caller's own JWT: begin_membership_payment checks role, switch, plan, verification, cap and rate limit.
        const caller = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
        const { data, error } = await caller.rpc('begin_membership_payment');
        if (error) return { error: /^[a-z_]+$/.test(error.message) ? error.message : 'begin_failed' };
        return data as BeginResult;
      },
      attach: async (paymentId, orderId) => {
        const { error } = await admin.rpc('attach_razorpay_order', { p_payment_id: paymentId, p_order_id: orderId });
        if (error) throw error;
      },
      api: razorpayApi(denoEnv),
    })),
);
