import { z } from 'zod';
import { json, safeEqual, type Env } from '../_shared/http.ts';

/** Allowed file kinds per bucket; must match the buckets' allowed_mime_types. */
export const BUCKET_KINDS: Record<string, readonly FileKind[]> = {
  'vendor-photos': ['jpeg', 'png', 'webp'],
  'stock-photos': ['jpeg'],
  'item-images': ['jpeg', 'png', 'webp'],
  'pmc-docs': ['jpeg', 'png', 'pdf'],
  'report-photos': ['jpeg', 'png'],
};

export type FileKind = 'jpeg' | 'png' | 'webp' | 'pdf';

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));

/** What the file really is, from its first bytes (null if none of the allowed kinds). */
export function sniff(head: Uint8Array): FileKind | null {
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'jpeg';
  if (head.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => head[i] === v)) return 'png';
  if (head.length >= 12 && ascii(head, 0, 4) === 'RIFF' && ascii(head, 8, 12) === 'WEBP') return 'webp';
  if (head.length >= 5 && ascii(head, 0, 5) === '%PDF-') return 'pdf';
  return null;
}

export type SweepDeps = {
  env: Env;
  /** Objects uploaded since the given time (storage_recent_uploads RPC). */
  listRecent: (since: Date) => Promise<{ bucket_id: string; name: string }[]>;
  /** First bytes of the object (at least 12), or null if it can't be read (already gone). */
  readHead: (bucket: string, name: string) => Promise<Uint8Array | null>;
  remove: (bucket: string, name: string) => Promise<void>;
  log?: (msg: string) => void;
  now?: () => Date;
};

const bodySchema = z.object({ since_minutes: z.number().int().min(1).max(1440).default(30) });

/**
 * UPLOAD-01: Storage checks only the Content-Type the uploader claims. This deletes recent files whose bytes
 * aren't an allowed image (or PDF in pmc-docs). Server-to-server only: needs the notify shared secret.
 */
export async function handleStorageSweep(req: Request, deps: SweepDeps): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const secret = deps.env('NOTIFY_SECRET');
  if (!secret || !safeEqual(req.headers.get('x-notify-secret') ?? '', secret)) return json({ error: 'forbidden' }, 403);
  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return json({ error: 'invalid_input' }, 400);

  const now = deps.now?.() ?? new Date();
  const since = new Date(now.getTime() - parsed.data.since_minutes * 60_000);
  const objects = await deps.listRecent(since);
  let checked = 0;
  const removed: string[] = [];
  for (const o of objects) {
    const allowed = BUCKET_KINDS[o.bucket_id];
    if (!allowed) continue;
    const head = await deps.readHead(o.bucket_id, o.name);
    if (!head) continue;
    checked++;
    const kind = sniff(head);
    if (kind && allowed.includes(kind)) continue;
    await deps.remove(o.bucket_id, o.name);
    removed.push(`${o.bucket_id}/${o.name}`);
    deps.log?.(`[storage-sweep] removed ${o.bucket_id}/${o.name} (${kind ?? 'unknown'} content)`);
  }
  return json({ checked, removed: removed.length });
}
