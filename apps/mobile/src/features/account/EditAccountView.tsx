import type { ReactNode } from 'react';
import { View } from 'react-native';
import type { MyAccount } from '../auth/api';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../../ui';
import { en } from '../../i18n/en';
import { OutlinedField } from './SettingsGroup';

/** What the email field shows and whether it can be changed here (phone-OTP users only; S-11 behaviour). */
export function emailField(a: Pick<MyAccount, 'provider' | 'email' | 'email_verified' | 'pending_email'>): { value: string | null; action: string | null } {
  const e = en.account.editAccount;
  const verified = a.email && a.email_verified ? a.email : null;
  if (a.provider !== 'phone') return { value: a.email, action: null };
  if (verified) return { value: verified, action: e.edit };
  if (a.pending_email) return { value: e.emailNotVerified(a.pending_email), action: e.verify };
  return { value: null, action: e.add };
}

/**
 * Edit account (ref 09, spec §4.11): outlined Name, Email and Phone fields with EDIT. Same screens as before
 * (S-10 … S-12): email → /account/email, phone → /account/phone. The name is shown, not edited (no rename yet).
 */
export function EditAccountView({ account: a, badge, onEmail, onPhone }: { account: MyAccount; badge?: ReactNode; onEmail: () => void; onPhone: () => void }) {
  const t = useTheme();
  const e = en.account.editAccount;
  const email = emailField(a);
  return (
    <View style={{ gap: t.spacing.lg }}>
      <OutlinedField label={e.name} value={a.name} testID="field-name" />
      <OutlinedField label={e.email} value={email.value} placeholder={e.emailHint} action={email.action ?? undefined} onPress={email.action ? onEmail : undefined} testID="field-email" />
      <OutlinedField label={e.phone} value={a.phone_last4 ? en.profile.phone(a.phone_last4) : null} placeholder={e.phoneEmpty} action={a.phone_last4 ? e.edit : e.add} onPress={onPhone} testID="field-phone" />
      {badge ? <View style={{ gap: t.spacing.xs }}>{badge}</View> : null}
      {a.provider === 'google' ? <Text variant="caption" color="textSecondary">{en.profile.signedInWith(a.provider)}</Text> : null}
    </View>
  );
}
