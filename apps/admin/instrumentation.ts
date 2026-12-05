// Server-side instrumentation (Next.js convention): Sentry in the Node and edge runtimes, so errors in
// server components (the public QR pages) and route handlers are reported too.
import * as Sentry from '@sentry/nextjs';
import { sentryOptions } from './lib/monitoring';

export function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' || process.env.NEXT_RUNTIME === 'edge') {
    Sentry.init(sentryOptions(process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN));
  }
}

/** Reports errors from server components, route handlers and server actions with the request's route. */
export const onRequestError = Sentry.captureRequestError;
