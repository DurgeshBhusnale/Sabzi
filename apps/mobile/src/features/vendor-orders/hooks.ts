import { useQuery, useQueryClient } from '@tanstack/react-query';
import { orderKeys, vendorOrders } from '../orders/api';

/** The vendor's orders from yesterday to 3 days ahead; refreshed every 30 s and on focus. */
export const useVendorOrders = (opts: { refetchInterval?: number } = {}) =>
  useQuery({ queryKey: orderKeys.vendor, queryFn: () => vendorOrders(), refetchInterval: opts.refetchInterval ?? 30_000, refetchOnWindowFocus: true });

export function useInvalidateVendorOrders() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: orderKeys.vendor });
}
