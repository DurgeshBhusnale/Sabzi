import { Pressable, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { Icon, Text } from '../../ui';
import type { TodayStop } from './arrival';
import { en } from '../../i18n/en';

/**
 * Spec §6.3: while the vendor is at a gate, a slim forest bar sits above the tabs on every tab, so live mode is one
 * tap away wherever they are. Tapping opens live mode (V-09).
 */
export function LiveBar({ stop, opens, toHandOver, onOpen }: { stop: TodayStop; opens: number; toHandOver: number; onOpen: () => void }) {
  const t = useTheme();
  const c = t.colors;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={en.vendorHome.liveBarA11y(stop.societyName)}
      onPress={onOpen}
      testID="live-bar"
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: t.spacing.sm,
        minHeight: t.layout.vendorPrimaryHeight,
        paddingHorizontal: t.spacing.screen,
        backgroundColor: c.forest,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.mint }} />
      <Text variant="label" color="onForest" numberOfLines={1} style={{ flex: 1 }}>
        {en.vendorHome.liveBar(stop.societyName, opens)}
      </Text>
      <Text variant="label" color="mint">{en.vendorHome.handOver(toHandOver)}</Text>
      <Icon icon={ChevronRight} size={16} color="mint" />
    </Pressable>
  );
}
