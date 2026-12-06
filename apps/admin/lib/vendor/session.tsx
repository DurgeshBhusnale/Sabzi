'use client';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { getMyAccount, getMyVendor, signOut as apiSignOut, type MyAccount, type MyVendor } from './api';
import { sb } from '../supabase';
import { identifyWebUser } from '../analytics';

/** Vendor web portal: who may use it. One account has one role (buyer, vendor or admin). */
export type VendorGate = 'signed_out' | 'buyer' | 'admin' | 'needs_signup' | 'needs_details' | 'ok';

export function vendorGate(signedIn: boolean, account: MyAccount | null, vendor: MyVendor | null): VendorGate {
  if (!signedIn) return 'signed_out';
  if (account?.role === 'buyer') return 'buyer';
  if (account?.role === 'admin') return 'admin';
  if (!account || account.role !== 'vendor' || !account.name || account.has_phone === false) return 'needs_signup';
  if (!vendor) return 'needs_details';
  return 'ok';
}

type State = { loading: boolean; gate: VendorGate; account: MyAccount | null; vendor: MyVendor | null; reload: () => Promise<void>; signOut: () => Promise<void> };
const Ctx = createContext<State>({ loading: true, gate: 'signed_out', account: null, vendor: null, reload: async () => undefined, signOut: async () => undefined });

export function VendorProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<Omit<State, 'reload' | 'signOut'>>({ loading: true, gate: 'signed_out', account: null, vendor: null });
  const reload = useCallback(async () => {
    const { data } = await sb().auth.getSession();
    if (!data.session) return setS({ loading: false, gate: 'signed_out', account: null, vendor: null });
    try {
      const account = await getMyAccount();
      const vendor = account?.role === 'vendor' ? await getMyVendor() : null;
      const gate = vendorGate(true, account, vendor);
      setS({ loading: false, gate, account, vendor });
      // Same random account id as the app; role and verification status only, nothing personal.
      if (account) identifyWebUser(account.user_id, { role: account.role, vendor_status: vendor?.status ?? null, portal_gate: gate });
    } catch {
      setS({ loading: false, gate: 'signed_out', account: null, vendor: null });
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the session once, then follows sign-in changes
    reload();
    const { data } = sb().auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') reload();
    });
    return () => data.subscription.unsubscribe();
  }, [reload]);
  const signOut = async () => {
    await apiSignOut();
    setS({ loading: false, gate: 'signed_out', account: null, vendor: null });
  };
  return <Ctx.Provider value={{ ...s, reload, signOut }}>{children}</Ctx.Provider>;
}

export const useVendor = () => useContext(Ctx);
