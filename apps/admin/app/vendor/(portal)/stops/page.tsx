'use client';
import { toIstDate } from '@sabzi/shared/format';
import { Button, Card, Empty, Skeleton } from '../../../../components/ui';
import { OfflineNotice, PageHead, useOnline } from '../../../../components/vendor/ui';
import { StopsView } from '../../../../components/vendor/StopsView';
import { getStopsToday, getStopsWeek, skipStop, unskipStop } from '../../../../lib/vendor/api';
import { useData } from '../../../../lib/hooks';
import { useVendorOrders } from '../../../../lib/vendor/ordersStore';

export default function StopsPage() {
  const online = useOnline();
  const o = useVendorOrders();
  const d = useData(async () => { const [week, today] = await Promise.all([getStopsWeek(), getStopsToday()]); return { week, today }; });
  if (d.loading && !d.data) return <Skeleton rows={6} />;
  if (!d.data) return <Card><Empty title="Couldn't load your stops" action={<Button onClick={d.reload}>Try again</Button>} /></Card>;
  return (
    <div className="flex flex-col gap-md">
      <PageHead title="Stops" sub="Your weekly visits, planned with the Pheri team" />
      <OfflineNotice online={online} />
      <StopsView week={d.data.week} today={d.data.today} orders={o.orders ?? []} todayDate={toIstDate()}
        deps={{ skip: async (id) => { await skipStop(id); d.reload(); void o.refresh(); }, unskip: async (id) => { await unskipStop(id); d.reload(); } }} />
    </div>
  );
}
