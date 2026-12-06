import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { formatIstTime, hasWeighedItems, type MissReason, type VendorOrder } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Banner, Button, Card, RequestStatusBlock, Snackbar, Text, TextInput } from '../../ui';
import { AppErrorException } from '../../lib/errors';
import { en } from '../../i18n/en';
import { OrderBody } from './OrderCard';

const s = en.vendorOrders;

export type DeliveryOutcome = 'delivered' | 'not_delivered' | 'reset';
export type MarkOrderFn = (ids: string[], outcome: DeliveryOutcome, opts?: { reason?: MissReason; finalAmount?: number }) => Promise<void>;

const REASONS: MissReason[] = ['buyer_not_there', 'vendor_unavailable', 'other'];

/** Rupees, whole number, 0–99999 (same limit as the database). */
export function parseFinalAmount(v: string): number | null {
  const t = v.trim();
  if (!/^\d{1,5}$/.test(t)) return null;
  return Number(t);
}

/** Optional final amount after weighing (orders with kg / 500 g / 250 g items), after Delivered. */
export function FinalAmount({ o, busy, onMark }: { o: VendorOrder; busy: boolean; onMark: MarkOrderFn }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(o.final_amount != null ? String(Number(o.final_amount)) : '');
  const [error, setError] = useState<string | null>(null);
  if (!open) {
    return (
      <View style={[styles.row, { gap: t.spacing.sm }]}>
        {o.final_amount != null ? <Text variant="bodySmall" weight="600" testID={`final-shown-${o.id}`}>{s.finalShown(Number(o.final_amount))}</Text> : null}
        <Button label={o.final_amount != null ? en.common.edit : s.finalAdd} variant="tertiary" fullWidth={false} disabled={busy} onPress={() => setOpen(true)} testID={`final-open-${o.id}`} />
      </View>
    );
  }
  return (
    <View style={{ gap: t.spacing.xs }} testID={`final-${o.id}`}>
      <TextInput kind="price" label={s.finalLabel} helper={s.finalHelp} value={value} onChangeText={(v) => { setValue(v); setError(null); }} error={error} keyboardType="number-pad" testID={`final-input-${o.id}`} />
      <Button
        label={s.finalSave}
        variant="secondary"
        disabled={busy}
        testID={`final-save-${o.id}`}
        onPress={async () => {
          const amount = value.trim() ? parseFinalAmount(value) : undefined;
          if (amount === null) {
            setError(s.finalInvalid);
            return;
          }
          await onMark([o.id], 'delivered', amount === undefined ? {} : { finalAmount: amount });
          setOpen(false);
        }}
      />
    </View>
  );
}

/** One accepted order: Delivered / Not delivered (reason in one tap), or the recorded result with Change. */
function DeliveryRow({ o, enabled, busy, onMark, onOpen }: { o: VendorOrder; enabled: boolean; busy: boolean; onMark: MarkOrderFn; onOpen?: (id: string) => void }) {
  const t = useTheme();
  const [asking, setAsking] = useState(false);
  const pending = o.status === 'confirmed';
  return (
    <Card style={[{ gap: t.spacing.sm }, pending && enabled ? { borderColor: t.colors.dealAmber, borderWidth: 2 } : null]} testID={`deliver-row-${o.id}`}>
      {onOpen ? (
        <Pressable accessibilityRole="button" accessibilityLabel={s.openOrderA11y(o.buyer_name)} onPress={() => onOpen(o.id)} testID={`open-order-${o.id}`}>
          <OrderBody o={o} />
        </Pressable>
      ) : (
        <OrderBody o={o} />
      )}
      {o.vendor_note ? <Text variant="bodySmall" color="textSecondary">{s.yourNote(o.vendor_note)}</Text> : null}
      {o.status === 'delivered' ? (
        <RequestStatusBlock tone="success" headline={s.deliveredAt(o.delivered_at ? formatIstTime(o.delivered_at) : '')} testID={`delivered-${o.id}`} />
      ) : o.status === 'not_delivered' ? (
        <RequestStatusBlock tone="error" headline={s.notDeliveredBecause(s.reasons[o.missed_reason ?? 'other'])} testID={`not-delivered-${o.id}`} />
      ) : null}
      {enabled && o.status === 'delivered' && hasWeighedItems(o.lines) ? <FinalAmount o={o} busy={busy} onMark={onMark} /> : null}

      {!enabled ? null : !pending ? (
        <Button label={s.change} variant="tertiary" fullWidth={false} disabled={busy} onPress={() => onMark([o.id], 'reset')} testID={`change-${o.id}`} />
      ) : asking ? (
        <View style={{ gap: t.spacing.xs }} testID={`reasons-${o.id}`}>
          <Text variant="bodySmall" weight="600">{s.whyNot}</Text>
          {REASONS.map((r) => (
            <Button key={r} size="xl" variant="secondary" label={s.reasons[r]} disabled={busy}
              onPress={async () => { await onMark([o.id], 'not_delivered', { reason: r }); setAsking(false); }} testID={`reason-${r}-${o.id}`} />
          ))}
          <Button label={en.common.cancel} variant="tertiary" fullWidth={false} onPress={() => setAsking(false)} />
        </View>
      ) : (
        <View style={[styles.row, { gap: t.spacing.xs }]}>
          <View style={styles.flex}>
            <Button size="xl" label={s.delivered} loading={busy} disabled={busy} onPress={() => onMark([o.id], 'delivered')} testID={`deliver-${o.id}`} />
          </View>
          <View style={styles.flex}>
            <Button size="xl" label={s.notDelivered} variant="destructive" disabled={busy} onPress={() => setAsking(true)} testID={`not-deliver-${o.id}`} />
          </View>
        </View>
      )}
    </Card>
  );
}

/**
 * Delivery checklist for one visit (Confirmed segment and the "Hand over these orders?" sheet), adapted from the
 * request-flow DeliveryOrders to `markOrderDelivery`. Each mark can be undone for 5 s (reset), and changed until the
 * end of the next day.
 */
export function DeliveryList({
  orders,
  enabled,
  opensAt,
  onMark,
  sections,
  onOpen,
  testID = 'delivery-list',
}: {
  orders: VendorOrder[];
  enabled: boolean;
  opensAt?: string;
  onMark: MarkOrderFn;
  /** Hand over (spec §6.4): rows under headings (pickup first, then tower by tower). Same orders as `orders`. */
  sections?: { key: string; title: string; orders: VendorOrder[] }[];
  /** Tap the order to open its detail screen. */
  onOpen?: (id: string) => void;
  testID?: string;
}) {
  const t = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ ids: string[]; message: string } | null>(null);
  const pending = orders.filter((o) => o.status === 'confirmed');
  const mark: MarkOrderFn = async (ids, outcome, opts) => {
    setBusy(true);
    setError(null);
    try {
      await onMark(ids, outcome, opts);
      if (outcome === 'delivered' && opts?.finalAmount === undefined) setUndo({ ids, message: s.markedDelivered(ids.length) });
      else if (outcome === 'not_delivered') setUndo({ ids, message: s.markedNot });
      else if (outcome === 'reset') setUndo(null);
    } catch (e) {
      setError(e instanceof AppErrorException ? e.message : en.errors.unknown);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: t.spacing.sm }} testID={testID}>
      {!enabled && opensAt ? <Banner kind="info" message={s.markFrom(opensAt)} /> : null}
      {enabled && pending.length > 1 ? (
        <Button size="xl" label={s.markAll(pending.length)} loading={busy} disabled={busy} onPress={() => mark(pending.map((o) => o.id), 'delivered')} testID="mark-all-delivered" />
      ) : null}
      {sections
        ? sections.map((sec) => (
            <View key={sec.key} style={{ gap: t.spacing.sm }} testID={`handover-group-${sec.key}`}>
              <Text variant="sectionLabel" color="textSecondary" accessibilityRole="header">{sec.title}</Text>
              {sec.orders.map((o) => <DeliveryRow key={o.id} o={o} enabled={enabled} busy={busy} onMark={mark} onOpen={onOpen} />)}
            </View>
          ))
        : orders.map((o) => <DeliveryRow key={o.id} o={o} enabled={enabled} busy={busy} onMark={mark} onOpen={onOpen} />)}
      {error ? <Banner kind="error" message={error} /> : null}
      {undo ? (
        <Snackbar
          key={undo.ids.join(',') + undo.message}
          kind="success"
          message={undo.message}
          actionLabel={s.undo}
          undoSeconds={5}
          onAction={() => { const ids = undo.ids; setUndo(null); void mark(ids, 'reset'); }}
          onTimeout={() => setUndo(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
});
