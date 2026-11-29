import { useQueries, useQuery } from '@tanstack/react-query';
import { myOrders, orderDetail, orderKeys } from '../orders/api';
import { addressKeys, myAddresses } from '../address/api';
import { reviewEligibility } from '../engagement/api';

/** Buyer account queries (spec §4.9–4.11). */
export const useMyOrders = (enabled = true) => useQuery({ queryKey: orderKeys.mine, queryFn: () => myOrders(), enabled, refetchInterval: 60_000 });

export const useOrderDetail = (id: string | undefined) =>
  useQuery({ queryKey: orderKeys.detail(id ?? ''), queryFn: () => orderDetail(id!), enabled: !!id, refetchInterval: 60_000 });

export const useAddresses = () => useQuery({ queryKey: addressKeys.all, queryFn: () => myAddresses() });

/** Vendors the buyer may rate right now (B-10 eligibility: eligible, or an existing review that can be edited). */
export function useRateableVendors(vendorIds: string[]): Set<string> {
  const unique = [...new Set(vendorIds)];
  const results = useQueries({
    queries: unique.map((id) => ({ queryKey: ['review-elig', id], queryFn: () => reviewEligibility(id), staleTime: 10 * 60_000 })),
  });
  const ok = new Set<string>();
  results.forEach((r, i) => {
    if (r.data && (r.data.state === 'eligible' || r.data.state === 'can_edit')) ok.add(unique[i]!);
  });
  return ok;
}
