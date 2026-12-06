import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Check } from 'lucide-react-native';
import {
  cutoffPhrase,
  formatIstTime,
  handOverGroups,
  markOpensAt,
  segmentCounts,
  segmentOf,
  slotDayLabel,
  slotWindowLabel,
  type OrderSegment,
  type VendorOrder,
} from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Banner, Card, Chip, EmptyState, Icon, ItemArt, SegmentedControl, SkeletonBlock, Snackbar, Text } from '../../ui';
import { en } from '../../i18n/en';
import { NewOrderCard, type AnswerFn } from './OrderCard';
import { DeliveryList, type MarkOrderFn } from './DeliveryList';
import { AcceptAll } from './AcceptAll';
import { canMarkOrder, firstName, groupByVisit, handoverText, lineText, societiesLabel, whatToCarry, type Visit } from './logic';
import { PastOrders } from './PastOrders';
import { usePackTicks } from './packTicks';

const s = en.vendorOrders;

/** Spec §6.4: New · Pack · Hand over · Past. */
export type OrdersSegment = OrderSegment;

/** Old links (`?tab=confirmed`, before 2026-12-06) open Hand over. */
export function segmentFromParam(tab: string | undefined): OrdersSegment {
  if (tab === 'pack' || tab === 'past' || tab === 'new') return tab;
  if (tab === 'handover' || tab === 'confirmed') return 'handover';
  return 'new';
}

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

/** Pack: what to carry as a checklist; ticks stay on this phone (spec §6.4). Every row is 56 dp. */
function CarryChecklist({ v }: { v: Visit }) {
  const t = useTheme();
  const c = t.colors;
  const lines = whatToCarry(v.orders);
  const [ticks, toggle] = usePackTicks(v.key);
  const done = lines.filter((l) => ticks.has(l.key)).length;
  return (
    <Card style={{ gap: t.spacing.xxs }} testID={`carry-${v.key}`}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <Text variant="sectionLabel" color="textSecondary">{s.carryTitle}</Text>
        <Text variant="caption" weight="600" color={done === lines.length && lines.length ? 'accent' : 'textSecondary'} testID={`carry-progress-${v.key}`}>{s.carryProgress(done, lines.length)}</Text>
      </View>
      {lines.map((l, i) => {
        const on = ticks.has(l.key);
        return (
          <Pressable
            key={l.key}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={s.carryTick(l.name, l.label, on)}
            onPress={() => toggle(l.key)}
            testID={`carry-line-${l.name}`}
            style={[styles.row, { gap: t.spacing.sm, minHeight: t.layout.vendorPrimaryHeight, opacity: on ? 0.6 : 1 }, i ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.divider } : null]}
          >
            <ItemArt name={l.name} size={36} />
            <View style={styles.flex}>
              <Text variant="label" weight="700" strike={on}>{l.name}</Text>
              <Text variant="caption" weight="400" color="textSecondary">{s.carryOrders(l.orders)}</Text>
            </View>
            <Text variant="price" weight="600" testID={`carry-qty-${l.name}`}>{l.label}</Text>
            <View
              style={{ width: 28, height: 28, borderRadius: t.radius.tile, borderWidth: 2, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accent : c.surface, alignItems: 'center', justifyContent: 'center' }}
              testID={on ? `carry-ticked-${l.name}` : undefined}
            >
              {on ? <Icon icon={Check} size={18} color="onPrimary" /> : null}
            </View>
          </Pressable>
        );
      })}
    </Card>
  );
}

/** Pack: one card per order with its number big, so each bag can be labelled (spec §6.4). */
function BagCard({ o, onOpen }: { o: VendorOrder; onOpen?: (id: string) => void }) {
  const t = useTheme();
  return (
    <Card onPress={onOpen ? () => onOpen(o.id) : undefined} accessibilityLabel={s.openOrderA11y(o.buyer_name)} testID={`bag-${o.id}`} style={{ gap: t.spacing.xxs }}>
      <View style={[styles.row, { gap: t.spacing.sm }]}>
        <Text variant="cardTitle" style={{ fontVariant: ['tabular-nums'] }}>{`#${o.number}`}</Text>
        <View style={styles.flex}>
          <Text variant="label" weight="700" align="right">{firstName(o.buyer_name)}</Text>
          <Text variant="caption" weight="400" color="textSecondary" align="right">{handoverText(o)}</Text>
        </View>
      </View>
      {o.lines.map((l) => (
        <Text key={l.item_id} variant="bodySmall">{lineText(l)}</Text>
      ))}
    </Card>
  );
}

const firstMarkable = (v: Visit, now: Date) => v.orders.find((o) => canMarkOrder(o, now));

/**
 * V-13 Orders (vendor revamp spec §6.4): visit chips over **New · Pack · Hand over · Past**. Pure view for tests; the route
 * owns the queries. States: loading skeleton, error and offline without data, cached data with a banner, empty per segment.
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
  onOpen,
  past,
  pastLoading = false,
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
  /** Open the order detail screen. */
  onOpen?: (id: string) => void;
  /** Past segment (last 30 days). */
  past?: VendorOrder[];
  pastLoading?: boolean;
}) {
  const t = useTheme();
  const [toast, setToast] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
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

  const counts = segmentCounts(orders, now);
  const inSegment = segment === 'past' ? [] : orders.filter((o) => segmentOf(o, now) === segment);
  const visits = groupByVisit(inSegment);
  // New: all visits by default, so nothing waits unseen. Pack and Hand over: the next visit with work.
  const fallback = segment === 'new' ? 'all' : (visits[0]?.key ?? 'all');
  const filter = picked && (picked === 'all' || visits.some((v) => v.key === picked)) ? picked : fallback;
  const shown = filter === 'all' ? visits : visits.filter((v) => v.key === filter);

  const chips =
    visits.length > 1 ? (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.spacing.xs }} testID="vo-filter">
        <Chip label={s.allVisits} selected={filter === 'all'} onPress={() => setPicked('all')} testID="vo-filter-all" />
        {visits.map((v) => (
          <Chip
            key={v.key}
            label={s.visitChip(slotDayLabel(v.slot_start, now), slotWindowLabel(v.slot_start, v.slot_end), societiesLabel(v), v.orders.length)}
            selected={filter === v.key}
            onPress={() => setPicked(v.key)}
            testID={`vo-filter-${v.key}`}
          />
        ))}
      </ScrollView>
    ) : null;

  let body;
  if (segment === 'past') {
    body = <PastOrders orders={past} loading={pastLoading} now={now} onMark={onMark} onDone={setToast} />;
  } else if (!visits.length) {
    body =
      segment === 'new' ? (
        <EmptyState illustration="list" art="noRequests" title={s.noNew} body={s.noNewRing} actionLabel={s.shareQr} onAction={onShareQr} testID="vo-new-empty" />
      ) : segment === 'pack' ? (
        <EmptyState illustration="crate" title={s.noPack} body={s.noPackBody} testID="vo-pack-empty" />
      ) : (
        <EmptyState illustration="door" title={s.noHandOver} body={s.noHandOverBody} testID="vo-handover-empty" />
      );
  } else if (segment === 'new') {
    body = (
      <View style={{ gap: t.spacing.md }} testID="vo-new">
        <Text variant="bodySmall" color="textSecondary">{s.newSub}</Text>
        {chips}
        {shown.map((v) => (
          <View key={v.key} style={{ gap: t.spacing.sm }}>
            <VisitHeader v={v} now={now} sub={v.orders.some((o) => o.status === 'placed') ? s.replyBy(cutoffPhrase(v.slot_start, now)) : undefined} />
            <AcceptAll orders={v.orders} now={now} onAnswer={onAnswer} onDone={setToast} testID={`accept-all-${v.key}`} />
            {v.orders.map((o) => <NewOrderCard key={o.id} o={o} onAnswer={onAnswer} onDone={setToast} onOpen={onOpen} />)}
          </View>
        ))}
      </View>
    );
  } else if (segment === 'pack') {
    body = (
      <View style={{ gap: t.spacing.md }} testID="vo-pack">
        <Text variant="bodySmall" color="textSecondary">{s.packSub}</Text>
        {chips}
        {shown.map((v) => (
          <View key={v.key} style={{ gap: t.spacing.sm }}>
            <VisitHeader v={v} now={now} sub={s.handOverOpensAt(formatIstTime(markOpensAt(v.slot_start)))} />
            <CarryChecklist v={v} />
            <Text variant="sectionLabel" color="textSecondary">{s.packByOrder}</Text>
            {v.orders.map((o) => <BagCard key={o.id} o={o} onOpen={onOpen} />)}
          </View>
        ))}
      </View>
    );
  } else {
    body = (
      <View style={{ gap: t.spacing.md }} testID="vo-handover">
        <Text variant="bodySmall" color="textSecondary">{s.handOverListSub}</Text>
        {chips}
        {shown.map((v) => (
          <View key={v.key} style={{ gap: t.spacing.sm }}>
            <VisitHeader v={v} now={now} />
            <DeliveryList
              testID={`vo-deliver-${v.key}`}
              orders={v.orders}
              sections={handOverGroups(v.orders).map((g) => ({
                key: g.key,
                title: g.kind === 'pickup' ? s.pickupGroup : g.tower ? s.towerGroup(g.tower) : s.noTowerGroup,
                orders: g.orders,
              }))}
              enabled={!!firstMarkable(v, now)}
              opensAt={formatIstTime(markOpensAt(v.slot_start))}
              onMark={onMark}
              onOpen={onOpen}
            />
          </View>
        ))}
      </View>
    );
  }

  return (
    <View style={{ gap: t.spacing.md }} testID="vendor-orders">
      <SegmentedControl
        testID="vo-segments"
        value={segment}
        onChange={(next) => {
          setPicked(null);
          onSegment(next);
        }}
        options={[
          { value: 'new', label: s.segCount(s.segNew, counts.new) },
          { value: 'pack', label: s.segCount(s.segPack, counts.pack) },
          { value: 'handover', label: s.segCount(s.segHandOver, counts.handover) },
          { value: 'past', label: en.vendorItems.segPast },
        ]}
      />
      {offline ? <Banner kind="offline" message={en.system.offlineBannerNoTime} testID="vo-offline-banner" /> : error ? <Banner reveal={false} kind="error" message={s.loadError} testID="vo-error-banner" /> : null}
      {body}
      {toast ? <Snackbar key={toast} kind="success" message={toast} testID="vo-toast" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
});
