// Runs in the browser before the site becomes interactive (Next.js instrumentation-client convention).
// Sentry for errors and slow pages, PostHog for page views and events. Each is off without its key.
import * as Sentry from '@sentry/nextjs';
import { sentryOptions } from './lib/monitoring';
import { initWebAnalytics } from './lib/analytics';

try {
  Sentry.init(sentryOptions());
} catch {
  // monitoring must never stop the site loading
}
try {
  initWebAnalytics();
} catch {
  // nor must analytics
}

/** Names each navigation in Sentry's performance view. */
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
