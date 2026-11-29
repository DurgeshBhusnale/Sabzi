import { Pressable, StyleSheet, View } from 'react-native';
import { Minus, Plus } from 'lucide-react-native';
import { formatQty, type PriceUnit } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Icon, Text } from '../../ui';
import { en } from '../../i18n/en';

/**
 * Spec §4.3: ADD, then a stepper "− 500 g +" (or "− 2 +" for count units). `round` draws the ⊕ used on Home rails.
 * Visible height is the 40 dp chip height; the hit area is always 48 dp.
 */
export function AddControl({
  name,
  unit,
  qty,
  onAdd,
  onStep,
  disabled = false,
  round = false,
  testID,
}: {
  name: string;
  unit: PriceUnit;
  qty: number;
  onAdd: () => void;
  onStep: (dir: 1 | -1) => void;
  disabled?: boolean;
  round?: boolean;
  testID: string;
}) {
  const t = useTheme();
  const c = t.colors;
  const h = t.heights.chip;
  const slop = (t.layout.minTouch - h) / 2;

  if (qty <= 0) {
    if (round) {
      return (
        <Pressable
          testID={`${testID}-add`}
          accessibilityRole="button"
          accessibilityLabel={en.shop.addA11y(name)}
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={onAdd}
          hitSlop={slop}
          style={({ pressed }) => [
            styles.center,
            { width: h, height: h, borderRadius: h / 2, borderWidth: 1, borderColor: disabled ? c.disabled : c.primary, backgroundColor: pressed ? c.primaryTint : c.surface },
          ]}
        >
          <Icon icon={Plus} size={20} color={disabled ? 'onDisabled' : 'primary'} />
        </Pressable>
      );
    }
    return (
      <Pressable
        testID={`${testID}-add`}
        accessibilityRole="button"
        accessibilityLabel={en.shop.addA11y(name)}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onAdd}
        hitSlop={{ top: slop, bottom: slop }}
        style={({ pressed }) => [
          styles.center,
          {
            minHeight: h,
            borderRadius: t.radius.button,
            borderWidth: 1,
            borderColor: disabled ? c.disabled : c.primary,
            backgroundColor: disabled ? c.disabled : pressed ? c.primaryTint : c.surface,
          },
        ]}
      >
        <Text variant="button" color={disabled ? 'onDisabled' : 'primary'}>{en.shop.add}</Text>
      </Pressable>
    );
  }

  const btn = (dir: 1 | -1) => (
    <Pressable
      testID={`${testID}-${dir === 1 ? 'plus' : 'minus'}`}
      accessibilityRole="button"
      accessibilityLabel={dir === 1 ? en.shop.increase(name) : en.shop.decrease(name)}
      onPress={() => onStep(dir)}
      hitSlop={slop}
      style={({ pressed }) => [styles.center, { width: h, height: h, borderRadius: t.radius.button, backgroundColor: pressed ? c.primaryPressed : c.primary }]}
    >
      <Icon icon={dir === 1 ? Plus : Minus} size={18} color="onPrimary" />
    </Pressable>
  );
  return (
    <View testID={`${testID}-stepper`} style={[styles.row, { minHeight: h, borderRadius: t.radius.button, backgroundColor: c.primary }]}>
      {btn(-1)}
      <Text variant="button" color="onPrimary" numberOfLines={1} style={styles.qty} testID={`${testID}-qty`} accessibilityLiveRegion="polite">
        {formatQty(qty, unit)}
      </Text>
      {btn(1)}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  qty: { flex: 1, textAlign: 'center' },
});
