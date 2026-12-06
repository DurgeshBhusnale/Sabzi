import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { AUTH_METHODS } from '@sabzi/shared';
import { useTheme } from '../../src/theme/ThemeProvider';
import { Banner, Button, Screen, Text, TopAppBar } from '../../src/ui';
import { TermsConsent } from '../../src/features/auth/TermsConsent';
import { useTermsConsent } from '../../src/lib/terms';
import { Logo } from '../../src/features/system/Splash';
import { signInWithGoogle } from '../../src/features/auth/api';
import { useSession } from '../../src/features/auth/session';
import { track } from '../../src/lib/analytics';
import { en } from '../../src/i18n/en';

/**
 * Sign-in / sign-up (replaces S-03 while SMS OTP waits for DLT): Google via Supabase OAuth, or an email
 * code, both behind the DPDP consent checkbox. The phone entry point appears only when AUTH_METHODS.phoneOtp is on.
 */
export default function SignIn({ google = signInWithGoogle }: { google?: typeof signInWithGoogle }) {
  const t = useTheme();
  const { refresh } = useSession();
  const { alreadyAccepted, consent, setConsent } = useTermsConsent();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const go = async () => {
    setBusy(true);
    setError(null);
    track('sign_in_started', { method: 'google' });
    const r = await google();
    setBusy(false);
    if (r.ok) {
      track('signed_in', { method: 'google' });
      await refresh();
      router.replace('/');
      return;
    }
    track('sign_in_failed', { method: 'google', step: 'google', reason_code: r.code });
    setError(r.code === 'cancelled' ? en.auth.googleCancelled : r.code === 'network' ? en.errors.network : en.auth.googleFailed);
  };

  return (
    <Screen
      header={<TopAppBar onBack={router.canGoBack() ? () => router.back() : undefined} />}
      footer={
        <View style={{ gap: t.spacing.xs }}>
          <Button label={busy ? en.auth.signingIn : en.auth.continueGoogle} onPress={go} loading={busy} disabled={!consent} testID="google-signin" />
          {/* FUTURE: phone OTP sign-in (needs DLT registration for SMS). Turn on with AUTH_METHODS.phoneOtp. */}
          {AUTH_METHODS.phoneOtp ? <Button label={en.auth.phoneTitle} variant="secondary" onPress={() => router.push('/(auth)/phone')} /> : null}
          {AUTH_METHODS.emailOtp ? (
            <>
              <Button label={en.auth.signInEmail} variant="secondary" disabled={!consent} onPress={() => {
                  track('sign_in_started', { method: 'email', mode: 'signin' });
                  router.push({ pathname: '/(auth)/email', params: { mode: 'signin' } });
                }} testID="email-signin" />
              <Button label={en.auth.createAccountEmail} variant="secondary" disabled={!consent} onPress={() => {
                  track('sign_in_started', { method: 'email', mode: 'signup' });
                  router.push({ pathname: '/(auth)/email', params: { mode: 'signup' } });
                }} testID="email-signup" />
            </>
          ) : null}
        </View>
      }
    >
      <Logo size={40} />
      <Text variant="h1" accessibilityRole="header">{en.auth.signInTitle}</Text>
      <Text color="textSecondary">{en.auth.signInBody}</Text>
      {error ? <Banner kind="error" message={error} testID="signin-error" /> : null}
      <TermsConsent alreadyAccepted={alreadyAccepted} consent={consent} onChange={setConsent} />
    </Screen>
  );
}
