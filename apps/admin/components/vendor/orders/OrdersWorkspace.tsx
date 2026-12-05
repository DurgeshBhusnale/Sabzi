'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { slotDayLabel, slotWindowLabel } from '@sabzi/shared/visits';
import { toIstDate } from '@sabzi/shared/format';
import type { VendorOrder } from '@sabzi/shared/orders';
import { canUndoMark, groupByVisit, newOrders, pastDays, replyRequired, toAnswerCount, toDeliverOrders, unmarkedCount } from '@sabzi/shared/vendorOrders';
import { Badge, Button, Confirm, Empty, Skeleton, Tabs } from '../../ui';
import { Notice } from '../ui';
import { VisitTable, type RowActions } from './VisitTable';
import { AnswerDialog, FinalAmountDialog, MissDialog, RepriceDialog } from './Dialogs';
import { PrintSheets } from './PrintSheets';
import { bulkMessage, handover, keyAction, lineLabel, runBulk } from '../../../lib/vendor/orders';
import { friendly } from '../../../lib/vendor/strings';

export type OrdersTab = 'new' | 'confirmed' | 'past';
export type OrdersDeps = {
  answer: (id: string, action: 'accept' | 'reject' | 'reprice', note?: string, prices?: { item_id: string; price: number }[]) => Promise<unknown>;
  mark: (ids: string[], outcome: 'delivered' | 'not_delivered' | 'reset', opts: { reason?: string; finalAmount?: number }) => Promise<unknown>;
  setPaused: (paused: boolean) => Promise<void>;
  refresh: () => Promise<void>;
};

const skippedNotice = (n: number) =>
  `${n === 1 ? '1 order has' : `${n} orders have`} a note from the buyer. Accept ${n === 1 ? 'it' : 'them'} one by one with a reply.`;

type Dialog =
  | { kind: 'answer'; action: 'accept' | 'reject'; ids: string[]; skipped?: string[] }
  | { kind: 'reprice'; order: VendorOrder }
  | { kind: 'miss'; ids: string[] }
  | { kind: 'final'; order: VendorOrder }
  | { kind: 'pause' }
  | null;

/** Orders built for speed: one table per visit, multi-select, bulk actions, keyboard, undo, print, pause switch. */
export function OrdersWorkspace({ orders, past, pastLoading, paused, now = new Date(), tab, onTab, deps, notifyButton }: {
  orders: VendorOrder[]; past: VendorOrder[] | null; pastLoading: boolean; paused: boolean; now?: Date; tab: OrdersTab; onTab: (t: OrdersTab) => void; deps: OrdersDeps; notifyButton?: React.ReactNode;
}) {
  const [visitKey, setVisitKey] = useState<string>('all');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [focus, setFocus] = useState(-1);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [message, setMessage] = useState<{ text: string; tone: 'green' | 'amber' | 'red' } | null>(null);
  const [undo, setUndo] = useState<{ ids: string[]; text: string } | null>(null);
  const [help, setHelp] = useState(false);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const list = useMemo(() => (tab === 'new' ? newOrders(orders, now) : tab === 'confirmed' ? toDeliverOrders(orders, now) : []), [orders, now, tab]);
  const visits = useMemo(() => groupByVisit(list), [list]);
  const shown = visitKey === 'all' ? visits : visits.filter((v) => v.key === visitKey);
  const rows = shown.flatMap((v) => v.orders);
  const focusedId = rows[focus]?.id ?? null;
  const sel = rows.filter((o) => selected.has(o.id)).map((o) => o.id);

  useEffect(() => () => {
    if (undoTimer.current) clearTimeout(undoTimer.current);
  }, []);

  /** `keep`: orders still waiting (left out of a bulk accept), kept selected and named in the message. */
  const done = async (text: string, failed: number, keep: string[] = []) => {
    setSelected(new Set(keep));
    setMessage({ text: keep.length ? `${text} ${skippedNotice(keep.length)}` : text, tone: failed || keep.length ? 'amber' : 'green' });
    await deps.refresh();
  };
  const answerMany = async (action: 'accept' | 'reject', ids: string[], note: string, skipped: string[] = []) => {
    const r = await runBulk(ids, (id) => deps.answer(id, action, note || undefined, undefined));
    setDialog(null);
    await done(bulkMessage(action === 'accept' ? 'accepted' : 'rejected', r), r.failed.length, skipped);
  };
  const mark = async (ids: string[], outcome: 'delivered' | 'not_delivered', opts: { reason?: string; finalAmount?: number } = {}) => {
    setDialog(null);
    try {
      await deps.mark(ids, outcome, opts);
      const text = `${ids.length === 1 ? 'Marked' : `${ids.length} marked`} as ${outcome === 'delivered' ? 'delivered' : 'not delivered'}`;
      setSelected(new Set());
      setUndo({ ids, text });
      if (undoTimer.current) clearTimeout(undoTimer.current);
      undoTimer.current = setTimeout(() => setUndo(null), 5000);
      await deps.refresh();
    } catch (e) {
      setMessage({ text: friendly(e), tone: 'red' });
    }
  };
  const undoMark = async () => {
    if (!undo) return;
    const ids = undo.ids;
    setUndo(null);
    if (undoTimer.current) clearTimeout(undoTimer.current);
    try {
      await deps.mark(ids, 'reset', {});
      await deps.refresh();
    } catch (e) {
      setMessage({ text: friendly(e), tone: 'red' });
    }
  };

  const targets = () => (sel.length ? sel : focusedId ? [focusedId] : []);
  // Orders with a buyer note need their own reply, so bulk accept leaves them out.
  const openAccept = (ids: string[]) => {
    if (ids.length === 1) return setDialog({ kind: 'answer', action: 'accept', ids });
    const byId = new Map(orders.map((o) => [o.id, o]));
    const plain = ids.filter((id) => !replyRequired(byId.get(id) ?? { buyer_note: null }));
    const skipped = ids.filter((id) => !plain.includes(id));
    if (skipped.length) setMessage({ text: skippedNotice(skipped.length), tone: 'amber' });
    if (plain.length) setDialog({ kind: 'answer', action: 'accept', ids: plain, skipped });
  };
  const undoPast = async (o: VendorOrder) => {
    try {
      await deps.mark([o.id], 'reset', {});
      setMessage({ text: `#${o.number} moved back to Confirmed. Mark it again when you hand it over.`, tone: 'green' });
      await deps.refresh();
    } catch (e) {
      setMessage({ text: friendly(e), tone: 'red' });
    }
  };
  const actions: RowActions = {
    accept: (o) => openAccept([o.id]),
    reject: (o) => setDialog({ kind: 'answer', action: 'reject', ids: [o.id] }),
    reprice: (o) => setDialog({ kind: 'reprice', order: o }),
    delivered: (o) => void mark([o.id], 'delivered'),
    notDelivered: (o) => setDialog({ kind: 'miss', ids: [o.id] }),
    finalAmount: (o) => setDialog({ kind: 'final', order: o }),
    reset: (o) => void deps.mark([o.id], 'reset', {}).then(deps.refresh).catch((e) => setMessage({ text: friendly(e), tone: 'red' })),
  };

  // Keyboard: J/K move, X select, A accept, R reject, D delivered, ? help. Ignored while typing or in a dialog.
  const kb = useRef({ rows, focus, tab, dialog, targets });
  useEffect(() => {
    kb.current = { rows, focus, tab, dialog, targets };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      const s = kb.current;
      if (s.dialog || e.metaKey || e.ctrlKey || e.altKey) return;
      const a = keyAction(e.key);
      if (!a) return;
      if (a === 'next') setFocus(Math.min(s.focus + 1, s.rows.length - 1));
      else if (a === 'prev') setFocus(Math.max(s.focus - 1, 0));
      else if (a === 'select') {
        const id = s.rows[s.focus]?.id;
        if (id) setSelected((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
      } else if (a === 'help') setHelp((h) => !h);
      else {
        const ids = s.targets();
        if (!ids.length) return;
        if (s.tab === 'new' && a === 'accept') openAccept(ids);
        if (s.tab === 'new' && a === 'reject') setDialog({ kind: 'answer', action: a, ids });
        if (s.tab === 'confirmed' && a === 'delivered') void mark(ids, 'delivered');
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reads the latest state through kb
  }, []);

  const toggle = (id: string) => setSelected((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = (ids: string[], on: boolean) => setSelected((cur) => { const n = new Set(cur); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); return n; });

  const today = toIstDate(now);
  const days = tab === 'past' && past ? pastDays(past, today, now) : [];
  return (
    <div className="flex flex-col gap-md">
      <div className="flex flex-wrap items-center justify-between gap-sm print:hidden">
        <Tabs value={tab} onChange={(t) => { setSelected(new Set()); setFocus(-1); setVisitKey('all'); onTab(t); }}
          options={[{ value: 'new', label: 'New', count: toAnswerCount(orders, now) || undefined }, { value: 'confirmed', label: 'Confirmed', count: unmarkedCount(orders, now) || undefined }, { value: 'past', label: 'Past' }]} />
        <div className="flex flex-wrap items-center gap-xs">
          {notifyButton}
          <button type="button" role="switch" aria-checked={!paused} aria-label="Taking orders" onClick={() => (paused ? void deps.setPaused(false) : setDialog({ kind: 'pause' }))}
            className="flex min-h-10 items-center gap-xs rounded-input border border-border bg-surface px-sm text-sm font-semibold">
            <span className={`relative h-5 w-9 rounded-pill ${paused ? 'bg-switch-track-off' : 'bg-accent'}`}><span className={`absolute top-[3px] h-[14px] w-[14px] rounded-full bg-surface ${paused ? 'left-[3px]' : 'right-[3px]'}`} /></span>
            {paused ? 'Not taking orders today' : 'Taking orders'}
          </button>
          {tab === 'confirmed' ? <Button variant="secondary" onClick={() => window.print()}>Print packing list</Button> : null}
          <Button variant="tertiary" onClick={() => setHelp((h) => !h)}>Shortcuts</Button>
        </div>
      </div>
      {paused ? <Notice tone="amber">No new orders for today&apos;s visits. Buyers can still order for tomorrow. Turns back on at midnight.</Notice> : null}
      {help ? <Notice tone="info"><b>Shortcuts:</b> J / K move · X select · A accept · R reject · D delivered · ? show or hide this</Notice> : null}
      {message ? <Notice tone={message.tone} action={<Button variant="tertiary" onClick={() => setMessage(null)}>Close</Button>}>{message.text}</Notice> : null}

      {tab !== 'past' && visits.length > 1 ? (
        <div className="flex flex-wrap gap-xs print:hidden" role="group" aria-label="Visits">
          {[{ key: 'all', label: 'All visits' }, ...visits.map((v) => ({ key: v.key, label: `${slotDayLabel(v.slot_start, now)} ${slotWindowLabel(v.slot_start, v.slot_end)} · ${v.societies.join(', ')}` }))].map((c) => (
            <button key={c.key} type="button" aria-pressed={visitKey === c.key} onClick={() => setVisitKey(c.key)}
              className={`min-h-9 rounded-pill border px-sm text-sm ${visitKey === c.key ? 'border-accent bg-primary-tint font-semibold text-on-primary-tint' : 'border-border bg-surface text-text-secondary'}`}>{c.label}</button>
          ))}
        </div>
      ) : null}

      {sel.length ? (
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-sm rounded-input border border-accent bg-primary-tint px-md py-xs text-on-primary-tint print:hidden" role="toolbar" aria-label="Selected orders">
          <b>{`${sel.length} selected`}</b>
          <span className="flex-1" />
          {tab === 'new' ? (
            <>
              <Button onClick={() => openAccept(sel)}>{`Accept ${sel.length}`}</Button>
              <Button variant="secondary" onClick={() => setDialog({ kind: 'answer', action: 'reject', ids: sel })}>Reject</Button>
            </>
          ) : (
            <>
              <Button onClick={() => void mark(sel, 'delivered')}>{`Delivered ${sel.length}`}</Button>
              <Button variant="secondary" onClick={() => setDialog({ kind: 'miss', ids: sel })}>Not delivered</Button>
            </>
          )}
          <Button variant="tertiary" onClick={() => setSelected(new Set())}>Clear</Button>
        </div>
      ) : null}

      {tab === 'past' ? (
        pastLoading && !past ? <Skeleton rows={6} /> : days.length === 0 ? <Empty title="No past orders yet" body="Orders you finish show here for 30 days." /> : (
          <div className="flex flex-col gap-md">
            {days.map((d) => (
              <section key={d.date} className="rounded-[14px] border border-border bg-surface">
                <header className="flex justify-between border-b border-divider px-md py-sm"><b>{new Date(`${d.date}T00:00:00+05:30`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })}</b><span className="text-sm">{`${d.delivered} delivered · ₹${d.total}`}</span></header>
                <div className="divide-y divide-divider">
                  {d.orders.map((o) => (
                    <div key={o.id} className="grid grid-cols-[120px_minmax(0,1fr)_minmax(0,2fr)_90px_120px_170px] items-center gap-sm px-md py-xs text-sm">
                      <span className="font-semibold tabular-nums">{`#${o.number}`}</span><span>{o.buyer_name}</span>
                      <span className="text-text-secondary">{`${o.lines.map(lineLabel).join(', ')} · ${handover(o)}`}</span>
                      <span className="tabular-nums">{`₹${Number(o.final_amount ?? o.total)}`}</span>
                      <span><Badge tone={o.status === 'delivered' ? 'green' : o.status === 'not_delivered' || o.status === 'rejected' ? 'red' : 'neutral'}>{o.status.replace('_', ' ')}</Badge></span>
                      <span>{canUndoMark(o, now) ? (
                        <Button variant="secondary" onClick={() => void undoPast(o)} title="Marked by mistake? You can undo for 24 hours.">
                          {o.status === 'delivered' ? 'Not yet delivered' : 'Undo “Not delivered”'}
                        </Button>
                      ) : null}</span>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )
      ) : shown.length === 0 ? (
        <Empty title={tab === 'new' ? 'No new orders' : 'Nothing to deliver'} body={tab === 'new' ? 'Orders from buyers show here. Share your QR code so more buyers find you.' : 'Accepted orders show here with what to carry.'} />
      ) : (
        <div className="flex flex-col gap-md print:hidden">
          {shown.map((v) => <VisitTable key={v.key} visit={v} mode={tab} now={now} selected={selected} focusedId={focusedId} onToggle={toggle} onToggleAll={toggleAll} actions={actions} />)}
        </div>
      )}
      {tab === 'confirmed' ? <PrintSheets visits={shown} now={now} /> : null}

      {undo ? (
        <div role="status" className="fixed bottom-lg left-1/2 z-40 flex -translate-x-1/2 items-center gap-md rounded-input bg-snackbar-bg px-md py-sm text-snackbar-text shadow-lg">
          {undo.text}
          <button type="button" className="font-semibold text-snackbar-action" onClick={undoMark}>Undo</button>
        </div>
      ) : null}

      {dialog?.kind === 'answer' ? <AnswerDialog action={dialog.action} count={dialog.ids.length} order={dialog.ids.length === 1 ? orders.find((o) => o.id === dialog.ids[0]) : undefined} onCancel={() => setDialog(null)} onConfirm={(note) => answerMany(dialog.action, dialog.ids, note, dialog.skipped)} /> : null}
      {dialog?.kind === 'reprice' ? (
        <RepriceDialog order={dialog.order} onCancel={() => setDialog(null)} onConfirm={async (prices, note) => {
          try {
            await deps.answer(dialog.order.id, 'reprice', note || undefined, prices);
            setDialog(null);
            await done('New price sent.', 0);
          } catch (e) {
            setDialog(null);
            setMessage({ text: friendly(e), tone: 'red' });
          }
        }} />
      ) : null}
      {dialog?.kind === 'miss' ? <MissDialog count={dialog.ids.length} onCancel={() => setDialog(null)} onPick={(reason) => void mark(dialog.ids, 'not_delivered', { reason })} /> : null}
      {dialog?.kind === 'final' ? <FinalAmountDialog order={dialog.order} onCancel={() => setDialog(null)} onConfirm={(amount) => void mark([dialog.order.id], 'delivered', { finalAmount: amount })} /> : null}
      <Confirm open={dialog?.kind === 'pause'} title="Stop taking orders today?" body="Buyers can't order for today's visits until midnight. They can still order for your later visits." confirmLabel="Stop orders" destructive
        onCancel={() => setDialog(null)} onConfirm={async () => { setDialog(null); await deps.setPaused(true); }} />
    </div>
  );
}
