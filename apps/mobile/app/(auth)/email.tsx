import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { AUTH_METHODS, LIMITS } from '@sabzi/shared';
import { useTheme } from '../../src/theme/ThemeProvider';
import { Banner, Button, OtpInput, Screen, Text, TextInput, TopAppBar } from '../../src/ui';
import { sendEmailOtp, verifyEmailOtp, type EmailMode } from '../../src/features/auth/api';
import { useSession } from '../../src/features/auth/session';
import { track } from '../../src/lib/analytics';
import { en } from '../../src/i18n/en';

/**
 * S-05 email sign-in / sign-up: email → code (LIMITS.emailOtpLength digits) → signed in.
 * `mode=signup` (Create account): an email that already has an account says so and offers Sign in instead.
 * `mode=signin`: an email without an account offers Create an account. No mode: one flow for both (new emails get
 * an account). Then role → profile building (name + mobile number) like Google users.
 */
export default function EmailLogin({
  send = sendEmailOtp,
  verify = verifyEmailOtp,
  codeLength = LIMITS.emailOtpLength,
  mode: modeProp,
}: { send?: typeof sendEmailOtp; verify?: typeof verifyEmailOtp; codeLength?: number; mode?: EmailMode }) {
  const t = useTheme();
  const { refresh } = useSession();
  const params = useLocalSearchParams<{ mode?: string; email?: string }>();
  const mode: EmailMode | undefined = modeProp ?? (params.mode === 'signup' || params.mode === 'signin' ? params.mode : undefined);
  const [email, setEmail] = useState(typeof params.email === 'string' ? params.email : '');
  const [switchTo, setSwitchTo] = useState<EmailMode | null>(null);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (seconds <= 0) return;
    const id = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [seconds]);

  // TECH-02: hardware back on the code step returns to the email field, like the header arrow.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (!sent) return false;
        setSent(false);
        setCode('');
        return true;
      });
      return () => sub.remove();
    }, [sent]),
  );

  const doSend = async () => {
    setBusy(true);
    setError(null);
    setSwitchTo(null);
    const r = await send(email, undefined, mode ? { mode, resend: sent } : undefined);
    setBusy(false);
    if (r.ok) {
      track('email_code_sent', { mode: mode ?? 'any', resend: sent });
      setSent(true);
      setSeconds(LIMITS.otpResendSeconds);
    } else if (r.code === 'email_account_exists') {
      track('sign_in_failed', { method: 'email', step: 'send', reason_code: r.code, mode: mode ?? 'any' });
      setSwitchTo('signin');
    } else if (r.code === 'email_no_account') {
      track('sign_in_failed', { method: 'email', step: 'send', reason_code: r.code, mode: mode ?? 'any' });
      setSwitchTo('signup');
    } else {
      track('sign_in_failed', { method: 'email', step: 'send', reason_code: r.code, mode: mode ?? 'any' });
      setError((en.errors as Record<string, string>)[r.code] ?? en.errors.unknown);
    }
  };
  /** Same screen in the other mode, with the email kept. */
  const goTo = (next: EmailMode) => router.replace({ pathname: '/(auth)/email', params: { mode: next, email: email.trim() } });

  const title = mode === 'signup' ? en.auth.signUpEmailTitle : mode === 'signin' ? en.auth.signInEmailTitle : en.auth.emailTitle;
  const body = mode === 'signup' ? en.auth.signUpEmailBody : mode === 'signin' ? en.auth.signInEmailBody : en.auth.emailBody;

  const onCode = async (v: string) => {
    setCode(v);
    setError(null);
    if (v.length < codeLength) return;
    setBusy(true);
    const r = await verify(email, v);
    setBusy(false);
    if (r.ok) {
      track('signed_in', { method: 'email', mode: mode ?? 'any' });
      await refresh();
      router.replace('/');
    } else {
      track('sign_in_failed', { method: 'email', step: 'verify', reason_code: r.code, mode: mode ?? 'any' });
      setError(r.code === 'otp_invalid' ? en.errors.email_otp_invalid : (en.errors as Record<string, string>)[r.code] ?? en.errors.email_otp_invalid);
    }
  };

  return (
    <Screen header={<TopAppBar onBack={() => (sent ? setSent(false) : router.back())} />}>
      <Text variant="h1" accessibilityRole="header">{title}</Text>
      <Text color="textSecondary">{sent ? en.auth.codeSentTo(email.trim()) : body}</Text>
      {!sent ? (
        <>
          <TextInput label={en.auth.emailLabel} kind="email" autoComplete="email" value={email} onChangeText={(v) => { setEmail(v); setError(null); setSwitchTo(null); }} error={error} testID="email-input" autoFocus />
          {switchTo ? (
            <View style={{ gap: t.spacing.xs }} testID={switchTo === 'signin' ? 'email-exists' : 'email-no-account'}>
              <Banner kind="info" message={switchTo === 'signin' ? en.auth.accountExists : en.auth.noAccount} />
              <Button label={switchTo === 'signin' ? en.auth.signInInstead : en.auth.createInstead} onPress={() => goTo(switchTo)} testID="email-switch-mode" />
            </View>
          ) : (
            <Button label={en.auth.sendCode} onPress={doSend} loading={busy} disabled={!/^\S+@\S+\.\S+$/.test(email.trim())} testID="send-email-code" />
          )}
          {mode ? (
            <Button label={mode === 'signup' ? en.auth.haveAccountSignIn : en.auth.newHereCreate} variant="tertiary" onPress={() => goTo(mode === 'signup' ? 'signin' : 'signup')} testID="email-other-mode" />
          ) : null}
        </>
      ) : (
        <View style={{ gap: t.spacing.sm }}>
          <OtpInput length={codeLength} value={code} onChange={onCode} state={error ? 'error' : 'default'} message={error ?? (busy ? en.auth.verifying : null)} autoFocus testID="email-otp" />
          <Text variant="caption" color="textMuted">{en.auth.checkSpam}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text color="textSecondary">{seconds > 0 ? en.auth.resendIn(seconds) : en.auth.didntGet}</Text>
            <Button label={en.auth.resend} variant="tertiary" fullWidth={false} disabled={seconds > 0} onPress={doSend} testID="resend-email" />
          </View>
        </View>
      )}
      {/* FUTURE: phone OTP entry point, shown again when AUTH_METHODS.phoneOtp is turned on. */}
      {AUTH_METHODS.phoneOtp ? <Button label={en.auth.usePhone} variant="tertiary" onPress={() => router.replace('/(auth)/phone')} /> : null}
    </Screen>
  );
}
