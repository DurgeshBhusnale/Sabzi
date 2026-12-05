import { Linking, View } from 'react-native';
import { PUBLIC_BASE_URL } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Button, Checkbox, Text } from '../../ui';
import { en } from '../../i18n/en';

/**
 * DPDP consent on the sign-in screens. The first time on a device: the checkbox. After that (even after logging out):
 * one line saying that continuing means agreeing, with the same links, so the terms are always one tap away.
 */
export function TermsConsent({ alreadyAccepted, consent, onChange }: { alreadyAccepted: boolean; consent: boolean; onChange: (v: boolean) => void }) {
  const t = useTheme();
  return (
    <View style={{ gap: t.spacing.xxs }}>
      {alreadyAccepted ? (
        <Text variant="bodySmall" color="textSecondary" testID="consent-given">{en.auth.terms}</Text>
      ) : (
        <Checkbox label={en.auth.consent} value={consent} onChange={onChange} testID="consent" />
      )}
      <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
        <Button label={en.auth.termsLink} variant="tertiary" fullWidth={false} onPress={() => Linking.openURL(`${PUBLIC_BASE_URL}/terms`)} />
        <Button label={en.auth.privacyLink} variant="tertiary" fullWidth={false} onPress={() => Linking.openURL(`${PUBLIC_BASE_URL}/privacy`)} />
      </View>
    </View>
  );
}
