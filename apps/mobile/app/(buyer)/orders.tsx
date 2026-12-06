import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import type { OrderFilter, OrderSummary } from '@sabzi/shared';
import { useTheme } from '../../src/theme/ThemeProvider';
import { Dialog, Screen, Snackbar, TopAppBar } from '../../src/ui';
import { OrdersView } from '../../src/features/account-shop/OrdersView';
import { useMyOrders, useRateableVendors } from '../../src/features/account-shop/hooks';
import { useReorder } from '../../src/features/account-shop/useReorder';
import type { CardAction } from '../../src/features/account-shop/orderView';
import { cancelOrder, orderKeys } from '../../src/features/orders/api';
import { NetworkBanner } from '../../src/features/system/NetworkBanner';
import { useOffline } from '../../src/lib/offline/OfflineProvider';
import { AppErrorException } from '../../src/lib/errors';
import { en } from '../../src/i18n/en';

/** Orders tab (spec §4.10, ref 07): filters, order cards, cancel / review / reorder / rate. */
export default function BuyerOrders() {
  const t = useTheme();
  const q = useMyOrders();
  const qc = useQueryClient();
  const { online } = useOffline();
  const [filter, setFilter] = useState<OrderFilter>('all');
  const [confirm, setConfirm] = useState<OrderSummary | null>(null);
  const [busy, setBusy] = useState<{ id: string; action: CardAction } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  // Owner fix 2026-12-06: a failed cancel is told inside that order's card, under its buttons.
  const [cardError, setCardError] = useState<{ id: string; message: string } | null>(null);
  const re = useReorder();
  const rateable = useRateableVendors((q.data ?? []).filter((o) => o.status === 'delivered').map((o) => o.vendor_id));
  const open = (o: OrderSummary) => router.push({ pathname: '/buyer/orders/[id]', params: { id: o.id } });

  return (
    <Screen header={<TopAppBar title={en.account.orders.title} />} refreshing={q.isRefetching} onRefresh={() => q.refetch()}>
      <NetworkBanner dataUpdatedAt={q.dataUpdatedAt || undefined} />
      {toast ? <Snackbar kind="success" message={toast} testID="orders-toast" /> : null}
      <View style={{ gap: t.spacing.md }}>
        <OrdersView
          orders={q.data}
          loading={q.isLoading}
          error={q.isError}
          offline={!online}
          filter={filter}
          onFilter={setFilter}
          rateable={rateable}
          busy={busy ?? (re.busyId ? { id: re.busyId, action: 'reorder' } : null)}
          onRetry={() => q.refetch()}
          onShop={() => router.navigate('/(buyer)/home')}
          noticeFor={(id) => re.noticeFor(id) ?? (cardError?.id === id ? { kind: 'error', message: cardError.message } : null)}
          handlers={{
            onOpen: open,
            onCancel: setConfirm,
            onReorder: (o) => void re.reorder(o),
            onRate: (o) => router.push({ pathname: '/buyer/review', params: { vendorId: o.vendor_id, name: o.vendor_name } }),
          }}
        />
      </View>
      <Dialog
        visible={!!confirm}
        kind="destructive"
        title={en.account.orders.cancelTitle}
        body={confirm ? en.account.orders.cancelBody(confirm.vendor_name) : ''}
        confirmLabel={en.account.orders.cancelConfirm}
        cancelLabel={en.account.orders.keep}
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          const o = confirm;
          setConfirm(null);
          if (!o) return;
          setBusy({ id: o.id, action: 'cancel' });
          setCardError(null);
          setToast(null);
          try {
            await cancelOrder(o.id);
            setToast(en.account.orders.cancelled);
          } catch (e) {
            setCardError({ id: o.id, message: e instanceof AppErrorException ? e.message : en.errors.unknown });
          } finally {
            setBusy(null);
            await qc.invalidateQueries({ queryKey: orderKeys.all });
          }
        }}
      />
      {re.dialog}
    </Screen>
  );
}
