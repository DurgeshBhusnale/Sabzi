import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { cutoffPhrase, formatIstTime, markOpensAt, slotDayLabel, slotWindowLabel, type VendorOrder } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Banner, Card, Chip, EmptyState, ItemArt, SegmentedControl, SkeletonBlock, Snackbar, Text } from '../../ui';
import { en } from '../../i18n/en';
import { NewOrderCard, type AnswerFn } from './OrderCard';
import { DeliveryList, type MarkOrderFn } from './DeliveryList';
import { canMarkOrder, groupByVisit, newOrders, societiesLabel, toAnswerCount, toDeliverOrders, whatToCarry, type Visit } from './logic';
import { PastOrders, TakingOrdersSwitch } from './PastOrders';

const s = en.vendorOrders;

export type OrdersSegment = 'new' | 'confirmed' | 'past';

function VisitHeader({ v, now, sub }: { v: Visit; now: Date; sub?: string }) {
  const t = useTheme();
  return (
    <View style={{ gap: 2, marginTop: t.spacing.xs }} testID={`visit-${v.key}`}>
      <Text variant="sectionTitle">{slotDayLabel(v.slot_start, now)}</Text>
      <Text variant="bodySmall" color="textSecondary">
        {[slotWindowLabel(v.slot_start, v.slot_end), v.gate_name, societiesLabel(v)].filter(Boolean).join(' · ')}
      </Text>
      {sub ? <Text variant="caption" color="dealAmberText">{sub}</Text> : null}
    </View>
  );
}

/** Sum of quantities per item over the visit's accepted orders. */
function CarryCard({ v }: { v: Visit }) {
  const t = useTheme();
  const lines = whatToCarry(v.orders);
  return (
    <Card style={{ gap: t.spacing.xs }} testID={`carry-${v.key}`}>
      {lines.map((l, i) => (
        <View key={l.key} style={[styles.row, { gap: t.spacing.sm }, i ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.colors.divider, paddingTop: t.spacing.xs } : null]} testID={`carry-line-${l.name}`}>
          <ItemArt name={l.name} size={36} />
          <View style={styles.flex}>
            <Text variant="label" weight="700">{l.name}</Text>
            <Text variant="caption" color="textSecondary">{s.carryOrders(l.orders)}</Text>
          </View>
          <Text variant="price" weight="600" testID={`carry-qty-${l.name}`}>{l.label}</Text>
        </View>
      ))}
    </Card>
  );
}

/** Marking opens 30 min before the visit (later for none: an undone order may be markable after the usual deadline). */
const visitOpen = (v: Visit, now: Date) => v.orders.some((o) => canMarkOrder(o, now));
const pendingToMark = (v: Visit, now: Date) => v.orders.filter((o) => o.status === 'confirmed' && canMarkOrder(o, now)).length;

/** Confirmed segment: orders still to hand over, by visit, with what to carry. Marked orders move to Past. */
function ConfirmedList({ orders, now, onMark }: { orders: VendorOrder[]; now: Date; onMark: MarkOrderFn }) {
  const t = useTheme();
  const visits = groupByVisit(toDeliverOrders(orders, now));
  const firstOpen = visits.find((v) => pendingToMark(v, now) > 0);
  const [picked, setPicked] = useState<string | null>(null);
  const filter = picked && (picked === 'all' || visits.some((v) => v.key === picked)) ? picked : (firstOpen?.key ?? 'all');
  if (!visits.length) {
    return <EmptyState illustration="list" art="noRequests" title={s.noConfirmed} body={s.noConfirmedBody} testID="vo-confirmed-empty" />;
  }
  const shown = filter === 'all' ? visits : visits.filter((v) => v.key === filter);
  return (
    <View style={{ gap: t.spacing.md }} testID="vo-confirmed">
      <Text variant="bodySmall" color="textSecondary">{s.confirmedSub}</Text>
      <View style={[styles.row, { gap: t.spacing.xs, flexWrap: 'wrap' }]} testID="vo-filter">
        <Chip label={s.filterAll} selected={filter === 'all'} onPress={() => setPicked('all')} testID="vo-filter-all" />
        {visits.map((v) => {
          const left = pendingToMark(v, now);
          const label = `${societiesLabel(v)} · ${slotDayLabel(v.slot_start, now)}`;
          return <Chip key={v.key} label={left ? `${label} (${left})` : label} selected={filter === v.key} onPress={() => setPicked(v.key)} testID={`vo-filter-${v.key}`} />;
        })}
      </View>
      {shown.map((v) => (
        <View key={v.key} style={{ gap: t.spacing.sm }}>
          <VisitHeader v={v} now={now} />
          <Text variant="sectionLabel" color="textSecondary">{s.carryTitle}</Text>
          <CarryCard v={v} />
          <Text variant="sectionLabel" color="textSecondary">{s.ordersTitle}</Text>
          <DeliveryList
            testID={`vo-deliver-${v.key}`}
            orders={v.orders}
            enabled={visitOpen(v, now)}
            opensAt={formatIstTime(markOpensAt(v.slot_start))}
            onMark={onMark}
          />
        </View>
      ))}
    </View>
  );
}

/** New segment: orders grouped by visit, each with Accept / Reject / Change price. */
function NewList({ orders, now, onAnswer, onShareQr, onDone }: { orders: VendorOrder[]; now: Date; onAnswer: AnswerFn; onShareQr: () => void; onDone: (m: string) => void }) {
  const t = useTheme();
  const visits = groupByVisit(newOrders(orders, now));
  if (!visits.length) {
    return <EmptyState illustration="list" art="noRequests" title={s.noNew} body={s.noNewBody} actionLabel={s.shareQr} onAction={onShareQr} testID="vo-new-empty" />;
  }
  return (
    <View style={{ gap: t.spacing.md }} testID="vo-new">
      <Text variant="bodySmall" color="textSecondary">{s.newSub}</Text>
      {visits.map((v) => (
        <View key={v.key} style={{ gap: t.spacing.sm }}>
          <VisitHeader v={v} now={now} sub={v.orders.some((o) => o.status === 'placed') ? s.replyBy(cutoffPhrase(v.slot_start, now)) : undefined} />
          {v.orders.map((o) => <NewOrderCard key={o.id} o={o} onAnswer={onAnswer} onDone={onDone} />)}
        </View>
      ))}
    </View>
  );
}

/**
 * V-13 (shop revamp): vendor Orders tab with New and Confirmed segments. Pure view for tests; the route owns the query.
 * States: loading skeleton, error (no data), offline (no data), cached data with an offline/error banner, empty.
 */
export function VendorOrdersView({
  orders,
  loading,
  error,
  offline = false,
  now = new Date(),
  segment,
  onSegment,
  onAnswer,
  onMark,
  onRetry,
  onShareQr,
  past,
  pastLoading = false,
  ordersPaused,
  pauseBusy,
  pauseError,
  onSetTakingOrders,
}: {
  orders: VendorOrder[] | undefined;
  loading: boolean;
  error?: boolean;
  offline?: boolean;
  now?: Date;
  segment: OrdersSegment;
  onSegment: (s: OrdersSegment) => void;
  onAnswer: AnswerFn;
  onMark: MarkOrderFn;
  onRetry?: () => void;
  onShareQr: () => void;
  /** Past segment (last 30 days). */
  past?: VendorOrder[];
  pastLoading?: boolean;
  /** "Not taking orders today"; the switch is hidden when undefined. */
  ordersPaused?: boolean;
  pauseBusy?: boolean;
  /** Shown right under the switch when changing it failed. */
  pauseError?: string | null;
  onSetTakingOrders?: (takeOrders: boolean) => void;
}) {
  const t = useTheme();
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);
  if (loading && !orders) return <View testID="vo-loading"><SkeletonBlock kind="list" count={3} /></View>;
  if (!orders) {
    return offline ? (
      <EmptyState illustration="offline" title={s.offlineTitle} body={s.offlineBody} actionLabel={en.common.retry} onAction={onRetry} testID="vo-offline" />
    ) : (
      <EmptyState illustration="list" title={s.loadError} body={en.errors.unknown} actionLabel={en.common.retry} onAction={onRetry} testID="vo-error" />
    );
  }
  const toAnswer = toAnswerCount(orders, now);
  const visits = groupByVisit(toDeliverOrders(orders, now));
  const toMark = visits.reduce((n, v) => n + pendingToMark(v, now), 0);
  return (
    <View style={{ gap: t.spacing.md }} testID="vendor-orders">
      <SegmentedControl
        testID="vo-segments"
        value={segment}
        onChange={onSegment}
        options={[
          { value: 'new', label: s.segCount(s.segNew, toAnswer) },
          { value: 'confirmed', label: toMark ? `${s.segConfirmed} (${s.toMark(toMark)})` : s.segConfirmed },
          { value: 'past', label: en.vendorItems.segPast },
        ]}
      />
      {ordersPaused !== undefined && onSetTakingOrders && segment !== 'past' ? (
        <TakingOrdersSwitch paused={ordersPaused} busy={pauseBusy} onChange={onSetTakingOrders} />
      ) : null}
      {pauseError && segment !== 'past' ? (
        <Banner kind="error" message={pauseError} testID="pause-error" />
      ) : null}
      {offline ? <Banner kind="offline" message={en.system.offlineBannerNoTime} testID="vo-offline-banner" /> : error ? <Banner reveal={false} kind="error" message={s.loadError} testID="vo-error-banner" /> : null}
      {segment === 'past' ? (
        <PastOrders orders={past} loading={pastLoading} now={now} onMark={onMark} onDone={setToast} />
      ) : segment === 'confirmed' ? (
        <ConfirmedList orders={orders} now={now} onMark={onMark} />
      ) : (
        <NewList orders={orders} now={now} onAnswer={onAnswer} onShareQr={onShareQr} onDone={setToast} />
      )}
      {toast ? <Snackbar key={toast} kind="success" message={toast} testID="vo-toast" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
});
