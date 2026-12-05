import type { Breadcrumb, ErrorEvent } from '@sentry/nextjs';
import { scrubSensitiveText, scrubSensitiveValue } from '@sabzi/shared/analytics';

/**
 * Shared Sentry options for the browser, the Node server and the edge runtime (instrumentation*.ts).
 * Off without NEXT_PUBLIC_SENTRY_DSN. No default PII (no IP addresses or cookies), and phone numbers,
 * emails and tokens are scrubbed from every report before it is sent.
 */
export function sentryOptions(dsn: string | undefined = process.env.NEXT_PUBLIC_SENTRY_DSN) {
  return {
    dsn,
    enabled: !!dsn && process.env.NODE_ENV === 'production',
    environment: process.env.NEXT_PUBLIC_APP_ENV ?? process.env.NODE_ENV,
    sendDefaultPii: false,
    tracesSampleRate: 0.1,
    beforeSend: (event: ErrorEvent) => scrubEvent(event),
    beforeBreadcrumb: (crumb: Breadcrumb) => scrubBreadcrumb(crumb),
  };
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
