import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { ChevronRight, ShoppingBag } from 'lucide-react-native';
import { formatAmount } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Icon, Text } from '../../ui';
import { useCart } from '../cart/CartProvider';
import { en } from '../../i18n/en';

export const openCart = () => router.push('/buyer/cart');

/** Spec §4.7: "3 items · ₹142 · View cart", shown above the tab bar / at the bottom while the cart has items. */
export function CartBar({ onPress = openCart }: { onPress?: () => void }) {
  const t = useTheme();
  const { count, total } = useCart();
  if (count === 0) return null;
  const summary = `${en.shop.cartItems(count)} · ${formatAmount(total)}`;
  return (
    <Pressable
      testID="cart-bar"
      accessibilityRole="button"
      accessibilityLabel={`${summary}. ${en.shop.viewCart}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          minHeight: t.layout.vendorPrimaryHeight,
          paddingHorizontal: t.spacing.md,
          gap: t.spacing.sm,
          borderRadius: t.radius.button,
          backgroundColor: pressed ? t.colors.primaryPressed : t.colors.primary,
        },
      ]}
    >
      <Icon icon={ShoppingBag} size={20} color="onPrimary" />
      <Text variant="label" color="onPrimary" style={styles.flex} testID="cart-bar-summary">{summary}</Text>
      <View style={[styles.row, { gap: t.spacing.xxs }]}>
        <Text variant="button" color="onPrimary">{en.shop.viewCart}</Text>
        <Icon icon={ChevronRight} size={18} color="onPrimary" />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center' }, flex: { flex: 1 } });

/** For `Screen footer`: the cart bar while the cart has items, else no footer at all. */
export function useCartBarFooter(onPress?: () => void) {
  const { count } = useCart();
  return count > 0 ? <CartBar onPress={onPress} /> : undefined;
}
