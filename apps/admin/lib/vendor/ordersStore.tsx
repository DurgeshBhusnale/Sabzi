'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { VendorOrder } from '@sabzi/shared/orders';
import { vendorOrders } from './api';

/**
 * The vendor's orders (yesterday to 3 days ahead), shared by the sidebar badge, Today and Orders.
 * Refreshed every 15 s while the tab is visible and when it comes back into view (no Realtime: raw order rows
 * carry buyer ids that `vendor_orders` hides). `onNew` hears about orders not seen before (sound, notification).
 */
type State = { orders: VendorOrder[] | null; error: boolean; loading: boolean; updatedAt: number | null; refresh: () => Promise<void> };
const Ctx = createContext<State>({ orders: null, error: false, loading: true, updatedAt: null, refresh: async () => undefined });

export const REFRESH_MS = 15_000;

/** Ids of orders waiting for the vendor that were not in the previous list. */
export function newOrderIds(prev: Set<string> | null, next: VendorOrder[]): string[] {
  if (!prev) return [];
  return next.filter((o) => o.status === 'placed' && !prev.has(o.id)).map((o) => o.id);
}

export function VendorOrdersProvider({ children, onNew, load = vendorOrders }: { children: ReactNode; onNew?: (ids: string[], orders: VendorOrder[]) => void; load?: () => Promise<VendorOrder[]> }) {
  const [s, setS] = useState<Omit<State, 'refresh'>>({ orders: null, error: false, loading: true, updatedAt: null });
  const seen = useRef<Set<string> | null>(null);
  const onNewRef = useRef(onNew);
  useEffect(() => {
    onNewRef.current = onNew;
  });
  const refresh = useCallback(async () => {
    try {
      const orders = await load();
      const fresh = newOrderIds(seen.current, orders);
      seen.current = new Set(orders.map((o) => o.id));
      setS({ orders, error: false, loading: false, updatedAt: Date.now() });
      if (fresh.length) onNewRef.current?.(fresh, orders);
    } catch {
      setS((p) => ({ ...p, error: true, loading: false }));
    }
  }, [load]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first load, then a visible-tab timer
    refresh();
    const id = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') void refresh();
    }, REFRESH_MS);
    const onVis = () => document.visibilityState === 'visible' && void refresh();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [refresh]);
  return <Ctx.Provider value={{ ...s, refresh }}>{children}</Ctx.Provider>;
}

export const useVendorOrders = () => useContext(Ctx);
