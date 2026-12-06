import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { orderStatusLabel } from '@sabzi/shared';
import { Dialog, EmptyState, Screen, SkeletonBlock, Snackbar, TopAppBar } from '../../../src/ui';
import { OrderDetailFooter, OrderDetailView } from '../../../src/features/account-shop/OrderDetailView';
import { useOrderDetail } from '../../../src/features/account-shop/hooks';
import { useReorder } from '../../../src/features/account-shop/useReorder';
import { firstName, money, payable, type FooterAction } from '../../../src/features/account-shop/orderView';
import { cancelOrder, orderKeys, reportOrderNotReceived, respondToPrice } from '../../../src/features/orders/api';
import { NetworkBanner } from '../../../src/features/system/NetworkBanner';
import { useOffline } from '../../../src/lib/offline/OfflineProvider';
import { AppErrorException } from '../../../src/lib/errors';
import { en } from '../../../src/i18n/en';

const message = (e: unknown) => (e instanceof AppErrorException ? e.message : en.errors.unknown);

/** Order detail (spec §4.10, ref 05). */
export default function OrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useOrderDetail(id);
  const qc = useQueryClient();
  const { online } = useOffline();
  const re = useReorder();
  const [busy, setBusy] = useState<FooterAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [confirmDispute, setConfirmDispute] = useState(false);
  const [disputeSent, setDisputeSent] = useState(false);
  const o = q.data;
  const d = en.account.detail;

  const run = async (action: FooterAction, fn: () => Promise<void>, done?: string) => {
    setBusy(action);
    setError(null);
    try {
      await fn();
      if (done) setToast(done);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
      await qc.invalidateQueries({ queryKey: orderKeys.all });
    }
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace('/(buyer)/orders'));
  const header = (
    <TopAppBar
      title={o ? d.title(o.number) : undefined}
      subtitle={o ? d.subtitle(orderStatusLabel(o.status, firstName(o.vendor_name)), o.lines.length, money(payable(o))) : undefined}
      onBack={back}
    />
  );

  if (!o) {
    return (
      <Screen header={header}>
        {q.isLoading ? (
          <SkeletonBlock kind="list" count={4} />
        ) : !online ? (
          <EmptyState illustration="offline" art="offline" title={en.account.orders.offlineTitle} body={en.account.orders.offlineBody} actionLabel={en.common.retry} onAction={() => q.refetch()} testID="detail-offline" />
        ) : (
          <EmptyState illustration="list" art="error" title={d.loadError} body={q.error ? message(q.error) : en.errors.unknown} actionLabel={en.common.retry} onAction={() => q.refetch()} testID="detail-load-error" />
        )}
      </Screen>
    );
  }

  return (
    <Screen
      header={header}
      refreshing={q.isRefetching}
      onRefresh={() => q.refetch()}
      footer={
        <OrderDetailFooter
          order={o}
          busy={busy ?? (re.busyId ? 'reorder' : null)}
          disputeSent={disputeSent}
          notice={re.noticeFor(o.id) ?? (error ? { kind: 'error', message: error } : null)}
          handlers={{
            onCancel: () => setConfirmCancel(true),
            onAcceptPrice: () => void run('accept_price', () => respondToPrice(o.id, true), d.priceAccepted),
            onDispute: () => setConfirmDispute(true),
            onReorder: () => void re.reorder(o),
          }}
        />
      }
    >
      <NetworkBanner dataUpdatedAt={q.dataUpdatedAt || undefined} />
      {toast ? <Snackbar kind="success" message={toast} testID="detail-toast" /> : null}
      <OrderDetailView order={o} disputeSent={disputeSent} />
      <Dialog
        visible={confirmCancel}
        kind="destructive"
        title={en.account.orders.cancelTitle}
        body={en.account.orders.cancelBody(o.vendor_name)}
        confirmLabel={en.account.orders.cancelConfirm}
        cancelLabel={en.account.orders.keep}
        onCancel={() => setConfirmCancel(false)}
        onConfirm={() => {
          setConfirmCancel(false);
          // A price review answered "no" is a decline (spec §5.1); any other open order is a plain cancel.
          void run('cancel', () => (o.status === 'price_changed' ? respondToPrice(o.id, false) : cancelOrder(o.id)), en.account.orders.cancelled);
        }}
      />
      <Dialog
        visible={confirmDispute}
        title={d.notReceivedTitle}
        body={d.notReceivedBody(o.vendor_name)}
        confirmLabel={d.notReceivedSend}
        cancelLabel={en.common.cancel}
        onCancel={() => setConfirmDispute(false)}
        onConfirm={() => {
          setConfirmDispute(false);
          void run('dispute', async () => {
            await reportOrderNotReceived(o.id);
            setDisputeSent(true);
          });
        }}
      />
      {re.dialog}
    </Screen>
  );
}
