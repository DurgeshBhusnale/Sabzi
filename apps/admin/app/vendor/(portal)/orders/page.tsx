'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { addDays, toIstDate } from '@sabzi/shared/format';
import { Button, Card, Empty, Skeleton } from '../../../../components/ui';
import { OfflineNotice, PageHead, useOnline } from '../../../../components/vendor/ui';
import { OrdersWorkspace, type OrdersTab } from '../../../../components/vendor/orders/OrdersWorkspace';
import { answerOrder, markOrders, setOrdersPaused, vendorOrders } from '../../../../lib/vendor/api';
import { askNotifications, canAskNotifications } from '../../../../lib/vendor/alerts';
import { useData } from '../../../../lib/hooks';
import { useVendor } from '../../../../lib/vendor/session';
import { useVendorOrders } from '../../../../lib/vendor/ordersStore';

function OrdersPage() {
  const params = useSearchParams();
  const router = useRouter();
  const tab: OrdersTab = params.get('tab') === 'confirmed' ? 'confirmed' : params.get('tab') === 'past' ? 'past' : 'new';
  const v = useVendor();
  const o = useVendorOrders();
  const online = useOnline();
  const [askable, setAskable] = useState(canAskNotifications());
  const past = useData(() => (tab === 'past' ? vendorOrders({ from: addDays(toIstDate(), -30), to: toIstDate() }) : Promise.resolve(null)), [tab]);
  const paused = v.vendor?.orders_paused_on === toIstDate();
  const updated = o.updatedAt ? new Date(o.updatedAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : null;
  return (
    <div className="flex flex-col gap-md">
      <PageHead title="Orders" sub={updated ? `Updates every 15 seconds · last ${updated}` : undefined} />
      <OfflineNotice online={online} />
      {o.loading && !o.orders ? <Skeleton rows={8} /> : !o.orders ? (
        <Card><Empty title="Couldn't load your orders" body="Check your internet and try again." action={<Button onClick={o.refresh}>Try again</Button>} /></Card>
      ) : (
        <OrdersWorkspace
          orders={o.orders}
          past={past.data}
          pastLoading={past.loading}
          paused={paused}
          tab={tab}
          onTab={(t) => router.replace(t === 'new' ? '/vendor/orders' : `/vendor/orders?tab=${t}`)}
          notifyButton={askable ? <Button variant="secondary" onClick={async () => { await askNotifications(); setAskable(canAskNotifications()); }}>Turn on order alerts</Button> : null}
          deps={{
            answer: answerOrder,
            mark: markOrders,
            setPaused: async (p) => { await setOrdersPaused(p); await v.reload(); },
            refresh: async () => { await o.refresh(); if (tab === 'past') past.reload(); },
          }}
        />
      )}
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={<Skeleton rows={8} />}><OrdersPage /></Suspense>;
}
