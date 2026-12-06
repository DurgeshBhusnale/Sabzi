import { BottomSheet, Button, Card, Text } from '../../ui';
import { useTheme } from '../../theme/ThemeProvider';
import { useLocalFlag } from '../../lib/localFlag';
import { en } from '../../i18n/en';

export const WHATS_NEW_KEY = 'pheri.vendor.whatsNew.v1';

/** Spec §6.8: three short cards about the new layout, once per phone. */
export function WhatsNewSheet() {
  const t = useTheme();
  const [seen, setSeen] = useLocalFlag(WHATS_NEW_KEY);
  const h = en.vendorHome;
  return (
    <BottomSheet
      visible={seen === false}
      onClose={() => setSeen(true)}
      title={h.whatsNewTitle}
      testID="whats-new"
      footer={<Button size="xl" label={h.gotIt} onPress={() => setSeen(true)} testID="whats-new-ok" />}
    >
      {h.whatsNew.map((c) => (
        <Card key={c.title} style={{ gap: t.spacing.xxs }}>
          <Text variant="label">{c.title}</Text>
          <Text variant="bodySmall" color="textSecondary">{c.body}</Text>
        </Card>
      ))}

    </BottomSheet>
  );
}
