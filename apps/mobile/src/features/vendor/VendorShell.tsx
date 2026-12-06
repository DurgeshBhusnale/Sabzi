import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

/** Lets any vendor screen open the "I've arrived" sheet (V-08), optionally for one stop (Home route, spec §6.3). */
type VendorShell = { arriveOpen: boolean; arriveStopId: string | null; openArrive: (stopId?: string) => void; closeArrive: () => void };

const Ctx = createContext<VendorShell>({ arriveOpen: false, arriveStopId: null, openArrive: () => undefined, closeArrive: () => undefined });

export function VendorShellProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ open: boolean; stopId: string | null }>({ open: false, stopId: null });
  const value = useMemo(
    () => ({
      arriveOpen: state.open,
      arriveStopId: state.stopId,
      openArrive: (stopId?: string) => setState({ open: true, stopId: stopId ?? null }),
      closeArrive: () => setState((s) => ({ ...s, open: false })),
    }),
    [state],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useVendorShell(): VendorShell {
  return useContext(Ctx);
}
