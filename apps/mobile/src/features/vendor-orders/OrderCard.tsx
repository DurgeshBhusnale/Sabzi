import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { answerOrderSchema, formatIstTime, formatPrice, formatQty, formatRupees, shortSociety, UNIT_LABELS, type AnswerOrderInput, type OrderLine, type VendorOrder } from '@sabzi/shared';
import { MoreHorizontal } from 'lucide-react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { Banner, BottomSheet, Button, Card, Chip, Icon, PriceStepper, RequestStatusBlock, Text, TextInput, isValidPrice } from '../../ui';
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

/** One choice in the ⋯ sheet: a 56 dp row. */
function ActionRow({ label, sub, danger, onPress, testID }: { label: string; sub?: string; danger?: boolean; onPress: () => void; testID: string }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => ({
        minHeight: t.layout.vendorPrimaryHeight,
        justifyContent: 'center',
        paddingHorizontal: t.spacing.md,
        borderRadius: t.radius.card,
        borderWidth: t.layout.cardBorderWidth,
        borderColor: danger ? t.colors.error : t.colors.border,
        backgroundColor: pressed ? t.colors.surface2 : t.colors.surface,
      })}
    >
      <Text variant="label" color={danger ? 'error' : 'textPrimary'}>{label}</Text>
      {sub ? <Text variant="caption" weight="400" color="textSecondary">{sub}</Text> : null}
    </Pressable>
  );
}

/**
 * Answer an order (spec §6.4): **Accept** (one tap; a buyer note opens the reply sheet first) and **⋯** for Accept with a
 * note / Change price / Can't take this order. A `price_changed` order waits for the buyer and can only be rejected.
 * Shared by the compact card and the order detail screen.
 */
export function NewOrderActions({ o, onAnswer, onDone }: { o: VendorOrder; onAnswer: AnswerFn; onDone: (msg: string) => void }) {
  const t = useTheme();
  const [sheet, setSheet] = useState<'menu' | 'accept' | 'reject' | 'reprice' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => setSheet(null);
  const done = (msg: string) => {
    setSheet(null);
    onDone(msg);
  };
  const buyer = firstName(o.buyer_name);
  const acceptNow = async () => {
    if (replyRequired(o)) {
      setSheet('accept');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onAnswer(answerOrderSchema.parse({ order_id: o.id, action: 'accept', note: null }));
      onDone(s.accepted(buyer));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  if (o.status === 'price_changed') {
    return (
      <View style={{ gap: t.spacing.xs }}>
        <RequestStatusBlock tone="waiting" headline={s.waitingBuyer(buyer)} testID={`waiting-buyer-${o.id}`} />
        {o.vendor_note ? <Text variant="bodySmall" color="textSecondary">{s.yourNote(o.vendor_note)}</Text> : null}
        <Button label={s.cantTake} variant="tertiary" fullWidth={false} onPress={() => setSheet('reject')} testID={`reject-${o.id}`} />
        {sheet === 'reject' ? <RejectSheet o={o} visible onClose={close} onAnswer={onAnswer} onDone={done} /> : null}
      </View>
    );
  }
  return (
    <View style={{ gap: t.spacing.xs }}>
      <View style={[styles.row, { gap: t.spacing.xs }]}>
        <View style={styles.flex}>
          <Button size="xl" label={s.accept} loading={busy} disabled={busy} onPress={acceptNow} testID={`accept-${o.id}`} />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={s.moreActionsA11y(buyer)}
          onPress={() => setSheet('menu')}
          disabled={busy}
          testID={`more-${o.id}`}
          style={({ pressed }) => ({
            width: t.layout.vendorPrimaryHeight,
            height: t.layout.vendorPrimaryHeight,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: t.radius.button,
            borderWidth: 2,
            borderColor: t.colors.primary,
            backgroundColor: pressed ? t.colors.primaryTint : t.colors.surface,
          })}
        >
          <Icon icon={MoreHorizontal} color="primary" />
        </Pressable>
      </View>
      {error ? <Banner kind="error" message={error} testID={`accept-error-${o.id}`} /> : null}
      <BottomSheet visible={sheet === 'menu'} onClose={close} title={s.actionsTitle(buyer)} testID={`actions-sheet-${o.id}`}>
        <ActionRow label={s.acceptWithNote} onPress={() => setSheet('accept')} testID={`action-accept-note-${o.id}`} />
        <ActionRow label={s.changePrice} sub={s.repriceLower} onPress={() => setSheet('reprice')} testID={`reprice-${o.id}`} />
        <ActionRow label={s.cantTake} danger onPress={() => setSheet('reject')} testID={`reject-${o.id}`} />
      </BottomSheet>
      {sheet === 'accept' ? <AcceptSheet o={o} visible onClose={close} onAnswer={onAnswer} onDone={done} /> : null}
      {sheet === 'reject' ? <RejectSheet o={o} visible onClose={close} onAnswer={onAnswer} onDone={done} /> : null}
      {sheet === 'reprice' ? <RepriceSheet o={o} visible onClose={close} onAnswer={onAnswer} onDone={done} /> : null}
    </View>
  );
}

/** First lines of an order: "1 kg × Tomato · 2 kg × Onion +2 more". */
export function linesSummary(lines: OrderLine[], max = 3): string {
  const head = lines.slice(0, max).map(lineText).join(' · ');
  return lines.length > max ? `${head} ${s.moreLines(lines.length - max)}` : head;
}

/**
 * New segment, compact card (spec §6.4): buyer first name and hand-over, items and total, the first lines, a Note chip
 * and the reply-by time. Tap the card for the order detail.
 */
export function NewOrderCard({ o, onAnswer, onDone, onOpen }: { o: VendorOrder; onAnswer: AnswerFn; onDone: (msg: string) => void; onOpen?: (id: string) => void }) {
  const t = useTheme();
  const waiting = o.status === 'price_changed';
  const buyer = firstName(o.buyer_name);
  const body = (
    <View style={{ gap: t.spacing.xxs }}>
      <View style={[styles.row, { gap: t.spacing.sm }]}>
        <View style={styles.flex}>
          <Text variant="label" weight="700" testID={`order-buyer-${o.id}`}>{buyer}</Text>
          <Text variant="caption" weight="400" color="textSecondary">{handoverText(o)}</Text>
        </View>
        <Text variant="label" weight="700">{s.itemsAndTotal(o.lines.length, formatRupees(Number(o.total)))}</Text>
      </View>
      <Text variant="bodySmall" color="textSecondary" numberOfLines={2} testID={`order-lines-${o.id}`}>{linesSummary(o.lines)}</Text>
      <View style={[styles.row, { gap: t.spacing.xs, flexWrap: 'wrap' }]}>
        {o.buyer_note?.trim() ? <Chip label={s.noteChip} testID={`note-chip-${o.id}`} /> : null}
        {!waiting ? <Text variant="caption" color="dealAmberText">{s.replyByShort(formatIstTime(o.cutoff_at))}</Text> : null}
      </View>
    </View>
  );
  return (
    <Card style={[{ gap: t.spacing.sm }, waiting ? null : { borderColor: t.colors.dealAmber, borderWidth: 2 }]} testID={`new-order-${o.id}`}>
      {onOpen ? (
        <Pressable accessibilityRole="button" accessibilityLabel={s.openOrderA11y(buyer)} onPress={() => onOpen(o.id)} testID={`open-order-${o.id}`}>
          {body}
        </Pressable>
      ) : (
        body
      )}
      <NewOrderActions o={o} onAnswer={onAnswer} onDone={onDone} />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  lineRow: { flexDirection: 'row', justifyContent: 'space-between' },
  priceBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
});
