import { createClient } from '@supabase/supabase-js';
import { denoEnv } from '../_shared/http.ts';
import { withMonitoring } from '../_shared/monitor.ts';
import { handleStorageSweep } from './handler.ts';

const url = Deno.env.get('SUPABASE_URL')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(url, serviceKey);

Deno.serve(withMonitoring('storage-sweep', (req) =>
  handleStorageSweep(req, {
    env: denoEnv,
    log: console.log,
    listRecent: async (since) => {
      const { data, error } = await admin.rpc('storage_recent_uploads', { p_since: since.toISOString() });
      if (error) throw error;
      return (data ?? []) as { bucket_id: string; name: string }[];
    },
    readHead: async (bucket, name) => {
      // Only the first 16 bytes: Range request on the authenticated object endpoint.
      const path = name.split('/').map(encodeURIComponent).join('/');
      const res = await fetch(`${url}/storage/v1/object/authenticated/${bucket}/${path}`, {
        headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey, Range: 'bytes=0-15' },
      });
      if (!res.ok) return null;
      return new Uint8Array(await res.arrayBuffer()).subarray(0, 16);
    },
    remove: async (bucket, name) => {
      const { error } = await admin.storage.from(bucket).remove([name]);
      if (error) throw error;
    },
  }),
  { env: denoEnv, fetch },
));
