'use client';
import Link from 'next/link';
import { BadgeCheck, BarChart3, CalendarDays, ClipboardList, LogOut, MapPin, Package, QrCode, Star, Sun, UserRound, type LucideIcon } from 'lucide-react';
import { APP_NAME } from '@sabzi/shared/constants';
import { VENDOR_NAV, type VendorNavItem } from '../../lib/vendor/nav';

const ICONS: Record<VendorNavItem['icon'], LucideIcon> = {
  today: Sun, orders: ClipboardList, menu: CalendarDays, items: Package, stops: MapPin, reports: BarChart3, reviews: Star, qr: QrCode, membership: BadgeCheck, profile: UserRound,
};
const STATUS: Record<string, string> = { verified: 'Verified', pending: 'Waiting for verification', needs_info: 'More info needed', rejected: 'Not approved', suspended: 'Paused' };

/** Layout A: forest sidebar with every section, like the admin console and partner portals. */
export function PortalSidebar({ pathname, vendorName, status, rating, newOrders, onSignOut }: { pathname: string; vendorName: string; status: string; rating: string | null; newOrders: number; onSignOut: () => void }) {
  return (
    <nav aria-label="Vendor portal" className="sticky top-0 flex h-dvh w-[232px] shrink-0 flex-col gap-xl bg-forest px-[14px] py-xl text-on-forest print:hidden">
      <Link href="/vendor/today" className="flex items-center gap-xs px-[10px] font-heading text-xl text-on-forest">
        <img src="/images/brand/app-icon.png" alt="" width={28} height={28} className="rounded-[8px]" />
        {APP_NAME}
      </Link>
      <div className="flex flex-col gap-[2px]">
        {VENDOR_NAV.map((n) => {
          const on = pathname === n.href || pathname.startsWith(`${n.href}/`);
          const I = ICONS[n.icon];
          const count = n.icon === 'orders' && newOrders > 0 ? newOrders : null;
          return (
            <Link key={n.href} href={n.href} aria-current={on ? 'page' : undefined}
              className={`flex h-10 items-center gap-sm rounded-[8px] px-sm text-[13px] ${on ? 'bg-white/10 font-semibold text-on-forest' : 'font-medium text-white/70 hover:bg-white/5 hover:text-on-forest'}`}>
              <I size={18} strokeWidth={on ? 2.2 : 1.75} aria-hidden />
              <span className="flex-1">{n.label}</span>
              {count ? <span className="rounded-pill bg-deal-amber px-[7px] text-[12px] font-bold text-on-deal-amber" aria-label={`${count} new`}>{count}</span> : null}
            </Link>
          );
        })}
      </div>
      <div className="mt-auto flex items-center gap-[10px] px-[10px] text-xs">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-medium">{vendorName}</span>
          <span className="text-[11px] text-white/60">{[STATUS[status] ?? status, rating].filter(Boolean).join(' · ')}</span>
        </span>
        <button type="button" aria-label="Sign out" title="Sign out" onClick={onSignOut} className="flex h-9 w-9 items-center justify-center rounded-[8px] text-white/70 hover:bg-white/10 hover:text-on-forest">
          <LogOut size={18} aria-hidden />
        </button>
      </div>
    </nav>
  );
}
