import { StyleSheet, View } from 'react-native';
import { formatIstTime, formatRupees, markOpensAt, slotDayLabel, slotWindowLabel, type VendorOrder } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Banner, Card, Text } from '../../ui';
import { en } from '../../i18n/en';
import { NewOrderActions, type AnswerFn } from './OrderCard';
import { DeliveryList, type MarkOrderFn } from './DeliveryList';
import { UndoMark } from './PastOrders';
import { canMarkOrder, firstName, handoverText, lineText } from './logic';

const s = en.vendorOrders;

const NEW = ['placed', 'price_changed'];

/** "Placed 9:12 AM → Accepted 9:40 AM → Delivered 6:15 PM". */
export function orderTimeline(o: VendorOrder, now: Date = new Date()): { key: string; label: string; at: string }[] {
  const when = (iso: string) => `${slotDayLabel(iso, now)} ${formatIstTime(iso)}`;
  const rows: { key: string; label: string; at: string }[] = [{ key: 'placed', label: s.tPlaced, at: when(o.created_at) }];
  if (o.answered_at) rows.push({ key: 'answered', label: o.status === 'rejected' ? s.statusLabel.rejected! : o.status === 'price_changed' ? s.tRepriced : s.statusLabel.confirmed!, at: when(o.answered_at) });
  if (o.delivered_at) rows.push({ key: 'delivered', label: o.status === 'not_delivered' ? s.tNotDelivered : s.tDelivered, at: when(o.delivered_at) });
  return rows;
}

/**
 * Order detail (vendor revamp spec §6.4), the same for every segment: number, status, buyer first name, hand-over, visit,
 * the buyer's note, lines, total, the pay-on-delivery reminder, a timeline and the actions for its state.
 * Never shows the buyer's phone. Pure view for tests.
 */
export function OrderDetailView({ o, now = new Date(), onAnswer, onMark, onDone }: { o: VendorOrder; now?: Date; onAnswer: AnswerFn; onMark: MarkOrderFn; onDone: (msg: string) => void }) {
  const t = useTheme();
  const c = t.colors;
  const isNew = NEW.includes(o.status) && Date.parse(o.slot_start) > now.getTime();
  const markable = o.status === 'confirmed' && canMarkOrder(o, now);
  return (
    <View style={{ gap: t.spacing.md }} testID={`order-detail-${o.id}`}>
      <Card style={{ gap: t.spacing.xs }}>
        <View style={[styles.row, { justifyContent: 'space-between', gap: t.spacing.sm }]}>
          <Text variant="h1" accessibilityRole="header" style={{ fontVariant: ['tabular-nums'] }}>{`#${o.number}`}</Text>
          <View style={{ paddingHorizontal: t.spacing.sm, paddingVertical: t.spacing.xxs, borderRadius: t.radius.pill, backgroundColor: isNew ? c.dealAmberTint : c.primaryTint }}>
            <Text variant="caption" weight="600" color={isNew ? 'dealAmberText' : 'onPrimaryTint'} testID="detail-status">{s.statusLabel[o.status] ?? o.status}</Text>
          </View>
        </View>
        <Text variant="cardTitle">{firstName(o.buyer_name)}</Text>
        <Text variant="bodySmall" color="textSecondary">{`${s.handOverLabel}: ${handoverText(o)}`}</Text>
        <Text variant="bodySmall" color="textSecondary">{`${s.visit}: ${slotDayLabel(o.slot_start, now)} ${slotWindowLabel(o.slot_start, o.slot_end)} · ${o.society_name}${o.gate_name ? `, ${o.gate_name}` : ''}`}</Text>
      </Card>

      {o.buyer_note?.trim() ? (
        <View style={{ gap: t.spacing.xxs, padding: t.spacing.sm, borderRadius: t.radius.card, backgroundColor: c.primaryTint }} testID="detail-note">
          <Text variant="caption" weight="600" color="textSecondary">{s.buyerNoteTitle}</Text>
          <Text>{s.buyerNote(o.buyer_note.trim())}</Text>
        </View>
      ) : null}

      <Card style={{ gap: t.spacing.xs }} testID="detail-lines">
        {o.lines.map((l) => (
          <View key={l.item_id} style={[styles.row, { justifyContent: 'space-between', gap: t.spacing.sm }]}>
            <Text style={{ flex: 1 }}>{lineText(l)}</Text>
            <Text color="textSecondary">{formatRupees(Number(l.line_total))}</Text>
          </View>
        ))}
        <View style={[styles.row, { justifyContent: 'space-between', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.divider, paddingTop: t.spacing.xs }]}>
          <Text variant="label" weight="700">{s.total(Number(o.total))}</Text>
          {o.final_amount != null ? <Text variant="label" weight="700">{s.finalShown(Number(o.final_amount))}</Text> : null}
        </View>
        <Text variant="caption" weight="400" color="textSecondary">{s.payReminderYou}</Text>
      </Card>

      {o.vendor_note ? <Text variant="bodySmall" color="textSecondary">{s.yourNote(o.vendor_note)}</Text> : null}

      <Card style={{ gap: t.spacing.xs }} testID="detail-timeline">
        <Text variant="sectionLabel" color="textSecondary">{s.timeline}</Text>
        {orderTimeline(o, now).map((r) => (
          <View key={r.key} style={[styles.row, { gap: t.spacing.sm }]}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.accent }} />
            <Text style={{ flex: 1 }}>{r.label}</Text>
            <Text variant="caption" weight="400" color="textSecondary">{r.at}</Text>
          </View>
        ))}
      </Card>

      {isNew ? (
        <NewOrderActions o={o} onAnswer={onAnswer} onDone={onDone} />
      ) : markable ? (
        <DeliveryList orders={[o]} enabled onMark={onMark} testID="detail-deliver" />
      ) : o.status === 'confirmed' && now.getTime() < markOpensAt(o.slot_start).getTime() ? (
        <Banner kind="info" reveal={false} message={s.markFrom(`${slotDayLabel(markOpensAt(o.slot_start).toISOString(), now)} ${formatIstTime(markOpensAt(o.slot_start))}`)} testID="detail-mark-later" />
      ) : o.status === 'delivered' || o.status === 'not_delivered' ? (
        <UndoMark o={o} now={now} onMark={onMark} onDone={onDone} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center' } });
