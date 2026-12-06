'use client';

import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';

/**
 * Last-resort error page for a crash in the root layout. Reports the error to Sentry (when it is on) and
 * offers a retry. It renders its own document, so it carries its own minimal styles.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <body style={{ fontFamily: 'system-ui, sans-serif', padding: 24, textAlign: 'center' }}>
        <title>Something went wrong</title>
        <h1 style={{ fontSize: 20 }}>Something went wrong</h1>
        <p>Please try again. If it keeps happening, come back in a few minutes.</p>
        <button type="button" onClick={() => retry()} style={{ minHeight: 48, padding: '0 24px', fontSize: 16 }}>
          Try again
        </button>
      </body>
    </html>
  );
}
