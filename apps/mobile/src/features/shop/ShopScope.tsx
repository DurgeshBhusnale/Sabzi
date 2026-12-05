import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { stepQty, type ShopItem } from '@sabzi/shared';
import { Dialog } from '../../ui';
import { useCart } from '../cart/CartProvider';
import type { CartItemInput, CartVendor } from '../cart/cart';
import { ItemSheet } from './ItemSheet';
import { openCart } from './CartBar';
import { en } from '../../i18n/en';
import { track } from '../../lib/analytics';

/** Item fields every cart/catalogue event carries (ids, price and the item's catalogue name). */
export const itemProps = (vendorId: string, i: ShopItem) => ({
  vendor_id: vendorId,
  item_id: i.item_id,
  item_name: i.name,
  category_id: i.category_id,
  price: Number(i.price),
  unit: i.unit,
  item_kind: i.kind ?? 'daily',
  on_deal: i.deal_price != null,
  sold_out: i.sold_out,
});

/** The vendor fields a product card needs (Home rails, store page, search and category results). */
export type ShopVendorRef = { vendor_id: string; display_name: string; avg_rating: number; rating_count: number; delivery_available: boolean };

export const toCartVendor = (v: ShopVendorRef, societyId: string): CartVendor => ({
  vendorId: v.vendor_id,
  vendorName: v.display_name,
  societyId,
  deliveryAvailable: v.delivery_available,
});

const toCartItem = (i: ShopItem): CartItemInput => ({ item_id: i.item_id, name: i.name, unit: i.unit, price: Number(i.price), image_path: i.image_path });

type ScopeApi = {
  societyId: string | null;
  /** Quantity of this vendor's item in the cart (0 when the cart is another vendor's or another society's). */
  qtyOf: (vendorId: string, itemId: string) => number;
  add: (vendor: ShopVendorRef, item: ShopItem) => void;
  step: (vendorId: string, item: ShopItem, dir: 1 | -1) => void;
  openItem: (item: ShopItem, vendor: ShopVendorRef, opts?: { disabled?: boolean }) => void;
};

const Ctx = createContext<ScopeApi | null>(null);

/**
 * Every shop screen wraps its content in this: ADD goes through the one-vendor cart, and adding another vendor's
 * item opens the replace-cart dialog (spec §4.7). It also hosts the item sheet (spec §4.6).
 */
export function ShopScope({ societyId, children, onViewCart }: { societyId: string | null; children: ReactNode; onViewCart?: () => void }) {
  const cart = useCart();
  const [pending, setPending] = useState<{ vendor: CartVendor; item: CartItemInput } | null>(null);
  const [sheet, setSheet] = useState<{ item: ShopItem; vendor: ShopVendorRef; disabled: boolean } | null>(null);

  const mine = useCallback(
    (vendorId: string) => !!cart.cart && cart.cart.vendorId === vendorId && cart.cart.societyId === societyId,
    [cart.cart, societyId],
  );
  const qtyOf = useCallback((vendorId: string, itemId: string) => (mine(vendorId) ? cart.qtyOf(itemId) : 0), [mine, cart]);
  const add = useCallback(
    (vendor: ShopVendorRef, item: ShopItem) => {
      if (!societyId) return;
      const v = toCartVendor(vendor, societyId);
      const i = toCartItem(item);
      const r = cart.add(v, i);
      if (r === 'added') track('cart_item_added', { ...itemProps(vendor.vendor_id, item), cart_lines: (cart.cart?.vendorId === vendor.vendor_id ? cart.cart.lines.length : 0) + 1 });
      if (r === 'conflict') {
        track('cart_conflict_shown', { vendor_id: vendor.vendor_id, cart_vendor_id: cart.cart?.vendorId ?? null });
        setPending({ vendor: v, item: i });
      }
    },
    [cart, societyId],
  );
  const step = useCallback(
    (vendorId: string, item: ShopItem, dir: 1 | -1) => {
      if (!mine(vendorId)) return;
      const next = stepQty(item.unit, cart.qtyOf(item.item_id), dir);
      cart.setQty(item.item_id, next);
      if (next <= 0) track('cart_item_removed', { ...itemProps(vendorId, item), via: 'stepper' });
      else track('cart_qty_changed', { ...itemProps(vendorId, item), direction: dir === 1 ? 'up' : 'down', qty: next });
    },
    [cart, mine],
  );
  const openItem = useCallback((item: ShopItem, vendor: ShopVendorRef, opts?: { disabled?: boolean }) => {
    track('item_viewed', { ...itemProps(vendor.vendor_id, item), disabled: !!opts?.disabled });
    setSheet({ item, vendor, disabled: !!opts?.disabled });
  }, []);

  const value = useMemo<ScopeApi>(() => ({ societyId, qtyOf, add, step, openItem }), [societyId, qtyOf, add, step, openItem]);

  return (
    <Ctx.Provider value={value}>
      {children}
      <ReplaceCartDialog
        visible={!!pending}
        current={cart.cart?.vendorName ?? ''}
        next={pending?.vendor.vendorName ?? ''}
        onKeep={() => {
          track('cart_conflict_resolved', { choice: 'keep_current' });
          setPending(null);
        }}
        onStartNew={() => {
          track('cart_conflict_resolved', { choice: 'start_new', vendor_id: pending?.vendor.vendorId ?? null });
          if (pending) cart.replaceWith(pending.vendor, pending.item);
          setPending(null);
        }}
      />
      {sheet ? (
        <ItemSheet
          item={sheet.item}
          vendor={sheet.vendor}
          disabled={sheet.disabled}
          onClose={() => setSheet(null)}
          onViewCart={() => {
            setSheet(null);
            (onViewCart ?? openCart)();
          }}
        />
      ) : null}
    </Ctx.Provider>
  );
}

export function useShopScope(): ScopeApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('useShopScope must be used inside ShopScope');
  return v;
}

/** "Your cart has items from Ramesh Sabzi. Start a new cart with Sunita's Sprouts?" */
export function ReplaceCartDialog({ visible, current, next, onKeep, onStartNew }: { visible: boolean; current: string; next: string; onKeep: () => void; onStartNew: () => void }) {
  return (
    <Dialog
      visible={visible}
      title={en.shop.replaceTitle}
      body={en.shop.replaceBody(current, next)}
      cancelLabel={en.shop.keepCart}
      confirmLabel={en.shop.startNew}
      onCancel={onKeep}
      onConfirm={onStartNew}
    />
  );
}
