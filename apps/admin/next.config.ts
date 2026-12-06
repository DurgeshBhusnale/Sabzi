import type { NextConfig } from 'next';
import { withSentryConfig } from '@sentry/nextjs/config';
import { securityHeaders } from './lib/securityHeaders';
import { SENTRY } from '@sabzi/shared/constants';

const nextConfig: NextConfig = {
  transpilePackages: ['@sabzi/shared'],
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders({
          supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:54321',
          dev: process.env.NODE_ENV !== 'production',
          posthogHost: process.env.NEXT_PUBLIC_POSTHOG_KEY ? process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://eu.i.posthog.com' : null,
          sentryDsn: process.env.NEXT_PUBLIC_SENTRY_DSN || SENTRY.webDsn,
        }),
      },
    ];
  },
};

// Sentry build step: uploads source maps (so stack traces show real file names) only when SENTRY_AUTH_TOKEN
// is set in the build environment; without it the build is unchanged and nothing is uploaded.
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG ?? SENTRY.org,
  project: process.env.SENTRY_WEB_PROJECT ?? SENTRY.webProject,
  sentryUrl: process.env.SENTRY_URL ?? SENTRY.url,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  telemetry: false,
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
  widenClientFileUpload: true,
});
