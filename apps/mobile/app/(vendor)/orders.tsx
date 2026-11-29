import { router, useLocalSearchParams } from 'expo-router';
import { Screen, TopAppBar } from '../../src/ui';
import { VendorOrdersView, type OrdersSegment } from '../../src/features/vendor-orders/VendorOrdersView';
import { useInvalidateVendorOrders, useVendorOrders } from '../../src/features/vendor-orders/hooks';
import { answerOrder, markOrderDelivery } from '../../src/features/orders/api';
import { NetworkBanner } from '../../src/features/system/NetworkBanner';
import { useOffline } from '../../src/lib/offline/OfflineProvider';
import { en } from '../../src/i18n/en';

/** V-13 (shop revamp): Orders tab — New (accept / reject / change price) and Confirmed (what to carry, delivery). */
export default function VendorOrders() {
  const params = useLocalSearchParams<{ tab?: string }>();
  // The segment lives in the URL so the Today reminder can open Confirmed even when this screen is already mounted.
  const segment: OrdersSegment = params.tab === 'confirmed' ? 'confirmed' : 'new';
  const q = useVendorOrders();
  const invalidate = useInvalidateVendorOrders();
  const { online } = useOffline();
  return (
    <Screen header={<TopAppBar title={en.vendorOrders.title} />} refreshing={q.isRefetching} onRefresh={() => q.refetch()}>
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
    </Screen>
  );
}
