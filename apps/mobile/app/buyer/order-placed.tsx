import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { useTheme } from '../../src/theme/ThemeProvider';
import { Button, IllustrationImage, Screen, Text } from '../../src/ui';
import { en } from '../../src/i18n/en';

/** After Place order (spec §4.8 item 6): the order is sent, not confirmed, until the vendor accepts. */
export default function OrderPlaced() {
  const t = useTheme();
  const { orderId, number, vendor = '' } = useLocalSearchParams<{ orderId: string; number?: string; vendor?: string }>();
  return (
    <Screen
      footer={
        <>
          <Button label={en.shop.viewOrder} onPress={() => router.replace({ pathname: '/buyer/orders/[id]', params: { id: orderId } })} testID="view-order" />
          <Button label={en.shop.backHome} variant="secondary" onPress={() => router.dismissTo('/(buyer)/home')} testID="back-home" />
        </>
      }
      testID="order-placed"
    >
      <View style={{ alignItems: 'center', gap: t.spacing.lg, paddingTop: t.spacing.huge }}>
        <IllustrationImage art="success" size={200} />
        <View style={{ alignItems: 'center', gap: t.spacing.xs }}>
          <Text variant="h1" align="center" accessibilityRole="header">{en.shop.placedTitle}</Text>
          <Text variant="body" color="textSecondary" align="center" testID="placed-body">{en.shop.placedBody(vendor || en.shop.theVendor)}</Text>
          {number ? <Text variant="label" align="center" testID="order-number">{en.shop.orderNumber(number)}</Text> : null}
        </View>
      </View>
    </Screen>
  );
}
