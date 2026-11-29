import { useQuery, useQueryClient } from '@tanstack/react-query';
import { addDays, toIstDate } from '@sabzi/shared';
import { orderKeys, vendorOrders } from '../orders/api';

/** The vendor's orders from yesterday to 3 days ahead; refreshed every 30 s and on focus. */
export const useVendorOrders = (opts: { refetchInterval?: number } = {}) =>
  useQuery({ queryKey: orderKeys.vendor, queryFn: () => vendorOrders(), refetchInterval: opts.refetchInterval ?? 30_000, refetchOnWindowFocus: true });

export function useInvalidateVendorOrders() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: orderKeys.vendor });
}

/** Past orders: the last 30 days (vendor catalogue, 2026-11-29). Loaded only when the Past segment is open. */
export const useVendorPastOrders = (enabled: boolean) =>
  useQuery({
    queryKey: [...orderKeys.vendor, 'past'],
    queryFn: () => vendorOrders({ from: addDays(toIstDate(), -30), to: toIstDate() }),
    enabled,
    staleTime: 60_000,
  });
