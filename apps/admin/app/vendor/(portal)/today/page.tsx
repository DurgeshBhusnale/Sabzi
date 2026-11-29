'use client';
import { toIstDate } from '@sabzi/shared/format';
import { toAnswerCount, unmarkedCount } from '@sabzi/shared/vendorOrders';
import { Button, Card, Empty, Skeleton } from '../../../../components/ui';
import { OfflineNotice, useOnline } from '../../../../components/vendor/ui';
import { TodayView } from '../../../../components/vendor/TodayView';
import { getStats, getStopsToday, isMenuPublishedToday } from '../../../../lib/vendor/api';
import { useData } from '../../../../lib/hooks';
import { useVendor } from '../../../../lib/vendor/session';
import { useVendorOrders } from '../../../../lib/vendor/ordersStore';

export default function TodayPage() {
  const v = useVendor();
  const o = useVendorOrders();
  const online = useOnline();
  const d = useData(async () => {
    const [stops, stats, published] = await Promise.all([getStopsToday(), getStats().catch(() => null), isMenuPublishedToday(v.account!.user_id, toIstDate())]);
    return { stops, stats, published };
  });
  if (d.loading && !d.data) return <Skeleton rows={8} />;
  if (!d.data) return <Card><Empty title="Couldn't load today" body="Check your internet and try again." action={<Button onClick={d.reload}>Try again</Button>} /></Card>;
  return (
    <div className="flex flex-col gap-md">
      <OfflineNotice online={online} />
      <TodayView vendor={v.vendor!} stops={d.data.stops} published={d.data.published} stats={d.data.stats}
        newOrders={o.orders ? toAnswerCount(o.orders) : 0} unmarked={o.orders ? unmarkedCount(o.orders) : 0} />
    </div>
  );
}
