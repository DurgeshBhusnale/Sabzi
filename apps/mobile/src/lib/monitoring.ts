import * as Sentry from '@sentry/react-native';
import type { Breadcrumb, ErrorEvent } from '@sentry/react-native';
import { SENTRY, scrubSensitiveText, scrubSensitiveValue } from '@sabzi/shared';
import { appEnvironment, updateId } from './env';

/**
 * Crash and error reporting (Sentry), project sattvam/pheri-app (DSN in shared `SENTRY`, overridable with
 * EXPO_PUBLIC_SENTRY_DSN). Off in development builds, so
 * local work never fills the dashboard. Privacy (DECISIONS 2026-12-05): no default PII (no IP address),
 * no screenshots or view hierarchy, the user is only their random account id, and phone numbers, emails
 * and tokens are scrubbed from messages, breadcrumbs and URLs before anything leaves the phone.
 */

let enabled = false;

export function monitoringEnabled(): boolean {
  return enabled;
}

export function initMonitoring(opts: { dsn?: string; dev?: boolean } = {}): boolean {
  const dsn = opts.dsn ?? (process.env.EXPO_PUBLIC_SENTRY_DSN || SENTRY.appDsn);
  const dev = opts.dev ?? __DEV__;
  if (!dsn || dev) return false;
  Sentry.init({
    dsn,
    environment: appEnvironment(),
    sendDefaultPii: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    // Release health (crash-free users/sessions per version) needs sessions; on by default, kept explicit.
    enableAutoSessionTracking: true,
    // 20% of navigations and app starts get a performance trace: enough to spot slow screens in a pilot.
    tracesSampleRate: 0.2,
    integrations: [Sentry.expoRouterIntegration()],
    beforeSend: (event) => scrubEvent(event),
    beforeBreadcrumb: (crumb) => scrubBreadcrumb(crumb),
  });
  const update = updateId();
  if (update) Sentry.setTag('expo_update_id', update);
  enabled = true;
  return true;
}

/** Wraps the root component (touch breadcrumbs, app-start tracing). A no-op wrapper when Sentry is off. */
export const wrapRoot = Sentry.wrap;

/** Expo Router per-route ErrorBoundary that also reports the render error. */
export const wrapErrorBoundary = Sentry.wrapExpoRouterErrorBoundary;

export function setMonitoringUser(user: { id: string; role: string | null } | null): void {
  if (!enabled) return;
  try {
    Sentry.setUser(user ? { id: user.id } : null);
    Sentry.setTag('role', user?.role ?? 'signed_out');
  } catch {
    // never break the app for monitoring
  }
}

/**
 * Report an error we caught but did not expect (an RPC failing with an unknown code, a queue item that
 * gave up). `where` names the place in the code, e.g. "orders.place"; `extra` is safe context only.
 */
export function reportError(err: unknown, where: string, extra: Record<string, string | number | boolean | null> = {}): void {
  if (!enabled) return;
  try {
    const error = err instanceof Error ? err : new Error(typeof err === 'string' ? err : safeJson(err));
    Sentry.captureException(error, { tags: { where }, extra });
  } catch {
    // never break the app for monitoring
  }
}

export function addBreadcrumb(message: string, data: Record<string, string | number | boolean | null> = {}): void {
  if (!enabled) return;
  try {
    Sentry.addBreadcrumb({ category: 'app', message, data, level: 'info' });
  } catch {
    // ignore
  }
}

function safeJson(v: unknown): string {
  try {
    const s = JSON.stringify(v);
    return s && s !== '{}' ? s : String(v);
  } catch {
    return String(v);
  }
}

// ---- scrubbing ----------------------------------------------------------------------------------------

export const scrubText = scrubSensitiveText;
const scrubValue = (v: unknown) => scrubSensitiveValue(v);

export function scrubEvent<E extends ErrorEvent>(event: E): E {
  if (event.message) event.message = scrubText(event.message);
  for (const ex of event.exception?.values ?? []) if (ex.value) ex.value = scrubText(ex.value);
  if (event.request) {
    if (event.request.url) event.request.url = scrubText(event.request.url);
    delete event.request.headers;
    delete event.request.cookies;
    delete event.request.data;
  }
  if (event.extra) event.extra = scrubValue(event.extra) as E['extra'];
  if (event.breadcrumbs) event.breadcrumbs = event.breadcrumbs.map((b) => scrubBreadcrumb(b)).filter((b): b is Breadcrumb => !!b);
  if (event.user) event.user = event.user.id ? { id: event.user.id } : undefined;
  return event;
}

export function scrubBreadcrumb(crumb: Breadcrumb): Breadcrumb | null {
  // Console lines can carry anything; the app has no console logging in release, so drop them.
  if (crumb.category === 'console') return null;
  if (crumb.message) crumb.message = scrubText(crumb.message);
  if (crumb.data) crumb.data = scrubValue(crumb.data) as Breadcrumb['data'];
  return crumb;
}
