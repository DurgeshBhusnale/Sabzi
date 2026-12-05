import { AppState } from 'react-native';
import { QueryClient, focusManager } from '@tanstack/react-query';

type AppStateLike = { addEventListener: (event: 'change', listener: (state: string) => void) => { remove: () => void } };

/**
 * React Native has no window focus: tell React Query the app is "focused" when it comes back to the front,
 * so queries that opt in (`refetchOnWindowFocus: true`, e.g. membership status after paying in the browser) refetch.
 */
export function wireAppFocus(appState: AppStateLike = AppState as unknown as AppStateLike): void {
  focusManager.setEventListener((handleFocus) => {
    const sub = appState.addEventListener('change', (s) => handleFocus(s === 'active'));
    return () => sub.remove();
  });
}

export function makeQueryClient(): QueryClient {
  wireAppFocus();
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000, gcTime: 24 * 3_600_000, retry: 1, refetchOnWindowFocus: false },
      mutations: { retry: 0 },
    },
  });
}
