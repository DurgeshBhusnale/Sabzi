import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { savePushToken } from '../auth/api';
import { track } from '../../lib/analytics';
import { reportError } from '../../lib/monitoring';

/** Registers the Expo push token and saves it on the profile (NOT-1). No-op on simulators. */
export async function registerForPush(): Promise<string | null> {
  if (!Device.isDevice) return null;
  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
  const valid = projectId && !projectId.startsWith('REPLACE');
  try {
    const { data } = await Notifications.getExpoPushTokenAsync(valid ? { projectId } : undefined);
    await savePushToken(data);
    track('push_registered');
    return data;
  } catch (e) {
    // No token means no arrival alerts for this person: the most common "I never get notified" cause.
    track('push_registration_failed');
    reportError(e, 'push.register');
    throw e;
  }
}
