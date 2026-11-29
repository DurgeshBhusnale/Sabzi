import { describe, expect, it, vi } from 'vitest';

// Every published menu is readable (buyers need them), so vendor reads must filter to the vendor's own rows.
const calls: [string, ...unknown[]][] = [];
const chain: Record<string, (...a: unknown[]) => unknown> = {};
for (const m of ['select', 'eq', 'not', 'lt', 'order', 'limit']) chain[m] = (...a: unknown[]) => { calls.push([m, ...a]); return chain; };
chain.maybeSingle = async () => ({ data: { published_at: '2026-11-29T01:00:00Z' }, error: null });
vi.mock('../lib/supabase', () => ({ sb: () => ({ from: (t: string) => { calls.push(['from', t]); return chain; } }) }));

describe('vendor data calls', () => {
  it('"published today" looks at the signed-in vendor\'s own menu only', async () => {
    const { isMenuPublishedToday } = await import('../lib/vendor/api');
    expect(await isMenuPublishedToday('v1', '2026-11-29')).toBe(true);
    expect(calls).toContainEqual(['eq', 'vendor_id', 'v1']);
    expect(calls).toContainEqual(['eq', 'date', '2026-11-29']);
  });
});
