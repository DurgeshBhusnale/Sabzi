import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { EmptyState, Screen, SkeletonBlock, Snackbar, TopAppBar } from '../../../src/ui';
import { OrderDetailView } from '../../../src/features/vendor-orders/OrderDetailView';
import { useInvalidateVendorOrders, useVendorOrders, useVendorPastOrders } from '../../../src/features/vendor-orders/hooks';
import { answerOrder, markOrderDelivery } from '../../../src/features/orders/api';
import { en } from '../../../src/i18n/en';

/** Vendor order detail (spec §6.4), from any Orders segment. Looks in the live list first, then the last 30 days. */
export default function VendorOrderDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const live = useVendorOrders();
  const inLive = live.data?.find((o) => o.id === id);
  const past = useVendorPastOrders(live.isSuccess && !inLive);
  const o = inLive ?? past.data?.find((x) => x.id === id);
  const invalidate = useInvalidateVendorOrders();
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/(vendor)/orders'));
  const loading = live.isLoading || (!inLive && past.isLoading);
  return (
    <Screen header={<TopAppBar title={o ? en.vendorOrders.detailTitle(o.number) : en.vendorOrders.title} onBack={back} />} refreshing={live.isRefetching} onRefresh={() => live.refetch()}>
      {o ? (
        <OrderDetailView
          o={o}
          onDone={setToast}
          onAnswer={async (a) => {
            const r = await answerOrder(a);
            await invalidate();
            return r;
          }}
          onMark={async (ids, outcome, opts) => {
            await markOrderDelivery(ids, outcome, opts);
            await invalidate();
          }}
        />
      ) : loading ? (
        <SkeletonBlock kind="list" count={3} />
      ) : (
        <EmptyState illustration="search" title={en.vendorOrders.notFound} body={en.vendorOrders.notFoundBody} actionLabel={en.vendorOrders.backToOrders} onAction={back} testID="order-not-found" />
      )}
      {toast ? <Snackbar kind="success" message={toast} testID="detail-toast" /> : null}
    </Screen>
  );
}
