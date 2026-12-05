import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as api from './api';
import { useOffline } from '../../lib/offline/OfflineProvider';
import { track } from '../../lib/analytics';

export const vendorKeys = {
  me: ['vendor', 'me'] as const,
  usual: ['vendor', 'usual'] as const,
  items: ['vendor', 'items'] as const,
  today: ['vendor', 'menu', 'today'] as const,
  // The day is part of the key: the cache is persisted, so yesterday's answer must not show the next morning.
  lastMenu: (today: string) => ['vendor', 'menu', 'last', today] as const,
  stops: ['vendor', 'stops', 'today'] as const,
  week: ['vendor', 'stops', 'week'] as const,
  stats: ['vendor', 'stats'] as const,
  followers: ['vendor', 'followers'] as const,
  reviews: ['vendor', 'reviews'] as const,
  myItems: ['vendor', 'my-items'] as const,
};

export const useMyVendor = () => useQuery({ queryKey: vendorKeys.me, queryFn: () => api.getMyVendor() });
export const useMyItems = () => useQuery({ queryKey: vendorKeys.myItems, queryFn: () => api.getMyItems() });
export const useUsualItems = () => useQuery({ queryKey: vendorKeys.usual, queryFn: () => api.getUsualItems() });
export const useAllItems = () => useQuery({ queryKey: vendorKeys.items, queryFn: () => api.listItems() });
export const useTodayMenu = () => useQuery({ queryKey: vendorKeys.today, queryFn: () => api.getMenu(api.todayIst()) });
export const useLastMenu = () => useQuery({ queryKey: vendorKeys.lastMenu(api.todayIst()), queryFn: () => api.getLastMenu() });
export const useStopsToday = () => useQuery({ queryKey: vendorKeys.stops, queryFn: () => api.getStopsToday(), refetchInterval: 60_000 });
export const useStopsWeek = () => useQuery({ queryKey: vendorKeys.week, queryFn: () => api.getStopsWeek() });
export const useStats = () => useQuery({ queryKey: vendorKeys.stats, queryFn: () => api.getStats() });
export const useFollowerCounts = () => useQuery({ queryKey: vendorKeys.followers, queryFn: () => api.getFollowerCounts() });
export const useMyReviews = () => useQuery({ queryKey: vendorKeys.reviews, queryFn: () => api.getMyReviews() });

export function useInvalidateVendor() {
  const qc = useQueryClient();
  return (...keys: (readonly string[])[]) => Promise.all(keys.map((k) => qc.invalidateQueries({ queryKey: k })));
}

export function useSoldOut() {
  const qc = useQueryClient();
  const offline = useOffline();
  return useMutation({
    mutationFn: ({ itemId, soldOut }: { itemId: string; soldOut: boolean }) => {
      track('item_sold_out_toggled', { item_id: itemId, sold_out: soldOut });
      return offline.runOrQueue('set_sold_out', { item_id: itemId, sold_out: soldOut }, 'sold out', (cid) => api.setSoldOut(itemId, soldOut, cid));
    },
    onMutate: async ({ itemId, soldOut }) => {
      await qc.cancelQueries({ queryKey: vendorKeys.today });
      const prev = qc.getQueryData<api.DayMenu | null>(vendorKeys.today);
      if (prev) qc.setQueryData(vendorKeys.today, { ...prev, lines: prev.lines.map((l) => (l.itemId === itemId ? { ...l, soldOut } : l)) });
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(vendorKeys.today, ctx.prev),
    onSettled: (r) => {
      if (!r || !r.queued) qc.invalidateQueries({ queryKey: vendorKeys.today });
    },
  });
}
