import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { OrderLine } from '@sabzi/shared';
import { Dialog } from '../../ui';
import { useCart } from '../cart/CartProvider';
import type { CartItemInput, CartVendor } from '../cart/cart';
import { shopKeys, shopVendor } from '../shop/api';
import { useBuyer } from '../buyer/BuyerContext';
import { AppErrorException } from '../../lib/errors';
import { en } from '../../i18n/en';
import { applyReorder, planReorder, replaceWithReorder } from './reorder';
import { track } from '../../lib/analytics';

type ReorderOrder = { id: string; vendor_id: string; vendor_name: string; society_id: string; lines: OrderLine[] };
type Pending = { orderId: string; vendor: CartVendor; items: CartItemInput[]; skipped: string[] };
type Notice = { orderId: string; message: string; kind: 'info' | 'error'; viewCart: boolean };

/** A message shown inside one order's card (or the order screen's footer), right under the button that caused it. */
export type CardNotice = { message: string; kind: 'info' | 'error' | 'success'; actionLabel?: string; onAction?: () => void };

/**
 * Reorder (spec §4.10): fetch the vendor's current store, add every line he still offers to the cart at today's
 * price, ask before replacing another vendor's cart, then open the cart. When some lines were left out the buyer
 * sees a note with "View cart" instead, so the message is not lost behind the cart screen.
 * Owner fix 2026-12-06: the note sits in that order's card under the Reorder button, not at the top of the screen.
 */
export function useReorder(): {
  reorder: (o: ReorderOrder) => Promise<void>;
  busyId: string | null;
  dialog: ReactNode;
  noticeFor: (orderId: string) => CardNotice | null;
} {
  const cart = useCart();
  const qc = useQueryClient();
  const { setSocietyId } = useBuyer();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const r = en.account.reorder;

  const finish = (p: Pending) => {
    track('reorder_completed', { vendor_id: p.vendor.vendorId, items: p.items.length, skipped: p.skipped.length });
    setSocietyId(p.vendor.societyId);
    if (p.skipped.length) setNotice({ orderId: p.orderId, message: r.skipped(p.skipped), kind: 'info', viewCart: true });
    else router.push('/buyer/cart');
  };

  const reorder = async (o: ReorderOrder) => {
    setBusyId(o.id);
    setNotice(null);
    track('reorder_started', { order_id: o.id, vendor_id: o.vendor_id });
    try {
      const shop = await qc.fetchQuery({ queryKey: shopKeys.vendor(o.vendor_id, o.society_id), queryFn: () => shopVendor(o.vendor_id, o.society_id), staleTime: 0 });
      const plan = planReorder(o, shop);
      if (!plan.ok) {
        track('reorder_failed', { vendor_id: o.vendor_id, reason_code: plan.reason });
        setNotice({ orderId: o.id, message: plan.reason === 'unavailable' ? r.unavailable(o.vendor_name) : r.noneAvailable(o.vendor_name), kind: 'error', viewCart: false });
        return;
      }
      const p: Pending = { orderId: o.id, vendor: plan.vendor, items: plan.items, skipped: plan.skipped };
      if (applyReorder(cart, p.vendor, p.items) === 'conflict') {
        setPending(p);
        return;
      }
      finish(p);
    } catch (e) {
      track('reorder_failed', { vendor_id: o.vendor_id, reason_code: e instanceof AppErrorException ? e.appError.code : 'unknown' });
      setNotice({ orderId: o.id, message: e instanceof AppErrorException ? e.message : en.errors.unknown, kind: 'error', viewCart: false });
    } finally {
      setBusyId(null);
    }
  };

  const dialog = (
    <Dialog
      visible={!!pending}
      title={r.conflictTitle}
      body={pending ? r.conflictBody(cart.cart?.vendorName ?? '', pending.vendor.vendorName) : ''}
      confirmLabel={r.replace}
      cancelLabel={r.keep}
      onConfirm={() => {
        const p = pending;
        setPending(null);
        if (!p) return;
        replaceWithReorder(cart, p.vendor, p.items);
        finish(p);
      }}
      onCancel={() => setPending(null)}
    />
  );

  const noticeFor = (orderId: string): CardNotice | null =>
    notice && notice.orderId === orderId
      ? {
          message: notice.message,
          kind: notice.kind,
          ...(notice.viewCart
            ? {
                actionLabel: r.viewCart,
                onAction: () => {
                  setNotice(null);
                  router.push('/buyer/cart');
                },
              }
            : {}),
        }
      : null;

  return { reorder, busyId, dialog, noticeFor };
}
