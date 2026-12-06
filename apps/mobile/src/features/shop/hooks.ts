import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useBuyer } from '../buyer/BuyerContext';
import { usePrimarySociety } from '../buyer/hooks';
import { addressKeys, myAddresses } from '../address/api';
import { getSupabase } from '../../lib/supabase';
import { uniqueSuffix } from '../../lib/ids';
import { categoriesList, orderSlots, shopHome, shopKeys, shopSearch, shopVendor } from './api';

/**
 * The society the buyer shops in: an explicit route param (screens opened from Home pass it), else the active one
 * from the buyer tabs (BuyerContext), else the primary society (stack screens sit outside the tabs' provider).
 */
export function useShopSociety(param?: string | null): string | null {
  const { societyId } = useBuyer();
  const { primary } = usePrimarySociety();
  return param || societyId || primary?.id || null;
}

export const useShopHome = (societyId: string | null) =>
  useQuery({ queryKey: shopKeys.home(societyId ?? ''), queryFn: () => shopHome(societyId!), enabled: !!societyId, refetchInterval: 120_000 });

export const useShopVendor = (vendorId: string | null | undefined, societyId: string | null) =>
  useQuery({ queryKey: shopKeys.vendor(vendorId ?? '', societyId), queryFn: () => shopVendor(vendorId!, societyId), enabled: !!vendorId });

export const useShopSearch = (societyId: string | null, q: string, categoryId: string | null, enabled = true) =>
  useQuery({
    queryKey: shopKeys.search(societyId ?? '', q, categoryId),
    queryFn: () => shopSearch(societyId!, q || null, categoryId),
    enabled: !!societyId && enabled,
    staleTime: 60_000,
  });

export const useCategories = () => useQuery({ queryKey: shopKeys.categories, queryFn: () => categoriesList(), staleTime: 3_600_000 });

export const useOrderSlots = (vendorId: string | null | undefined, societyId: string | null | undefined) =>
  useQuery({
    queryKey: shopKeys.slots(vendorId ?? '', societyId ?? ''),
    queryFn: () => orderSlots(vendorId!, societyId!),
    enabled: !!vendorId && !!societyId,
    refetchInterval: 60_000,
  });

export const useAddresses = () => useQuery({ queryKey: addressKeys.all, queryFn: () => myAddresses() });

/** The saved address for a society (label, tower, flat), if any. */
export function useAddressFor(societyId: string | null) {
  const q = useAddresses();
  return { ...q, address: q.data?.find((a) => a.society_id === societyId) ?? null };
}

/** Arrivals change the Home live strip: refetch the shop read models when a stop event comes in (Realtime). */
export function useShopLiveRefresh(enabled = true) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    const sb = getSupabase();
    const ch = sb
      // own topic per instance (see useLiveStopEvents)
      .channel(`shop-stop-events-${uniqueSuffix()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stop_events' }, () => {
        qc.invalidateQueries({ queryKey: shopKeys.all });
      })
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [enabled, qc]);
}
