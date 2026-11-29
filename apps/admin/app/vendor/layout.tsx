import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { VendorProvider } from '../../lib/vendor/session';

export const metadata: Metadata = { title: 'Vendor portal', robots: { index: false } };

/** Vendor web portal (docs/superpowers/specs/2026-11-29-vendor-web-portal-design.md). */
export default function VendorRoot({ children }: { children: ReactNode }) {
  return <VendorProvider>{children}</VendorProvider>;
}
