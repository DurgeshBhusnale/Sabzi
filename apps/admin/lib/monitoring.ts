import type { Breadcrumb, ErrorEvent } from '@sentry/nextjs';
import { scrubSensitiveText, scrubSensitiveValue } from '@sabzi/shared/analytics';
import { SENTRY } from '@sabzi/shared/constants';

/**
 * Shared Sentry options for the browser, the Node server and the edge runtime (instrumentation*.ts).
 * Project sattvam/pheri-web (DSN in shared `SENTRY`, overridable with NEXT_PUBLIC_SENTRY_DSN); only on in
 * production builds (`next build`), never in `next dev`. No default PII (no IP addresses or cookies), and phone numbers,
 * emails and tokens are scrubbed from every report before it is sent.
 */
export function sentryOptions(dsn: string | undefined = process.env.NEXT_PUBLIC_SENTRY_DSN || SENTRY.webDsn) {
  return {
    dsn,
    enabled: !!dsn && process.env.NODE_ENV === 'production',
    environment: webEnvironment(),
    sendDefaultPii: false,
    tracesSampleRate: 0.1,
    beforeSend: (event: ErrorEvent) => scrubEvent(event),
    beforeBreadcrumb: (crumb: Breadcrumb) => scrubBreadcrumb(crumb),
  };
}

/**
 * production / preview / development. NEXT_PUBLIC_APP_ENV wins; on Vercel, NEXT_PUBLIC_VERCEL_ENV tells a
 * preview deployment (a PR) from the live site, so test traffic never mixes with real users' numbers.
 */
export function webEnvironment(env: Record<string, string | undefined> = { app: process.env.NEXT_PUBLIC_APP_ENV, vercel: process.env.NEXT_PUBLIC_VERCEL_ENV, node: process.env.NODE_ENV }): string {
  return env.app || env.vercel || env.node || 'production';
}

export function scrubEvent<E extends ErrorEvent>(event: E): E {
  if (event.message) event.message = scrubSensitiveText(event.message);
  for (const ex of event.exception?.values ?? []) if (ex.value) ex.value = scrubSensitiveText(ex.value);
  if (event.request) {
    if (event.request.url) event.request.url = scrubSensitiveText(event.request.url);
    if (event.request.query_string && typeof event.request.query_string === 'string') event.request.query_string = scrubSensitiveText(event.request.query_string);
    delete event.request.headers;
    delete event.request.cookies;
    delete event.request.data;
  }
  if (event.extra) event.extra = scrubSensitiveValue(event.extra) as E['extra'];
  if (event.breadcrumbs) event.breadcrumbs = event.breadcrumbs.map((b) => scrubBreadcrumb(b)).filter((b): b is Breadcrumb => !!b);
  if (event.user) event.user = event.user.id ? { id: event.user.id } : undefined;
  return event;
}

export function scrubBreadcrumb(crumb: Breadcrumb): Breadcrumb | null {
  if (crumb.category === 'console') return null;
  if (crumb.message) crumb.message = scrubSensitiveText(crumb.message);
  if (crumb.data) crumb.data = scrubSensitiveValue(crumb.data) as Breadcrumb['data'];
  return crumb;
}
