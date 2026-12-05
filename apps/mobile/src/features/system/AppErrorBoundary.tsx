import { useEffect } from 'react';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SystemScreen } from './SystemScreen';
import { en } from '../../i18n/en';
import { track } from '../../lib/analytics';
import { wrapErrorBoundary } from '../../lib/monitoring';

/**
 * TECH-06: route error boundary (expo-router `ErrorBoundary` export). A render error shows this instead of a
 * blank or closed app: Retry re-renders the route, Go home resets to the entry gate.
 */
export function AppErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  useEffect(() => {
    track('crash_screen_shown', { error_type: error?.name ?? 'Error' });
  }, [error]);
  return (
    <SafeAreaProvider>
      <SystemScreen
        illustration="tools"
        art="error"
        title={en.system.crashTitle}
        body={en.system.crashBody}
        actionLabel={en.common.retry}
        onAction={() => {
          track('crash_screen_action', { action: 'retry' });
          retry().catch(() => undefined);
        }}
        secondaryLabel={en.common.goHome}
        onSecondary={() => {
          track('crash_screen_action', { action: 'home' });
          router.replace('/');
        }}
        testID="crash"
      />
    </SafeAreaProvider>
  );
}

/** What layouts export as `ErrorBoundary`: the screen above, plus a Sentry report with the route. */
export const ReportingErrorBoundary = wrapErrorBoundary(AppErrorBoundary);
