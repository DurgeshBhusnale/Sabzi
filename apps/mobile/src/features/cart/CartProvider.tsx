import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ShopItem } from '@sabzi/shared';
import { onSignOut } from '../../lib/signOutCleanup';
import {
  addToCart,
  cartCount,
  cartQtyOf,
  cartTotal,
  parseSavedCart,
  replaceCart,
  setLineQty,
  syncCartWithMenu,
  type Cart,
  type CartItemInput,
  type CartVendor,
} from './cart';

export const CART_STORAGE_KEY = 'sabzi.cart.v1';

export type CartApi = {
  cart: Cart | null;
  /** false until the saved cart has been read from the device */
  ready: boolean;
  count: number;
  total: number;
  qtyOf: (itemId: string) => number;
  /** 'conflict' means the cart holds another vendor: show the replace-cart dialog, then call replaceWith. */
  add: (vendor: CartVendor, item: CartItemInput) => 'added' | 'exists' | 'conflict';
  replaceWith: (vendor: CartVendor, item: CartItemInput) => void;
  setQty: (itemId: string, qty: number) => void;
  remove: (itemId: string) => void;
  clear: () => void;
  /** Update prices from the vendor's current menu; returns names of items no longer offered (removed). */
  syncWithMenu: (vendorId: string, items: Pick<ShopItem, 'item_id' | 'price' | 'unit' | 'name'>[]) => string[];
};

const CartContext = createContext<CartApi | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<Cart | null>(null);
  const [ready, setReady] = useState(false);
  // Latest cart for synchronous answers (add() must say 'conflict' at once); kept in step by commit().
  const cartRef = useRef<Cart | null>(null);
  const commit = useCallback((next: Cart | null) => {
    cartRef.current = next;
    setCart(next);
  }, []);

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(CART_STORAGE_KEY)
      .then((raw) => {
        // Keep anything added before the saved cart finished loading.
        if (alive && !cartRef.current) commit(parseSavedCart(raw));
      })
      .catch(() => undefined)
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, [commit]);

  useEffect(() => onSignOut(() => commit(null)), [commit]);

  useEffect(() => {
    if (!ready) return;
    const save = cart ? AsyncStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart)) : AsyncStorage.removeItem(CART_STORAGE_KEY);
    save.catch(() => undefined);
  }, [cart, ready]);

  const add = useCallback(
    (vendor: CartVendor, item: CartItemInput) => {
      const r = addToCart(cartRef.current, vendor, item);
      if (r.result === 'added') commit(r.cart);
      return r.result;
    },
    [commit],
  );
  const replaceWith = useCallback((vendor: CartVendor, item: CartItemInput) => commit(replaceCart(vendor, item)), [commit]);
  const setQty = useCallback((itemId: string, qty: number) => commit(setLineQty(cartRef.current, itemId, qty)), [commit]);
  const remove = useCallback((itemId: string) => commit(setLineQty(cartRef.current, itemId, 0)), [commit]);
  const clear = useCallback(() => commit(null), [commit]);
  const syncWithMenu = useCallback(
    (vendorId: string, items: Pick<ShopItem, 'item_id' | 'price' | 'unit' | 'name'>[]) => {
      const r = syncCartWithMenu(cartRef.current, vendorId, items);
      if (r.cart !== cartRef.current) commit(r.cart);
      return r.dropped;
    },
    [commit],
  );

  const value = useMemo<CartApi>(
    () => ({
      cart,
      ready,
      count: cartCount(cart),
      total: cartTotal(cart),
      qtyOf: (id) => cartQtyOf(cart, id),
      add,
      replaceWith,
      setQty,
      remove,
      clear,
      syncWithMenu,
    }),
    [cart, ready, add, replaceWith, setQty, remove, clear, syncWithMenu],
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartApi {
  const v = useContext(CartContext);
  if (!v) throw new Error('useCart must be used inside CartProvider');
  return v;
}
