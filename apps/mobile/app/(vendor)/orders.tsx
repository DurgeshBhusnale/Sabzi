import { router, useLocalSearchParams } from 'expo-router';
import { Banner, Screen, TopAppBar } from '../../src/ui';
import { segmentFromParam, VendorOrdersView } from '../../src/features/vendor-orders/VendorOrdersView';
import { useInvalidateVendorOrders, useVendorOrders, useVendorPastOrders } from '../../src/features/vendor-orders/hooks';
import { answerOrder, markOrderDelivery } from '../../src/features/orders/api';
import { TakingOrdersPill, useTakingOrders } from '../../src/features/vendor/TakingOrders';
import { NetworkBanner } from '../../src/features/system/NetworkBanner';
import { useOffline } from '../../src/lib/offline/OfflineProvider';
import { en } from '../../src/i18n/en';

/** V-13 Orders (vendor revamp spec §6.4): New · Pack · Hand over · Past, with the Taking orders pill in the header. */
export default function VendorOrders() {
  const params = useLocalSearchParams<{ tab?: string }>();
  // The segment lives in the URL so Home's reminders can open Hand over even when this screen is already mounted.
  const segment = segmentFromParam(params.tab);
  const q = useVendorOrders();
  const past = useVendorPastOrders(segment === 'past');
  const invalidate = useInvalidateVendorOrders();
  const { online } = useOffline();
  const taking = useTakingOrders();

  return (
    <Screen
      header={
        <TopAppBar
          title={en.vendorOrders.title}
          right={taking.paused !== undefined ? <TakingOrdersPill paused={taking.paused} busy={taking.busy} onPress={() => taking.request(taking.paused === true)} /> : undefined}
        />
      }
      refreshing={q.isRefetching}
      onRefresh={() => Promise.all([q.refetch(), segment === 'past' ? past.refetch() : null])}
    >
      {taking.error ? <Banner kind="error" message={taking.error} testID="pause-error" /> : null}
      {taking.paused ? <Banner kind="pending" reveal={false} message={en.vendorItems.pausedBanner} actionLabel={en.vendorItems.resume} onAction={() => taking.request(true)} testID="orders-paused" /> : null}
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
        onOpen={(id) => router.push({ pathname: '/vendor/order/[id]', params: { id } })}
        past={past.data}
        pastLoading={past.isLoading}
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
