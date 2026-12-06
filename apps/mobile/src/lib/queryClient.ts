import { AppState } from 'react-native';
import { MutationCache, QueryCache, QueryClient, focusManager } from '@tanstack/react-query';
import { errorCode, isUnexpectedError } from './errors';
import { reportError } from './monitoring';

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

/**
 * Every failed query and mutation passes through here. Unexpected ones (unknown error code, not a lost
 * connection) go to Sentry with the query key's first part, e.g. "query:vendor", so screens keep their own
 * friendly error states and we still hear about the bug.
 */
function keyName(key: readonly unknown[] | undefined): string {
  const first = key?.[0];
  return typeof first === 'string' ? first : 'anonymous';
}

export function makeQueryClient(): QueryClient {
  wireAppFocus();
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (err, query) => {
        if (isUnexpectedError(err)) reportError(err, `query:${keyName(query.queryKey)}`, { code: errorCode(err) });
      },
    }),
    mutationCache: new MutationCache({
      onError: (err, _vars, _ctx, mutation) => {
        if (isUnexpectedError(err)) reportError(err, `mutation:${keyName(mutation.options.mutationKey)}`, { code: errorCode(err) });
      },
    }),
    defaultOptions: {
      queries: { staleTime: 30_000, gcTime: 24 * 3_600_000, retry: 1, refetchOnWindowFocus: false },
      mutations: { retry: 0 },
    },
  });
}
