'use client';
import Link from 'next/link';
import { formatTimeWindow, toIstDate } from '@sabzi/shared/format';
import { Badge, Card } from '../ui';
import { Notice, PageHead, Stat } from './ui';
import { allStopsDone, nextAction, PHASE_LABEL, stopPhase, type StopRow } from '../../lib/vendor/today';
import type { MyVendor, VendorStats } from '../../lib/vendor/api';

const greeting = (now: Date) => {
  const h = (now.getUTCHours() + 5.5) % 24;
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};
const TONE = { upcoming: 'neutral', at_gate: 'green', leaving_soon: 'amber', left: 'neutral', skipped: 'red' } as const;

/** Today: next action, today's stops with live status (arrival is tapped on the phone), reminders and numbers. */
export function TodayView({ vendor, stops, published, newOrders, unmarked, stats, now = new Date() }: {
  vendor: MyVendor; stops: StopRow[]; published: boolean; newOrders: number; unmarked: number; stats: VendorStats | null; now?: Date;
}) {
  const action = nextAction({ published, newOrders, done: allStopsDone(stops, now) });
  const first = vendor.display_name.split(' ')[0];
  return (
    <div className="flex flex-col gap-lg">
      <PageHead title={`${greeting(now)}, ${first}`} sub={now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' })} />
      {vendor.status === 'suspended' ? <Notice tone="red">{`Your account is paused. Our team will call you.${vendor.status_reason ? ` Reason: ${vendor.status_reason}` : ''}`}</Notice>
        : vendor.status !== 'verified' ? <Notice tone="info">Buyers will see you after our team verifies you.</Notice> : null}
      {vendor.orders_paused_on === toIstDate(now) ? <Notice tone="amber" action={<Link className="font-semibold underline" href="/vendor/orders">Take orders</Link>}>You&apos;re not taking orders for today&apos;s visits</Notice> : null}

      <Card className="flex flex-wrap items-center justify-between gap-md">
        <div>
          <p className="eyebrow text-text-secondary">Next</p>
          <p className="font-heading text-xl">
            {action === 'orders' ? `${newOrders} new ${newOrders === 1 ? 'order is' : 'orders are'} waiting for you` : action === 'set_menu' ? "Set today's menu so buyers can order" : action === 'done' ? 'All stops done for today' : 'Your menu is live'}
          </p>
        </div>
        {action === 'orders' ? <Link className="rounded-input bg-primary px-md py-sm font-semibold text-on-primary" href="/vendor/orders">{`Answer ${newOrders} ${newOrders === 1 ? 'order' : 'orders'}`}</Link>
          : action === 'set_menu' ? <Link className="rounded-input bg-primary px-md py-sm font-semibold text-on-primary" href="/vendor/menu">Set today&apos;s menu</Link>
          : action === 'done' ? <Link className="rounded-input border border-border px-md py-sm font-semibold" href="/vendor/menu">Send an evening deal</Link> : null}
      </Card>
      {unmarked > 0 ? <Notice tone="amber" action={<Link className="font-semibold underline" href="/vendor/orders?tab=confirmed">Mark now</Link>}>{`${unmarked} ${unmarked === 1 ? 'order' : 'orders'} not marked yet. Tell buyers whether you handed them over.`}</Notice> : null}

      <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-lg">
        <Card className="flex flex-col gap-sm">
          <div className="flex items-baseline justify-between"><h2 className="font-heading text-xl italic">Today&apos;s stops</h2><Link className="text-sm text-accent" href="/vendor/stops">All stops</Link></div>
          {stops.length === 0 ? <p className="text-text-secondary">No stops today.</p> : null}
          {stops.map((s) => {
            const ph = stopPhase(s, now);
            return (
              <div key={s.stop_id} className="flex items-center justify-between gap-md border-t border-divider pt-sm" data-testid={`stop-${s.stop_id}`}>
                <div className="min-w-0">
                  <p className="font-medium">{`${s.society_name} · ${s.gate_name}`}</p>
                  <p className="text-xs text-text-secondary">{`${formatTimeWindow(s.window_start, s.window_end)} · ${s.followers} ${s.followers === 1 ? 'follower' : 'followers'}`}</p>
                </div>
                <Badge tone={TONE[ph]}>{PHASE_LABEL[ph]}</Badge>
              </div>
            );
          })}
          <p className="text-xs text-text-muted">Tap “I’ve arrived” in the phone app when you reach the gate. Alerts and the fresh photo go from the phone only.</p>
        </Card>
        <div className="grid grid-cols-2 content-start gap-sm">
          <Stat label="Followers" value={String(stats?.followers ?? '–')} sub={stats?.followers_week_change ? `+${stats.followers_week_change} this week` : undefined} />
          <Stat label="Alert opens today" value={String(stats?.alert_opens_today ?? '–')} />
          <Stat label="Profile views this week" value={String(stats?.profile_views_week ?? '–')} />
          <Stat label="Rating" value={stats?.rating_count ? Number(stats.avg_rating).toFixed(1) : '–'} sub={stats?.rating_count ? `${stats.rating_count} ratings` : 'No ratings yet'} />
        </div>
      </div>
    </div>
  );
}
