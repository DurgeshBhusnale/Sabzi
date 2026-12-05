import { assertEquals } from '@std/assert';
import { handleStorageSweep, sniff, type SweepDeps } from '../storage-sweep/handler.ts';

const bytes = (...b: number[]) => new Uint8Array([...b, ...new Array(Math.max(0, 16 - b.length)).fill(0)]);
const text = (s: string) => new Uint8Array([...new TextEncoder().encode(s), ...new Array(16).fill(0)]);
const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0);
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const WEBP = text('RIFF\x10\x00\x00\x00WEBPVP8 ');
const PDF = text('%PDF-1.7');
const HTML = text('<html><script>');
const SVG = text('<svg xmlns=');

Deno.test('UPLOAD-01: sniff recognises real images and PDFs only', () => {
  assertEquals(sniff(JPEG), 'jpeg');
  assertEquals(sniff(PNG), 'png');
  assertEquals(sniff(WEBP), 'webp');
  assertEquals(sniff(PDF), 'pdf');
  assertEquals(sniff(HTML), null);
  assertEquals(sniff(SVG), null);
  assertEquals(sniff(new Uint8Array([0xff, 0xd8])), null, 'too short');
});

function deps(files: Record<string, Uint8Array>, secret = 's3cret'): SweepDeps & { removed: string[] } {
  const removed: string[] = [];
  return {
    removed,
    env: (k) => (k === 'NOTIFY_SECRET' ? secret : undefined),
    listRecent: () =>
      Promise.resolve(Object.keys(files).map((k) => ({ bucket_id: k.split(':')[0]!, name: k.split(':')[1]! }))),
    readHead: (b, n) => Promise.resolve(files[`${b}:${n}`] ?? null),
    remove: (b, n) => {
      removed.push(`${b}/${n}`);
      return Promise.resolve();
    },
  };
}

const call = (d: SweepDeps, secret = 's3cret') =>
  handleStorageSweep(new Request('http://x', { method: 'POST', headers: { 'x-notify-secret': secret }, body: '{}' }), d);

Deno.test('UPLOAD-01: deletes files whose bytes are not an allowed type for the bucket', async () => {
  const d = deps({
    'vendor-photos:u1/profile.jpg': JPEG,
    'vendor-photos:u1/evil.jpg': HTML,
    'item-images:u2/custom.jpg': SVG,
    'stock-photos:u3/2026-12-05.jpg': PNG, // stock photos are JPEG only
    'pmc-docs:u4/pmc.pdf': PDF,
    'report-photos:u5/r.jpg': PDF, // PDFs only allowed in pmc-docs
    'item-images:u6/ok.webp': WEBP,
  });
  const res = await call(d);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { checked: 7, removed: 4 });
  assertEquals(d.removed.sort(), [
    'item-images/u2/custom.jpg',
    'report-photos/u5/r.jpg',
    'stock-photos/u3/2026-12-05.jpg',
    'vendor-photos/u1/evil.jpg',
  ]);
});

Deno.test('UPLOAD-01: refuses callers without the shared secret, and fails closed when unset', async () => {
  const d = deps({ 'vendor-photos:u1/evil.jpg': HTML });
  assertEquals((await call(d, 'wrong')).status, 403);
  assertEquals((await call(deps({}, ''), '')).status, 403);
  assertEquals(d.removed, []);
});

Deno.test('UPLOAD-01: unknown buckets and unreadable files are left alone', async () => {
  const d = deps({ 'other-bucket:a/b.bin': HTML });
  d.readHead = () => Promise.resolve(null);
  const res = await call(d);
  assertEquals(await res.json(), { checked: 0, removed: 0 });
});
