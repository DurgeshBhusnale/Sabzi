import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { makeQueryClient } from '../src/lib/queryClient';
import { fontAssets } from '../src/theme/fonts';
import { ThemeProvider, useTheme } from '../src/theme/ThemeProvider';
import { NotificationsProvider } from '../src/features/notifications/NotificationsProvider';
import { OfflineProvider } from '../src/lib/offline/OfflineProvider';
import { AppStatusGate } from '../src/features/system/AppStatusGate';
import { PERSIST_MAX_AGE, queryPersister } from '../src/lib/persist';
import { flushAnalytics, setAnalyticsClient, track } from '../src/lib/analytics';
import { createPosthogClient } from '../src/lib/posthog';
import { initMonitoring, wrapRoot } from '../src/lib/monitoring';
import { configProblem, getSupabase } from '../src/lib/supabase';
import { MisconfiguredBuild } from '../src/features/system/MisconfiguredBuild';
import { SessionProvider, useSession } from '../src/features/auth/session';
import { onSignOut } from '../src/lib/signOutCleanup';
import { ReportingErrorBoundary } from '../src/features/system/AppErrorBoundary';
import { IdentityTracker, ScreenTracker } from '../src/features/system/AnalyticsBridge';
import { CartProvider } from '../src/features/cart/CartProvider';
import { AppState } from 'react-native';

// Crash reporting first, so a failure while starting up is caught too. Both are off without their keys.
initMonitoring();
setAnalyticsClient(createPosthogClient({ key: process.env.EXPO_PUBLIC_POSTHOG_KEY, host: process.env.EXPO_PUBLIC_POSTHOG_HOST }));

/** TECH-06 */
export { ReportingErrorBoundary as ErrorBoundary };

/** app_opened on every start/foreground; server-side daily open row for the week-4 retention metric. */
function AppOpenTracker() {
  const { status, account } = useSession();
  useEffect(() => {
    // Wait until we know who this is, so the event carries the right person and role.
    if (status === 'loading') return;
    const opened = () => {
      track('app_opened', { role: account?.role ?? null, signed_in: status === 'signedIn' });
      if (status === 'signedIn') getSupabase().rpc('record_app_open').then(() => undefined, () => undefined);
    };
    opened();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') opened();
      if (st === 'background') flushAnalytics();
    });
    return () => sub.remove();
  }, [status, account?.role]);
  return null;
}

SplashScreen.preventAutoHideAsync().catch(() => undefined);

function Root() {
  const t = useTheme();
  const [loaded] = useFonts(fontAssets);
  // Keep the native launch screen until the fonts are ready, so the Pheri wordmark is never
  // drawn (and measured) with a fallback font, which clipped it to "Pher" on some phones.
  useEffect(() => {
    if (loaded) SplashScreen.hideAsync().catch(() => undefined);
  }, [loaded]);
  if (!loaded) return null;
  return (
    <>
      <StatusBar style={t.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.colors.bg } }} />
    </>
  );
}

function RootLayout() {
  const [queryClient] = useState(makeQueryClient);
  useEffect(() => onSignOut(() => queryClient.clear()), [queryClient]);
  if (configProblem()) {
    return (
      <SafeAreaProvider>
        <ThemeProvider>
          <MisconfiguredBuild />
        </ThemeProvider>
      </SafeAreaProvider>
    );
  }
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <PersistQueryClientProvider client={queryClient} persistOptions={{ persister: queryPersister, maxAge: PERSIST_MAX_AGE }}>
          <AppStatusGate>
            <SessionProvider>
              <OfflineProvider>
                <NotificationsProvider>
                  <CartProvider>
                    <AppOpenTracker />
                    <IdentityTracker />
                    <ScreenTracker />
                    <Root />
                  </CartProvider>
                </NotificationsProvider>
              </OfflineProvider>
            </SessionProvider>
          </AppStatusGate>
        </PersistQueryClientProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

export default wrapRoot(RootLayout);
