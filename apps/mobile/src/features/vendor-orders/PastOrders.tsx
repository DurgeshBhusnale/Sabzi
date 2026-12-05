import { useState } from 'react';
import { View } from 'react-native';
import { formatIstTime, hasWeighedItems, slotDayLabel, slotWindowLabel, type VendorOrder } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Banner, Button, Card, EmptyState, SkeletonBlock, Text, Toggle } from '../../ui';
import { AppErrorException } from '../../lib/errors';
import { canUndoMark, firstName, lineText, pastDays } from './logic';
import { FinalAmount, type MarkOrderFn } from './DeliveryList';
import { en } from '../../i18n/en';

const s = en.vendorItems;
const so = en.vendorOrders;

/** Undo a mark made in the last 24 hours ("Not yet delivered"), and add the final amount after weighing. */
function UndoMark({ o, now, onMark, onDone }: { o: VendorOrder; now: Date; onMark: MarkOrderFn; onDone?: (msg: string) => void }) {
  const t = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!canUndoMark(o, now)) return null;
  const until = o.undo_until ?? (o.delivered_at ? new Date(Date.parse(o.delivered_at) + 24 * 3_600_000).toISOString() : null);
  const undo = async () => {
    setBusy(true);
    setError(null);
    try {
      await onMark([o.id], 'reset');
      onDone?.(so.undone);
    } catch (e) {
      setError(e instanceof AppErrorException ? e.message : en.errors.unknown);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: t.spacing.xs, marginTop: t.spacing.xs }} testID={`past-undo-${o.id}`}>
      {o.status === 'delivered' && hasWeighedItems(o.lines) ? <FinalAmount o={o} busy={busy} onMark={onMark} /> : null}
      {until ? <Text variant="caption" weight="400" color="textSecondary">{so.undoUntil(`${slotDayLabel(until, now)} ${formatIstTime(until)}`)}</Text> : null}
      <Button
        variant="secondary"
        label={o.status === 'delivered' ? so.notYetDelivered : so.undoNotDelivered}
        loading={busy}
        disabled={busy}
        onPress={undo}
        testID={`past-undo-btn-${o.id}`}
      />
      {error ? <Banner kind="error" message={error} /> : null}
    </View>
  );
}

/** Past segment: the last 30 days grouped by day, with delivered count and money, so the vendor can look up a complaint. */
export function PastOrders({ orders, loading, now = new Date(), today, onMark, onDone }: {
  orders: VendorOrder[] | undefined;
  loading: boolean;
  now?: Date;
  today?: string;
  /** Undo a mark (24 h) and the final amount; read-only when missing. */
  onMark?: MarkOrderFn;
  onDone?: (msg: string) => void;
}) {
  const t = useTheme();
  if (loading && !orders) return <View testID="vo-past-loading"><SkeletonBlock kind="list" count={3} /></View>;
  const days = pastDays(orders ?? [], today, now);
  if (!days.length) return <EmptyState illustration="list" title={s.pastEmpty} body={s.pastEmptyBody} testID="vo-past-empty" />;
  return (
    <View style={{ gap: t.spacing.md }} testID="vo-past">
      <Text variant="bodySmall" color="textSecondary">{s.pastSub}</Text>
      {days.map((d) => (
        <View key={d.date} style={{ gap: t.spacing.xs }} testID={`past-day-${d.date}`}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <Text variant="sectionTitle">{slotDayLabel(d.orders[0]!.slot_start, now)}</Text>
            <Text variant="bodySmall" weight="600" testID={`past-sum-${d.date}`}>{s.pastDay(d.delivered, d.total)}</Text>
          </View>
          {d.orders.map((o) => (
            <Card key={o.id} testID={`past-${o.id}`} style={{ gap: 2 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: t.spacing.xs }}>
                <Text weight="600" style={{ flex: 1 }}>{s.pastLine(o.number, firstName(o.buyer_name), Number(o.final_amount ?? o.total))}</Text>
                <Text variant="caption" weight="600" color={o.status === 'delivered' ? 'onPrimaryTint' : 'textSecondary'}>{s.pastStatus[o.status] ?? o.status}</Text>
              </View>
              <Text variant="caption" weight="400" color="textSecondary">{[slotWindowLabel(o.slot_start, o.slot_end), o.society_name].filter(Boolean).join(' · ')}</Text>
              <Text variant="caption" weight="400" color="textSecondary" numberOfLines={2}>{o.lines.map(lineText).join(', ')}</Text>
              {onMark ? <UndoMark o={o} now={now} onMark={onMark} onDone={onDone} /> : null}
            </Card>
          ))}
        </View>
      ))}
    </View>
  );
}

/** "Taking orders" switch at the top of the Orders tab. Off = not taking orders until midnight. */
export function TakingOrdersSwitch({ paused, busy, onChange }: { paused: boolean; busy?: boolean; onChange: (takeOrders: boolean) => void }) {
  return (
    <Card tint={paused ? 'amber' : undefined} testID="taking-orders">
      <Toggle
        label={paused ? s.pausedOn : s.takingOrders}
        description={paused ? s.pausedOnBody : s.takingOrdersOn}
        value={!paused}
        onChange={onChange}
        disabled={busy}
        testID="taking-orders-switch"
      />
    </Card>
  );
}
