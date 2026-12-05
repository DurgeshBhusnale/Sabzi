import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { getSupabase } from './supabase';

/**
 * Terms and Privacy Policy acceptance (DPDP). Asked once per device and version, not on every sign-in: the device
 * remembers it (this key is NOT in USER_STORAGE_KEYS, so logging out keeps it), and the profile records it
 * (`accept_terms`) as proof. Raise TERMS_VERSION when the terms change and everyone is asked again.
 */
export const TERMS_VERSION = 1;
const KEY = `sabzi.termsAccepted.v${TERMS_VERSION}`;

export async function hasAcceptedTerms(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(KEY)) === '1';
  } catch {
    return false;
  }
}

export async function rememberTermsAccepted(): Promise<void> {
  await AsyncStorage.setItem(KEY, '1').catch(() => undefined);
}

export async function forgetTermsAccepted(): Promise<void> {
  await AsyncStorage.removeItem(KEY).catch(() => undefined);
}

/** Records the acceptance on the signed-in user's profile. Best effort: a failure is retried on the next start. */
export async function recordTermsOnProfile(): Promise<void> {
  try {
    await getSupabase().rpc('accept_terms', { p_version: TERMS_VERSION });
  } catch {
    // offline or not signed in: try again next time
  }
}

/** Sign-in screens: `accepted` is null while loading; `accept` ticks the box and remembers it on the device. */
export function useTermsConsent() {
  const [stored, setStored] = useState<boolean | null>(null);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    let live = true;
    hasAcceptedTerms().then((v) => live && setStored(v));
    return () => {
      live = false;
    };
  }, []);
  // Ticking remembers it on the device; unticking takes it back, so nothing is recorded on the profile later.
  const setConsent = useCallback((v: boolean) => {
    setChecked(v);
    void (v ? rememberTermsAccepted() : forgetTermsAccepted());
  }, []);
  return { loading: stored === null, alreadyAccepted: stored === true, consent: stored === true || checked, setConsent };
}
