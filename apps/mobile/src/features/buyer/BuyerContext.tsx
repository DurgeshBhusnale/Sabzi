import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { onSignOut } from '../../lib/signOutCleanup';

/**
 * The society (address) the buyer is looking at; defaults to the primary one.
 *
 * Buyer shop revamp: the tabs and the `/buyer/*` stack screens (addresses, cart, order detail) are different
 * navigators, so the buyer's pick lives in one small module store that every `useBuyer()` reads, inside or
 * outside a BuyerProvider. The provider only supplies the fallback (the primary society).
 */
let picked: string | null = null;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const read = () => picked;

/** Set the active society for every screen; null goes back to the primary one. */
export function setActiveSociety(id: string | null): void {
  if (picked === id) return;
  picked = id;
  listeners.forEach((l) => l());
}

onSignOut(() => setActiveSociety(null));

type Ctx = { initial: string | null };
const C = createContext<Ctx>({ initial: null });

export function BuyerProvider({ initial, children }: { initial: string | null; children: ReactNode }) {
  const value = useMemo(() => ({ initial }), [initial]);
  return <C.Provider value={value}>{children}</C.Provider>;
}

export function useBuyer(): { societyId: string | null; setSocietyId: (id: string) => void } {
  const { initial } = useContext(C);
  const current = useSyncExternalStore(subscribe, read, read);
  return { societyId: current ?? initial, setSocietyId: setActiveSociety };
}
