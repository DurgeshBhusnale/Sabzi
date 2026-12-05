import { createClient } from '@supabase/supabase-js';
import { denoEnv, withCors } from '../_shared/http.ts';
import { razorpayApi } from '../_shared/razorpay.ts';
import { handleConfirm } from './handler.ts';

const url = Deno.env.get('SUPABASE_URL')!;
const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

Deno.serve((req) =>
  withCors(req, denoEnv, (r) =>
    handleConfirm(r, {
      env: denoEnv,
      userId: async (authHeader) => {
        const caller = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
        const { data } = await caller.auth.getUser();
        return data.user?.id ?? null;
      },
      api: razorpayApi(denoEnv),
      activate: async (orderId, paymentId, amount) => {
        const { data, error } = await admin.rpc('activate_payment', {
          p_order_id: orderId, p_payment_id: paymentId, p_amount_paise: amount,
        });
        if (error) throw error;
        return data as string;
      },
    })),
);
