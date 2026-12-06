import { beforeEach, describe, expect, it, vi } from 'vitest';

const ph = vi.hoisted(() => ({ init: vi.fn(), capture: vi.fn(), identify: vi.fn(), reset: vi.fn(), get_distinct_id: vi.fn(() => 'anon') }));
vi.mock('posthog-js', () => ({ default: ph }));

import { initWebAnalytics, webPosthogKey, identifyWebUser, posthogAssetsHost, resetWebAnalytics, siteArea, track } from '../lib/analytics';
import { rpcEvent } from '../lib/vendor/events';
import { scrubEvent, sentryOptions, webEnvironment } from '../lib/monitoring';
import { SENTRY } from '@sabzi/shared/constants';

let cfg: Record<string, unknown> = {};

describe('web analytics (PostHog)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('sends nothing before it is started with a key', () => {
    expect(initWebAnalytics(undefined)).toBe(false);
    track('web_get_app_clicked', { page: 'vendor_qr' });
    expect(ph.capture).not.toHaveBeenCalled();
  });

  it('starts privacy-first: no autocapture, no recording, profiles for signed-in vendors only', () => {
    expect(initWebAnalytics('phc_test', 'https://eu.i.posthog.com')).toBe(true);
    const [key, config] = ph.init.mock.calls[0]!;
    cfg = config;
    expect(key).toBe('phc_test');
    expect(cfg).toMatchObject({ api_host: 'https://eu.i.posthog.com', autocapture: false, disable_session_recording: true, person_profiles: 'identified_only', capture_pageview: 'history_change' });
  });

  it('drops admin panel events and tags the rest with the site area', () => {
    const send = cfg.before_send as (e: { event: string; properties: Record<string, unknown> }) => unknown;
    window.history.pushState({}, '', '/vendors/abc');
    expect(send({ event: '$pageview', properties: {} })).toBeNull();
    window.history.pushState({}, '', '/v/RAM123');
    expect(send({ event: '$pageview', properties: {} })).toMatchObject({ properties: { site_area: 'public' } });
    window.history.pushState({}, '', '/vendor/today');
    expect(send({ event: 'menu_published', properties: {} })).toMatchObject({ properties: { site_area: 'vendor_portal' } });
  });

  it('filters personal data and identifies by account id only', () => {
    track('web_get_app_clicked', { page: 'society_qr', society_name: 'Green Park', phone: '9876543210' });
    expect(ph.capture).toHaveBeenCalledWith('web_get_app_clicked', { page: 'society_qr' });
    identifyWebUser('user-uuid', { role: 'vendor', name: 'Ramesh' });
    expect(ph.identify).toHaveBeenCalledWith('user-uuid', { role: 'vendor' });
    resetWebAnalytics();
    expect(ph.reset).toHaveBeenCalled();
  });

  it('production builds use the project key; next dev sends nothing unless a key is set', () => {
    expect(webPosthogKey(undefined, 'production')).toMatch(/^phc_/);
    expect(webPosthogKey(undefined, 'development')).toBeUndefined();
    expect(webPosthogKey('phc_x', 'development')).toBe('phc_x');
  });

  it('knows which part of the site a path is', () => {
    expect(siteArea('/')).toBe('public');
    expect(siteArea('/s/abc')).toBe('public');
    expect(siteArea('/privacy')).toBe('public');
    expect(siteArea('/vendor')).toBe('vendor_portal');
    expect(siteArea('/vendor/orders')).toBe('vendor_portal');
    expect(siteArea('/vendors')).toBe('admin');
    expect(siteArea('/dashboard')).toBe('admin');
    expect(posthogAssetsHost('https://eu.i.posthog.com')).toBe('https://eu-assets.i.posthog.com');
    expect(posthogAssetsHost('https://example.com')).toBeNull();
  });
});

describe('vendor portal RPC → event map', () => {
  it('uses the same events and properties as the vendor app, without text', () => {
    expect(rpcEvent('publish_menu', { p_items: [1, 2, 3] }, { followers: 40 })).toEqual(['menu_published', { items: 3, queued: false, followers: 40 }]);
    expect(rpcEvent('answer_order', { p_order_id: 'o1', p_action: 'reprice', p_note: 'sorry, tomato is costly', p_prices: [{}] }, null)).toEqual(['order_answered', { order_id: 'o1', action: 'reprice', repriced_lines: 1, has_note: true }]);
    expect(rpcEvent('flag_review', { p_review_id: 'r1', p_reason: 'abusive words' }, null)).toEqual(['review_flagged', { review_id: 'r1', reason_length: 13 }]);
    expect(JSON.stringify(rpcEvent('set_my_phone', { p_phone: '+919876543210' }, null))).not.toContain('9876543210');
    expect(JSON.stringify(rpcEvent('reply_review', { p_review_id: 'r1', p_text: 'Thank you ji' }, null))).not.toContain('Thank');
    expect(rpcEvent('my_account', {}, null)).toBeNull();
  });
});

describe('web Sentry', () => {
  it('uses the pheri-web DSN, only in production builds, without default PII', () => {
    expect(sentryOptions()).toMatchObject({ dsn: SENTRY.webDsn, enabled: false, sendDefaultPii: false });
    expect(sentryOptions('')).toMatchObject({ enabled: false });
  });
  it('tags Vercel preview deployments apart from the live site', () => {
    expect(webEnvironment({ vercel: 'preview', node: 'production' })).toBe('preview');
    expect(webEnvironment({ vercel: 'production', node: 'production' })).toBe('production');
    expect(webEnvironment({ app: 'staging', vercel: 'production' })).toBe('staging');
    expect(webEnvironment({ node: 'development' })).toBe('development');
  });
  it('scrubs reports before they are sent', () => {
    const ev = scrubEvent({ type: undefined, message: 'no vendor for 9876543210', request: { url: 'https://x/vendor/auth/callback?code=abc123', headers: { cookie: 'sb=1' } }, user: { id: 'u1', email: 'a@b.co' } });
    const json = JSON.stringify(ev);
    expect(json).not.toMatch(/9876543210|abc123|a@b\.co|sb=1/);
    expect(ev.user).toEqual({ id: 'u1' });
  });
});
