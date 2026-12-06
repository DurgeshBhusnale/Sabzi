import { router, useLocalSearchParams } from 'expo-router';
import { Screen, TopAppBar } from '../../src/ui';
import { VendorOrdersView, type OrdersSegment } from '../../src/features/vendor-orders/VendorOrdersView';
import { useInvalidateVendorOrders, useVendorOrders, useVendorPastOrders } from '../../src/features/vendor-orders/hooks';
import { answerOrder, markOrderDelivery } from '../../src/features/orders/api';
import { useTakingOrders } from '../../src/features/vendor/TakingOrders';
import { NetworkBanner } from '../../src/features/system/NetworkBanner';
import { useOffline } from '../../src/lib/offline/OfflineProvider';
import { en } from '../../src/i18n/en';

/** V-13 (shop revamp): Orders tab — New, Confirmed and Past; "Taking orders" switch (vendor catalogue, 2026-11-29). */
export default function VendorOrders() {
  const params = useLocalSearchParams<{ tab?: string }>();
  // The segment lives in the URL so the Today reminder can open Confirmed even when this screen is already mounted.
  const segment: OrdersSegment = params.tab === 'confirmed' ? 'confirmed' : params.tab === 'past' ? 'past' : 'new';
  const q = useVendorOrders();
  const past = useVendorPastOrders(segment === 'past');
  const invalidate = useInvalidateVendorOrders();
  const { online } = useOffline();
  const taking = useTakingOrders();

  return (
    <Screen header={<TopAppBar title={en.vendorOrders.title} />} refreshing={q.isRefetching} onRefresh={() => Promise.all([q.refetch(), segment === 'past' ? past.refetch() : null])}>
      {q.data ? <NetworkBanner dataUpdatedAt={q.dataUpdatedAt || undefined} /> : null}
      <VendorOrdersView
        orders={q.data}
        loading={q.isLoading}
        error={q.isError}
        offline={!online && !q.data}
        segment={segment}
        onSegment={(next) => router.setParams({ tab: next })}
        onRetry={() => q.refetch()}
        onShareQr={() => router.push('/vendor/qr')}
        past={past.data}
        pastLoading={past.isLoading}
        ordersPaused={taking.paused}
        pauseBusy={taking.busy}
        onSetTakingOrders={taking.request}
        pauseError={taking.error}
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
      {taking.dialog}
    </Screen>
  );
}
