import { POSTHOG } from '@sabzi/shared';
import PostHog from 'posthog-react-native';
import type { AnalyticsClient } from './analytics';

export const DEFAULT_POSTHOG_HOST = POSTHOG.host;

/**
 * Which PostHog key the app uses: EXPO_PUBLIC_POSTHOG_KEY if set, else the project key in shared `POSTHOG`
 * for release builds. Development builds send nothing unless the env var is set on purpose.
 */
export function posthogKey(envKey: string | undefined = process.env.EXPO_PUBLIC_POSTHOG_KEY, dev: boolean = __DEV__): string | undefined {
  return envKey || (dev ? undefined : POSTHOG.key);
}

type PostHogLike = Pick<PostHog, 'capture' | 'screen' | 'identify' | 'register' | 'reset' | 'flush'>;

/**
 * PostHog over its official React Native SDK (queue saved to disk, retries, app lifecycle events,
 * sessions). Privacy choices (DECISIONS 2026-12-05):
 * - no touch autocapture and no session replay: we send only the events in docs/ANALYTICS.md;
 * - person profiles only for signed-in users, identified by their random account id (never phone/email);
 * - no PostHog error tracking (Sentry does that) and no surveys or feature-flag calls at start, to keep
 *   the app light on 3G.
 * Returns null without a key, so local and test builds send nothing.
 */
export function createPosthogClient(opts: {
  key: string | undefined;
  host?: string;
  /** Tests inject a fake SDK instance. */
  make?: (key: string, host: string) => PostHogLike;
}): (AnalyticsClient & { instance: PostHogLike }) | null {
  if (!opts.key) return null;
  const host = (opts.host || DEFAULT_POSTHOG_HOST).replace(/\/$/, '');
  const ph =
    opts.make?.(opts.key, host) ??
    new PostHog(opts.key, {
      host,
      captureAppLifecycleEvents: true,
      enableSessionReplay: false,
      personProfiles: 'identified_only',
      errorTracking: { autocapture: false },
      capturePushNotificationSubscriptions: false,
      capturePushNotificationOpened: false,
      preloadFeatureFlags: false,
      disableSurveys: true,
      flushAt: 20,
    });
  return {
    instance: ph,
    capture: (event, props) => ph.capture(event, props as never),
    screen: (name, props) => {
      void ph.screen(name, props as never);
    },
    identify: (userId, personProps) => ph.identify(userId, { $set: personProps } as never),
    register: (props) => {
      void ph.register(props as never);
    },
    reset: () => ph.reset(),
    flush: () => {
      void ph.flush();
    },
  };
}
