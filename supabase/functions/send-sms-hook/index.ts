import { createClient } from '@supabase/supabase-js';
import { denoEnv } from '../_shared/http.ts';
import { withMonitoring } from '../_shared/monitor.ts';
import { handleSendSms } from './handler.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

Deno.serve(withMonitoring('send-sms-hook', (req) =>
  handleSendSms(req, {
    env: denoEnv,
    fetch,
    log: console.log,
    firstSeen: async (id) => {
      const { data, error } = await admin.rpc('webhook_first_seen', { p_id: id });
      return !error && data === true;
    },
    blockedUntil: async (phone) => {
      const { data } = await admin.rpc('otp_blocked_until', { p_phone: phone });
      return (data as string | null) ?? null;
    },
  }),
  { env: denoEnv, fetch },
));
