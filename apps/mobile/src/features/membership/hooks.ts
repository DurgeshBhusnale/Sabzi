import { useQuery } from '@tanstack/react-query';
import { membershipKeys, membershipStatus, myPayments } from './api';

/** Refetches when the app comes back to the front (a payment may have landed by webhook). */
export const useMembershipStatus = (opts: { enabled?: boolean } = {}) =>
  useQuery({ queryKey: membershipKeys.status, queryFn: () => membershipStatus(), enabled: opts.enabled ?? true, refetchOnWindowFocus: true, staleTime: 0 });

export const useMyPayments = () => useQuery({ queryKey: membershipKeys.payments, queryFn: () => myPayments(), refetchOnWindowFocus: true });
