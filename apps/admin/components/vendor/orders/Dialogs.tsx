'use client';
import { useState, type ReactNode } from 'react';
import type { VendorOrder } from '@sabzi/shared/orders';
import { linePrice, replyRequired, repriceEffect, repriceTotal } from '@sabzi/shared/vendorOrders';
import { Button, Field, Input } from '../../ui';
import { MISS_REASONS, REJECT_CHIPS } from '../../../lib/vendor/orders';

function Modal({ title, body, children, footer, onClose }: { title: string; body?: string; children?: ReactNode; footer: ReactNode; onClose: () => void }) {
  return (
    <div role="dialog" aria-modal aria-label={title} className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-xl" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="flex w-full max-w-[30rem] flex-col gap-md rounded-[20px] bg-bg p-xl">
        <h2 className="font-heading text-xl italic">{title}</h2>
        {body ? <p className="text-sm text-text-secondary">{body}</p> : null}
        {children}
        <div className="flex justify-end gap-xs">{footer}</div>
      </div>
    </div>
  );
}

const REPLY_NEEDED = 'The buyer asked something. Write a reply first.';

/** The buyer's note, shown above the vendor's note so they can reply to it. */
function BuyerNote({ note }: { note: string | null | undefined }) {
  if (!note?.trim()) return null;
  return (
    <div className="rounded-input bg-primary-tint px-md py-sm" data-testid="buyer-note">
      <div className="text-xs font-semibold text-text-secondary">The buyer wrote</div>
      <div className="text-sm">{`“${note.trim()}”`}</div>
    </div>
  );
}

/**
 * Accept or reject one or many orders. Reject always needs a note; for one order with a buyer note, accept needs a
 * reply too (bulk accept leaves orders with a buyer note out, see OrdersWorkspace).
 */
export function AnswerDialog({ action, count, order, onCancel, onConfirm }: {
  action: 'accept' | 'reject'; count: number; order?: VendorOrder; onCancel: () => void; onConfirm: (note: string) => Promise<void>;
}) {
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const needsReply = !!order && replyRequired(order);
  const go = async () => {
    if (action === 'reject' && !note.trim()) return setError('Tell the buyer why.');
    if (needsReply && !note.trim()) return setError(REPLY_NEEDED);
    if (note.trim().length > 140) return setError('Keep the note under 140 characters.');
    setBusy(true);
    await onConfirm(note.trim());
    setBusy(false);
  };
  const what = count === 1 ? 'this order' : `${count} orders`;
  return (
    <Modal
      title={action === 'accept' ? `Accept ${what}?` : `Reject ${what}?`}
      body={action === 'accept' ? 'Buyers are told straight away that you will bring it.' : 'Buyers are told straight away, with your note.'}
      onClose={onCancel}
      footer={<><Button variant="tertiary" onClick={onCancel}>Cancel</Button><Button variant={action === 'reject' ? 'destructive' : 'primary'} loading={busy} onClick={go}>{action === 'accept' ? 'Accept orders' : 'Reject orders'}</Button></>}
    >
      <BuyerNote note={order?.buyer_note} />
      {action === 'reject' ? <div className="flex flex-wrap gap-xs">{REJECT_CHIPS.map((c) => <Button key={c} variant="secondary" onClick={() => { setNote(c); setError(null); }}>{c}</Button>)}</div> : null}
      <Field label={action === 'accept' ? (needsReply ? 'Reply to the buyer' : 'Note for the buyer (optional)') : `Why? (shown to the buyer, ${note.trim().length}/140)`} error={error}>
        <Input aria-label="Note" maxLength={140} value={note} onChange={(e) => { setNote(e.target.value); setError(null); }} placeholder={action === 'accept' ? 'e.g. Coriander bunches are small today' : 'e.g. Not coming that day'} />
      </Field>
    </Modal>
  );
}

/** Change price per line, with a note (required when the buyer wrote one). A rise asks the buyer again; a lower price confirms the order. */
export function RepriceDialog({ order, onCancel, onConfirm }: { order: VendorOrder; onCancel: () => void; onConfirm: (prices: { item_id: string; price: number }[], note: string) => Promise<void> }) {
  const [prices, setPrices] = useState<Record<string, string>>(Object.fromEntries(order.lines.map((l) => [l.item_id, String(linePrice(l))])));
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const needsReply = replyRequired(order);
  const nums = Object.fromEntries(Object.entries(prices).map(([k, v]) => [k, Number(v)]));
  const effect = repriceEffect(order.lines, nums);
  const go = async () => {
    if (Object.values(prices).some((v) => !/^\d{1,3}$/.test(v) || Number(v) < 1)) return setError('Enter a price between ₹1 and ₹999.');
    if (needsReply && !note.trim()) return setNoteError(REPLY_NEEDED);
    await onConfirm(order.lines.map((l) => ({ item_id: l.item_id, price: nums[l.item_id]! })), note.trim());
  };
  return (
    <Modal
      title={`Change price · #${order.number}`}
      onClose={onCancel}
      footer={<><Button variant="tertiary" onClick={onCancel}>Cancel</Button><Button disabled={effect === 'none'} onClick={go}>Send new price</Button></>}
    >
      <BuyerNote note={order.buyer_note} />
      {order.lines.map((l) => (
        <Field key={l.item_id} label={`${l.name} (listed ₹${Number(l.unit_price)})`}>
          <Input aria-label={`New price for ${l.name}`} inputMode="numeric" value={prices[l.item_id]} onChange={(e) => { setPrices({ ...prices, [l.item_id]: e.target.value.replace(/\D/g, '') }); setError(null); }} />
        </Field>
      ))}
      <p className="text-sm text-text-secondary" role="status">
        {effect === 'raise' ? `New total ₹${repriceTotal(order.lines, nums)}. A higher price asks the buyer to accept it again.` : effect === 'lower' ? `New total ₹${repriceTotal(order.lines, nums)}. A lower price confirms the order straight away.` : 'Change a price to send it.'}
      </p>
      <Field label={needsReply ? 'Reply to the buyer' : `Note for the buyer (optional, ${note.trim().length}/140)`} error={noteError}>
        <Input aria-label="Note" maxLength={140} value={note} onChange={(e) => { setNote(e.target.value); setNoteError(null); }} placeholder="e.g. Tomatoes cost more at the market today" />
      </Field>
      {error ? <p className="text-sm text-error">{error}</p> : null}
    </Modal>
  );
}

/** Not delivered: one tap for the reason. */
export function MissDialog({ count, onCancel, onPick }: { count: number; onCancel: () => void; onPick: (reason: (typeof MISS_REASONS)[number]['value']) => void }) {
  return (
    <Modal title={count === 1 ? 'Why wasn’t it delivered?' : `Why weren’t these ${count} delivered?`} body="The buyer is told." onClose={onCancel} footer={<Button variant="tertiary" onClick={onCancel}>Cancel</Button>}>
      <div className="flex flex-col gap-xs">{MISS_REASONS.map((r) => <Button key={r.value} variant="secondary" onClick={() => onPick(r.value)}>{r.label}</Button>)}</div>
    </Modal>
  );
}

/** Weighed items: record the final amount at delivery (optional). */
export function FinalAmountDialog({ order, onCancel, onConfirm }: { order: VendorOrder; onCancel: () => void; onConfirm: (amount: number) => void }) {
  const [v, setV] = useState(String(Number(order.final_amount ?? order.total)));
  const ok = /^\d{1,5}$/.test(v);
  return (
    <Modal title={`Weighed amount · #${order.number}`} body={`Order total ₹${Number(order.total)}. Enter what the buyer pays after weighing.`} onClose={onCancel}
      footer={<><Button variant="tertiary" onClick={onCancel}>Cancel</Button><Button disabled={!ok} onClick={() => onConfirm(Number(v))}>Mark delivered</Button></>}>
      <Field label="Final amount (₹)"><Input aria-label="Final amount" inputMode="numeric" value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, ''))} /></Field>
    </Modal>
  );
}
