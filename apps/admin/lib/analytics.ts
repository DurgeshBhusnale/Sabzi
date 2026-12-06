import posthog from 'posthog-js';
import { sanitizeEventProps, type EventProps, type WebAnalyticsEvent } from '@sabzi/shared/analytics';
import { webEnvironment } from './monitoring';
import { POSTHOG } from '@sabzi/shared/constants';

/**
 * Web analytics (PostHog) for pheri.anchorlit.in. Same privacy rules as the app (DECISIONS 2026-12-05):
 * page views and the catalogue events only (no autocapture, no session recording, no heatmaps), person
 * profiles only for signed-in vendors (by their random account id, the same id the app uses), and every
 * property goes through the shared filter. The admin panel is staff, not users: its events are dropped.
 * Key and EU host from shared `POSTHOG` (env vars override); off in `next dev`.
 */

export const DEFAULT_POSTHOG_HOST = POSTHOG.host;

/** NEXT_PUBLIC_POSTHOG_KEY if set, else the project key for production builds; `next dev` sends nothing. */
export function webPosthogKey(envKey: string | undefined = process.env.NEXT_PUBLIC_POSTHOG_KEY, nodeEnv: string | undefined = process.env.NODE_ENV): string | undefined {
  return envKey || (nodeEnv === 'production' ? POSTHOG.key : undefined);
}

export type SiteArea = 'public' | 'vendor_portal' | 'admin';

const PUBLIC_PREFIXES = ['/v/', '/s/', '/privacy', '/terms', '/for-societies', '/for-vendors', '/contact'];

export function siteArea(pathname: string): SiteArea {
  if (pathname === '/' || PUBLIC_PREFIXES.some((p) => pathname === p.replace(/\/$/, '') || pathname.startsWith(p))) return 'public';
  if (pathname === '/vendor' || pathname.startsWith('/vendor/')) return 'vendor_portal';
  return 'admin';
}

/** PostHog's static assets host for its cloud ingestion hosts (e.g. eu.i → eu-assets.i), for the CSP. */
export function posthogAssetsHost(host: string): string | null {
  const m = /^https:\/\/(eu|us)\.i\.posthog\.com\/?$/.exec(host);
  return m ? `https://${m[1]}-assets.i.posthog.com` : null;
}

let ready = false;

export function initWebAnalytics(key: string | undefined = webPosthogKey(), host: string = process.env.NEXT_PUBLIC_POSTHOG_HOST || DEFAULT_POSTHOG_HOST): boolean {
  if (!key || typeof window === 'undefined' || ready) return ready;
  posthog.init(key, {
    api_host: host,
    defaults: '2026-01-30',
    capture_pageview: 'history_change',
    capture_pageleave: true,
    autocapture: false,
    capture_dead_clicks: false,
    capture_heatmaps: false,
    rageclick: false,
    disable_session_recording: true,
    disable_surveys: true,
    capture_exceptions: false,
    advanced_disable_flags: true,
    person_profiles: 'identified_only',
    persistence: 'localStorage',
    before_send: (event) => {
      if (!event) return null;
      const path = typeof window !== 'undefined' ? window.location.pathname : '/';
      const area = siteArea(path);
      if (area === 'admin') return null;
      event.properties = { ...event.properties, site_area: area, environment: webEnvironment() };
      return event;
    },
  });
  ready = true;
  return true;
}

function safely(fn: () => void): void {
  if (!ready) return;
  try {
    fn();
  } catch {
    // analytics must never break the site
  }
}

export function track(event: WebAnalyticsEvent, props: EventProps = {}): void {
  safely(() => posthog.capture(event, sanitizeEventProps(props)));
}

/** Vendor portal sign-in: same distinct id as the app, so a vendor's app and web activity is one person. */
export function identifyWebUser(userId: string, props: EventProps = {}): void {
  safely(() => {
    if (posthog.get_distinct_id() !== userId) posthog.identify(userId, sanitizeEventProps(props));
  });
}

export function resetWebAnalytics(): void {
  safely(() => posthog.reset());
}
