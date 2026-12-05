import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { answerOrderSchema, formatPrice, formatQty, shortSociety, UNIT_LABELS, type AnswerOrderInput, type OrderLine, type VendorOrder } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Banner, BottomSheet, Button, Card, Chip, PriceStepper, RequestStatusBlock, Text, TextInput, isValidPrice } from '../../ui';
import { AppErrorException } from '../../lib/errors';
import { en } from '../../i18n/en';
import { firstName, handoverText, linePrice, lineText, replyRequired, repriceEffect, repricePayload, repriceTotal } from './logic';

const s = en.vendorOrders;

export type AnswerFn = (a: AnswerOrderInput) => Promise<{ status: string } | void>;

const errorText = (e: unknown) => (e instanceof AppErrorException || e instanceof Error ? e.message : en.errors.unknown);

/** Buyer, hand-over, lines, note and total: shared by the New and Confirmed cards. */
export function OrderBody({ o }: { o: VendorOrder }) {
  const t = useTheme();
  return (
    <View style={{ gap: t.spacing.xs }}>
      <View style={{ gap: 2 }}>
        <Text variant="label" weight="700" testID={`order-buyer-${o.id}`}>{o.buyer_name}</Text>
        <Text variant="bodySmall" color="textSecondary">{`${shortSociety(o.society_name)} · ${handoverText(o)}`}</Text>
      </View>
      <View style={{ gap: 2 }} testID={`order-lines-${o.id}`}>
        {o.lines.map((l) => (
          <View key={l.item_id} style={[styles.lineRow, { gap: t.spacing.xs }]}>
            <Text variant="bodySmall" style={styles.flex}>{lineText(l)}</Text>
            <Text variant="bodySmall" color="textSecondary">{s.lineTotal(Number(l.line_total))}</Text>
          </View>
        ))}
      </View>
      {o.buyer_note ? <Text variant="bodySmall" color="textSecondary" testID={`order-note-${o.id}`}>{s.buyerNote(o.buyer_note)}</Text> : null}
      <View style={[styles.lineRow, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.colors.divider, paddingTop: t.spacing.xs }]}>
        <Text variant="label" weight="700">{s.total(Number(o.total))}</Text>
      </View>
    </View>
  );
}

/** The buyer's note at the top of every answer sheet, so the vendor can reply to it. */
function BuyerNote({ o }: { o: VendorOrder }) {
  const t = useTheme();
  if (!o.buyer_note?.trim()) return null;
  return (
    <View style={{ gap: t.spacing.xxs, padding: t.spacing.sm, borderRadius: t.radius.card, backgroundColor: t.colors.primaryTint }} testID={`buyer-note-${o.id}`}>
      <Text variant="caption" weight="600" color="textSecondary">{s.buyerNoteTitle}</Text>
      <Text variant="body">{s.buyerNote(o.buyer_note.trim())}</Text>
    </View>
  );
}

/** A buyer note needs a reply: null when the note is fine, else the error to show. */
const replyError = (o: VendorOrder, note: string) => (replyRequired(o) && !note.trim() ? s.replyNeeded : null);

/** Accept with a note: optional, or required when the buyer wrote one. */
function AcceptSheet({ o, visible, onClose, onAnswer, onDone }: { o: VendorOrder; visible: boolean; onClose: () => void; onAnswer: AnswerFn; onDone: (msg: string) => void }) {
  const t = useTheme();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noteError, setNoteError] = useState<string | null>(null);
  const needsReply = replyRequired(o);
  const send = async () => {
    const missing = replyError(o, note);
    if (missing) {
      setNoteError(missing);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onAnswer(answerOrderSchema.parse({ order_id: o.id, action: 'accept', note: note.trim() || null }));
      onDone(s.accepted(firstName(o.buyer_name)));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <BottomSheet visible={visible} onClose={onClose} title={s.acceptTitle(firstName(o.buyer_name))} testID={`accept-sheet-${o.id}`}
      footer={<Button size="xl" label={s.acceptConfirm(Number(o.total))} loading={busy} disabled={busy} onPress={send} testID={`accept-send-${o.id}`} />}>
      <View style={{ gap: t.spacing.sm }}>
        <BuyerNote o={o} />
        <TextInput label={needsReply ? s.replyLabel : s.acceptNoteLabel} placeholder={needsReply ? s.replyPh : s.acceptNotePh} value={note}
          onChangeText={(v) => { setNote(v); if (v.trim()) setNoteError(null); }} maxChars={140} error={noteError} testID={`accept-note-${o.id}`} />
        {error ? <Banner kind="error" message={error} /> : null}
      </View>
    </BottomSheet>
  );
}

/** Reject: a note is required; quick chips fill it in one tap. */
function RejectSheet({ o, visible, onClose, onAnswer, onDone }: { o: VendorOrder; visible: boolean; onClose: () => void; onAnswer: AnswerFn; onDone: (msg: string) => void }) {
  const t = useTheme();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    const parsed = answerOrderSchema.safeParse({ order_id: o.id, action: 'reject', note: note.trim() || null });
    if (!parsed.success) {
      setError(s.rejectNeedNote);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onAnswer(parsed.data);
      onDone(s.rejected);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <BottomSheet visible={visible} onClose={onClose} title={s.rejectTitle} testID={`reject-sheet-${o.id}`}
      footer={<Button size="xl" variant="destructive" label={s.rejectConfirm} loading={busy} disabled={busy} onPress={send} testID={`reject-send-${o.id}`} />}>
      <View style={{ gap: t.spacing.sm }}>
        <BuyerNote o={o} />
        <Text variant="bodySmall" color="textSecondary">{s.rejectSub}</Text>
        <View style={[styles.row, { gap: t.spacing.xs, flexWrap: 'wrap' }]}>
          {s.rejectChips.map((c) => (
            <Chip key={c} label={c} selected={note === c} onPress={() => { setNote(c); setError(null); }} testID={`reject-chip-${c}`} />
          ))}
        </View>
        <TextInput label={s.rejectNoteLabel} placeholder={s.rejectNotePh} value={note} onChangeText={(v) => { setNote(v); setError(null); }} maxChars={140} error={error} testID={`reject-note-${o.id}`} />
      </View>
    </BottomSheet>
  );
}

/** One line in the price sheet: listed price, and the price box that opens the price wheel. */
function PriceLine({ l, price, onOpen }: { l: OrderLine; price: number; onOpen: () => void }) {
  const t = useTheme();
  const c = t.colors;
  const changed = price !== Number(l.unit_price);
  return (
    <View style={[styles.row, { gap: t.spacing.sm }]} testID={`reprice-line-${l.name}`}>
      <View style={styles.flex}>
        <Text variant="label" weight="700">{s.repriceLine(l.name, formatQty(Number(l.qty), l.unit))}</Text>
        <Text variant="caption" color="textSecondary">{s.repriceWas(formatPrice(Number(l.unit_price), l.unit))}</Text>
      </View>
      <Pressable
        testID={`reprice-open-${l.name}`}
        accessibilityRole="button"
        accessibilityLabel={s.priceA11y(l.name, formatPrice(price, l.unit))}
        onPress={onOpen}
        style={({ pressed }) => [
          styles.priceBox,
          { minHeight: t.heights.vendorXL, minWidth: t.heights.vendorXL * 2, borderRadius: t.radius.button, borderWidth: 2, gap: t.spacing.xxs, paddingHorizontal: t.spacing.sm,
            borderColor: changed ? c.dealAmber : c.primary, backgroundColor: pressed ? c.primaryTint : c.surface },
        ]}
      >
        <Text variant="price" weight="600" testID={`reprice-value-${l.name}`}>{`₹${price}`}</Text>
        <Text variant="caption" color="textSecondary">{`/ ${UNIT_LABELS[l.unit]}`}</Text>
      </Pressable>
    </View>
  );
}

/**
 * Change price: every line with the existing price wheel (one wheel at a time, inside the same sheet).
 * A higher price asks the buyer again; lower prices confirm the order straight away.
 */
function RepriceSheet({ o, visible, onClose, onAnswer, onDone }: { o: VendorOrder; visible: boolean; onClose: () => void; onAnswer: AnswerFn; onDone: (msg: string) => void }) {
  const t = useTheme();
  const [prices, setPrices] = useState<Record<string, number>>(() => Object.fromEntries(o.lines.map((l) => [l.item_id, linePrice(l)])));
  const [editing, setEditing] = useState<OrderLine | null>(null);
  const [draft, setDraft] = useState(0);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const needsReply = replyRequired(o);
  const effect = repriceEffect(o.lines, prices);
  const total = repriceTotal(o.lines, prices);
  const buyer = firstName(o.buyer_name);
  const send = async () => {
    if (effect === 'none') {
      setError(s.repriceNoChange);
      return;
    }
    const missing = replyError(o, note);
    if (missing) {
      setNoteError(missing);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onAnswer(answerOrderSchema.parse({ order_id: o.id, action: 'reprice', note: note.trim() || null, prices: repricePayload(o.lines, prices) }));
      onDone(effect === 'raise' ? s.repricedRaise(buyer) : s.repricedLower);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  if (editing) {
    return (
      <BottomSheet visible={visible} onClose={() => setEditing(null)} title={editing.name} testID={`reprice-sheet-${o.id}`}
        footer={
          <View style={{ gap: t.spacing.xs }}>
            <Button size="xl" label={s.repriceDone(formatPrice(draft, editing.unit))} disabled={!isValidPrice(draft)} testID="reprice-use"
              onPress={() => { setPrices({ ...prices, [editing.item_id]: draft }); setEditing(null); setError(null); }} />
            <Button label={en.common.cancel} variant="tertiary" onPress={() => setEditing(null)} />
          </View>
        }>
        <PriceStepper price={draft} unit={editing.unit} wasPrice={Number(editing.unit_price)} onChange={setDraft} testID="reprice-stepper" />
      </BottomSheet>
    );
  }
  return (
    <BottomSheet visible={visible} onClose={onClose} title={s.repriceTitle} testID={`reprice-sheet-${o.id}`}
      footer={
        <Button size="xl" label={effect === 'raise' ? s.repriceSendRaise(total) : s.repriceSendLower(total)} loading={busy} disabled={busy || effect === 'none'} onPress={send} testID={`reprice-send-${o.id}`} />
      }>
      <View style={{ gap: t.spacing.md }}>
        <BuyerNote o={o} />
        <Text variant="bodySmall" color="textSecondary">{s.repriceSub}</Text>
        {o.lines.map((l) => (
          <PriceLine key={l.item_id} l={l} price={prices[l.item_id]!} onOpen={() => { setDraft(prices[l.item_id]!); setEditing(l); }} />
        ))}
        {effect === 'raise' ? (
          <Banner kind="pending" message={s.repriceRaise(buyer)} testID="reprice-raise" />
        ) : (
          <Text variant="bodySmall" color="textSecondary" testID="reprice-lower">{s.repriceLower}</Text>
        )}
        <TextInput label={needsReply ? s.replyLabel : s.repriceNoteLabel} placeholder={needsReply ? s.replyPh : s.repriceNotePh} value={note}
          onChangeText={(v) => { setNote(v); if (v.trim()) setNoteError(null); }} maxChars={140} error={noteError} testID={`reprice-note-${o.id}`} />
        {error ? <Banner kind="error" message={error} /> : null}
      </View>
    </BottomSheet>
  );
}

/** New segment card: Accept, Reject (note required), Change price. A buyer note makes the vendor's note required for all three. */
export function NewOrderCard({ o, onAnswer, onDone }: { o: VendorOrder; onAnswer: AnswerFn; onDone: (msg: string) => void }) {
  const t = useTheme();
  const [sheet, setSheet] = useState<'accept' | 'reject' | 'reprice' | null>(null);
  const close = () => setSheet(null);
  const done = (msg: string) => {
    setSheet(null);
    onDone(msg);
  };
  const waiting = o.status === 'price_changed';
  return (
    <Card style={[{ gap: t.spacing.sm }, waiting ? null : { borderColor: t.colors.dealAmber, borderWidth: 2 }]} testID={`new-order-${o.id}`}>
      <OrderBody o={o} />
      {waiting ? (
        <>
          <RequestStatusBlock tone="waiting" headline={s.waitingBuyer(firstName(o.buyer_name))} testID={`waiting-buyer-${o.id}`} />
          {o.vendor_note ? <Text variant="bodySmall" color="textSecondary">{s.yourNote(o.vendor_note)}</Text> : null}
          <Button label={s.reject} variant="tertiary" fullWidth={false} onPress={() => setSheet('reject')} testID={`reject-${o.id}`} />
        </>
      ) : (
        <View style={{ gap: t.spacing.xs }}>
          <Button size="xl" label={s.accept} onPress={() => setSheet('accept')} testID={`accept-${o.id}`} />
          <View style={[styles.row, { gap: t.spacing.xs }]}>
            <View style={styles.flex}>
              <Button size="xl" variant="secondary" label={s.changePrice} onPress={() => setSheet('reprice')} testID={`reprice-${o.id}`} />
            </View>
            <View style={styles.flex}>
              <Button size="xl" variant="destructive" label={s.reject} onPress={() => setSheet('reject')} testID={`reject-${o.id}`} />
            </View>
          </View>
        </View>
      )}
      {sheet === 'accept' ? <AcceptSheet o={o} visible onClose={close} onAnswer={onAnswer} onDone={done} /> : null}
      {sheet === 'reject' ? <RejectSheet o={o} visible onClose={close} onAnswer={onAnswer} onDone={done} /> : null}
      {sheet === 'reprice' ? <RepriceSheet o={o} visible onClose={close} onAnswer={onAnswer} onDone={done} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  lineRow: { flexDirection: 'row', justifyContent: 'space-between' },
  priceBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
});
