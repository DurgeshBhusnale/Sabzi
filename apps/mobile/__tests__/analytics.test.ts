import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ANALYTICS_EVENTS, APP_EVENTS, CORE_ANALYTICS_EVENTS, POSTHOG, WEB_ONLY_ANALYTICS_EVENTS } from '@sabzi/shared';
import { bucket, identifyUser, registerSuperProps, resetAnalytics, sanitize, screenNameFromSegments, setAnalyticsClient, setAnalyticsSink, track, trackScreen, type AnalyticsClient } from '../src/lib/analytics';
import { createPosthogClient, posthogKey } from '../src/lib/posthog';
import { appEnvironment } from '../src/lib/env';

const root = join(__dirname, '..');
const repo = join(root, '../..');
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (f === 'node_modules' || f.startsWith('.') || f === '__tests__' || f === 'test') return [];
    return statSync(p).isDirectory() ? sources(p) : /\.tsx?$/.test(f) ? [p] : [];
  });
}
const read = (files: string[]) => files.map((f) => readFileSync(f, 'utf8')).join('\n');

describe('analytics catalogue (docs/ANALYTICS.md, TECH_SPEC §10)', () => {
  it('the 16 core pilot events in TECH_SPEC are the catalogue core events', () => {
    const spec = readFileSync(join(repo, 'docs/TECH_SPEC.md'), 'utf8');
    const line = spec.split('\n').find((l) => l.startsWith('Core pilot events'))!;
    const fromSpec = [...line.matchAll(/`([a-z_]+)`/g)].map((m) => m[1]);
    expect(fromSpec).toHaveLength(16);
    expect([...CORE_ANALYTICS_EVENTS].sort()).toEqual([...fromSpec].sort());
  });

  it('docs/ANALYTICS.md lists exactly the catalogue, app and web', () => {
    const full = readFileSync(join(repo, 'docs/ANALYTICS.md'), 'utf8');
    const doc = full.slice(full.indexOf('## 4. Event dictionary'), full.indexOf('## 5.'));
    const rows = [...doc.matchAll(/^\| `([a-z_]+)` \|/gm)].map((m) => m[1]);
    expect([...rows].sort()).toEqual([...ANALYTICS_EVENTS, ...WEB_ONLY_ANALYTICS_EVENTS].sort());
  });

  it('every app event is fired somewhere (app or web portal), and nothing outside the catalogue is', () => {
    const app = read([...sources(join(root, 'app')), ...sources(join(root, 'src'))]);
    const web = read(['app', 'lib', 'components'].flatMap((d) => sources(join(repo, 'apps/admin', d))));
    // The vendor portal maps its RPCs to events in one table (apps/admin/lib/vendor/events.ts).
    const rpcTable = readFileSync(join(repo, 'apps/admin/lib/vendor/events.ts'), 'utf8');
    const names = (code: string, re: RegExp) => [...code.matchAll(re)].map((m) => m[1]!);
    const inApp = new Set(names(app, /track\('([a-z_]+)'/g));
    const inWeb = new Set([...names(web, /track\('([a-z_]+)'/g), ...names(web, /event="([a-z_]+)"/g), ...names(rpcTable, /return \['([a-z_]+)'/g)]);
    for (const e of ANALYTICS_EVENTS) expect([e, inApp.has(e) || inWeb.has(e)]).toEqual([e, true]);
    for (const e of WEB_ONLY_ANALYTICS_EVENTS) expect([e, inWeb.has(e)]).toEqual([e, true]);
    for (const e of inApp) expect(ANALYTICS_EVENTS as readonly string[]).toContain(e);
    for (const e of inWeb) expect([...ANALYTICS_EVENTS, ...WEB_ONLY_ANALYTICS_EVENTS] as string[]).toContain(e);
  });

  it('every event says when it fires', () => {
    for (const [name, def] of Object.entries(APP_EVENTS)) expect([name, def.when.length > 10]).toEqual([name, true]);
  });
});

describe('no personal data in event properties', () => {
  it('drops names, phones, emails, addresses, locations and free text', () => {
    expect(
      sanitize({ role: 'buyer', name: 'Priya', phone: '+919999900011', vendor_name: 'Ramesh', note: 'hi', items: 12, ref: '9876543210', ok: true, email: 'a@b.co', contact: 'a@b.co', lat: 18.5, longitude: 73.8, address_line: 'B-402', review_text: 'great' }),
    ).toEqual({ role: 'buyer', items: 12, ok: true });
  });
  it('keeps catalogue item names, ids, counts and short codes', () => {
    expect(sanitize({ item_name: 'Tomato', item_id: 'abc', reason_code: 'too_far', screen_name: '/buyer/home', long_enough: 'x'.repeat(65), latency: 3 })).toEqual({ item_name: 'Tomato', item_id: 'abc', reason_code: 'too_far', screen_name: '/buyer/home', latency: 3 });
  });
  it('track sanitises before the client sees it', () => {
    const seen: unknown[] = [];
    setAnalyticsSink((e, p) => seen.push([e, p]));
    track('vendor_followed', { society_name: 'Green Park', count: 1 });
    expect(seen).toEqual([['vendor_followed', { count: 1 }]]);
    setAnalyticsClient(null);
  });
  it('a throwing client never breaks the app', () => {
    const boom = () => {
      throw new Error('sdk down');
    };
    setAnalyticsClient({ capture: boom, screen: boom, identify: boom, register: boom, reset: boom, flush: boom });
    expect(() => {
      track('app_opened');
      trackScreen('/x');
      identifyUser('u1');
      registerSuperProps({ role: 'buyer' });
      resetAnalytics();
    }).not.toThrow();
    setAnalyticsClient(null);
  });
});

describe('PostHog client', () => {
  function fakeSdk() {
    const calls: [string, ...unknown[]][] = [];
    const rec = (name: string) => (...a: unknown[]) => {
      calls.push([name, ...a]);
      return Promise.resolve();
    };
    const sdk = { capture: rec('capture'), screen: rec('screen'), identify: rec('identify'), register: rec('register'), reset: rec('reset'), flush: rec('flush') };
    return { calls, sdk };
  }

  it('release builds use the project key (EU), dev builds send nothing unless a key is set', () => {
    expect(POSTHOG.key).toMatch(/^phc_[A-Za-z0-9]{30,}$/);
    expect(POSTHOG.host).toBe('https://eu.i.posthog.com');
    expect(posthogKey(undefined, false)).toBe(POSTHOG.key);
    expect(posthogKey(undefined, true)).toBeUndefined();
    expect(posthogKey('phc_other', true)).toBe('phc_other');
  });

  it('is off without a key', () => {
    expect(createPosthogClient({ key: undefined })).toBeNull();
    expect(createPosthogClient({ key: '' })).toBeNull();
  });

  it('uses the EU host by default and passes events through the privacy filter', () => {
    const { calls, sdk } = fakeSdk();
    let host = '';
    const c = createPosthogClient({ key: 'phc_test', make: (_k, h) => ((host = h), sdk as never) })!;
    expect(host).toBe('https://eu.i.posthog.com');
    setAnalyticsClient(c);
    track('order_placed', { order_id: 'o1', total: 120, note: 'ring the bell' });
    trackScreen('/buyer/home', { screen_group: '(buyer)' });
    identifyUser('user-uuid', { role: 'buyer', phone: '+919999900011' });
    registerSuperProps({ role: 'buyer', society_id: 's1' });
    resetAnalytics();
    expect(calls).toEqual([
      ['capture', 'order_placed', { order_id: 'o1', total: 120 }],
      ['screen', '/buyer/home', { screen_group: '(buyer)' }],
      ['identify', 'user-uuid', { $set: { role: 'buyer' } }],
      ['register', { role: 'buyer', society_id: 's1' }],
      ['reset'],
    ]);
    setAnalyticsClient(null);
  });

  it('builds the real SDK with replay, autocapture-style extras and error tracking off', () => {
    const PostHog = jest.requireMock('posthog-react-native').default as jest.Mock;
    PostHog.mockClear();
    createPosthogClient({ key: 'phc_test', host: 'https://us.i.posthog.com/' });
    expect(PostHog).toHaveBeenCalledWith('phc_test', expect.objectContaining({ host: 'https://us.i.posthog.com', enableSessionReplay: false, personProfiles: 'identified_only', errorTracking: { autocapture: false }, disableSurveys: true }));
  });
});

describe('helpers', () => {
  it('screen names drop route groups and keep params as patterns', () => {
    expect(screenNameFromSegments(['(buyer)', 'home'])).toBe('/home');
    expect(screenNameFromSegments(['buyer', 'vendor', '[id]'])).toBe('/buyer/vendor/[id]');
    expect(screenNameFromSegments([])).toBe('/');
  });
  it('buckets amounts for grouping', () => {
    const edges = [50, 100, 200, 500, 1000];
    expect(bucket(20, edges)).toBe('<50');
    expect(bucket(50, edges)).toBe('50-99');
    expect(bucket(450, edges)).toBe('200-499');
    expect(bucket(5000, edges)).toBe('1000+');
  });
  it('environment comes from the update channel, development in dev', () => {
    expect(appEnvironment('preview', false)).toBe('preview');
    expect(appEnvironment(null, false)).toBe('production');
    expect(appEnvironment('production', true)).toBe('development');
  });
});

describe('no client-side key leaks', () => {
  it('only the public PostHog key and Sentry DSN are read in the app', () => {
    const code = read([...sources(join(root, 'app')), ...sources(join(root, 'src'))]);
    const vars = new Set([...code.matchAll(/process\.env\.([A-Z_]+)/g)].map((m) => m[1]));
    for (const v of vars) expect(v).toMatch(/^EXPO_PUBLIC_/);
  });
});

export type { AnalyticsClient };
