import * as Updates from 'expo-updates';
import Constants from 'expo-constants';

/**
 * Which build this is: 'development' (Metro / dev client), else the EAS Update channel from eas.json
 * ('preview' for test APKs, 'production' for the store build). Analytics and Sentry tag every event with
 * it, so test taps never mix with real users' numbers.
 */
export function appEnvironment(channel: string | null | undefined = safeChannel(), dev: boolean = __DEV__): string {
  if (dev) return 'development';
  return channel || 'production';
}

function safeChannel(): string | null {
  try {
    return Updates.channel ?? null;
  } catch {
    return null;
  }
}

export function appVersion(): string {
  return Constants.expoConfig?.version ?? '0.0.0';
}

/** The OTA update running now, or null for the JS bundled in the APK. */
export function updateId(): string | null {
  try {
    return Updates.isEmbeddedLaunch ? null : (Updates.updateId ?? null);
  } catch {
    return null;
  }
}
