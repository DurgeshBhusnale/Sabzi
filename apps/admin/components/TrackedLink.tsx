'use client';
import type { ReactNode } from 'react';
import type { EventProps, WebAnalyticsEvent } from '@sabzi/shared/analytics';
import { track } from '../lib/analytics';

/**
 * A plain link that reports a click to analytics first, for the server-rendered public pages
 * (QR landing pages). The navigation itself is untouched: it works with analytics off or blocked.
 */
export function TrackedLink({ href, event, props, className, children }: { href: string; event: WebAnalyticsEvent; props?: EventProps; className?: string; children: ReactNode }) {
  return (
    <a href={href} className={className} onClick={() => track(event, props)}>
      {children}
    </a>
  );
}
