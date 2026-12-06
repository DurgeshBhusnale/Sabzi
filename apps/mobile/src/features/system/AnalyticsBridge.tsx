import { useEffect, useRef } from 'react';
import { useSegments } from 'expo-router';
import { useSession } from '../auth/session';
import { identifyUser, registerSuperProps, resetAnalytics, screenNameFromSegments, trackScreen, type Props } from '../../lib/analytics';
import { setMonitoringUser } from '../../lib/monitoring';
import { appEnvironment, appVersion } from '../../lib/env';

/**
 * Keeps analytics and crash reports pointed at the right person:
 * - signed in → identify by the random account id (person properties: role, sign-in method);
 * - signed out after being signed in → reset, so the next person on this phone starts fresh.
 * A phone that was never signed in keeps its anonymous id, so the welcome → sign-up funnel joins up with
 * the account once it exists.
 */
export function IdentityTracker() {
  const { status, account } = useSession();
  const identified = useRef<string | null>(null);

  useEffect(() => {
    registerSuperProps({ environment: appEnvironment(), app_version: appVersion() });
  }, []);

  useEffect(() => {
    if (status === 'signedIn' && account?.user_id) {
      if (identified.current === account.user_id && account.role) {
        registerSuperProps({ role: account.role });
        setMonitoringUser({ id: account.user_id, role: account.role });
        return;
      }
      identified.current = account.user_id;
      identifyUser(account.user_id, {
        role: account.role ?? 'none',
        sign_in_method: account.provider ?? null,
        has_mobile: !!account.has_phone,
        has_email: !!account.email,
      });
      registerSuperProps({ role: account.role ?? 'none' });
      setMonitoringUser({ id: account.user_id, role: account.role });
    } else if (status === 'signedOut' && identified.current) {
      identified.current = null;
      resetAnalytics();
      registerSuperProps({ environment: appEnvironment(), app_version: appVersion() });
      setMonitoringUser(null);
    }
  }, [status, account?.user_id, account?.role, account?.provider, account?.has_phone, account?.email]);

  return null;
}

/** One `$screen` event per route change, named by route pattern ("/buyer/vendor/[id]"), never by id. */
export function ScreenTracker() {
  const segments = useSegments();
  const name = screenNameFromSegments(segments);
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (!name || name === last.current) return;
    last.current = name;
    trackScreen(name, { screen_group: segments.find((s) => s.startsWith('(')) ?? segments[0] ?? 'root' });
  }, [name, segments]);
  return null;
}

/** Register properties for every later event while this part of the app is mounted (society, vendor). */
export function useSuperProps(props: Props): void {
  const key = JSON.stringify(props);
  useEffect(() => {
    registerSuperProps(JSON.parse(key) as Props);
  }, [key]);
}
