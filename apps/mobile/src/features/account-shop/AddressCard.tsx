import { Pressable, View } from 'react-native';
import { EllipsisVertical, House, MapPin, Users } from 'lucide-react-native';
import { ADDRESS_LABEL_NAMES, type Address } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Icon, StatusPill, Text, type LucideIcon } from '../../ui';
import { en } from '../../i18n/en';

const LABEL_ICON: Record<string, LucideIcon> = { home: House, parents: Users, other: MapPin };

/** Title of a saved address: its label ("Home"), else the society name. */
export const addressTitle = (a: Pick<Address, 'label' | 'society_name'>) => (a.label ? ADDRESS_LABEL_NAMES[a.label] : a.society_name);

/** "B-304" from tower + flat, or null. */
export const flatLine = (a: Pick<Address, 'tower' | 'flat_no'>) => [a.tower, a.flat_no].filter(Boolean).join('-') || null;

/** Saved address card (ref 10): label icon, label + Selected chip, society, tower-flat, ⋮ menu. Tap selects. */
export function AddressCard({ address: a, selected, onSelect, onMenu }: { address: Address; selected: boolean; onSelect: () => void; onMenu: () => void }) {
  const t = useTheme();
  const c = en.account.addresses;
  const title = addressTitle(a);
  const flat = flatLine(a);
  const tile = t.layout.minTouch;
  return (
    <View
      testID={`address-${a.society_id}`}
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        backgroundColor: t.colors.surface,
        borderRadius: t.radius.card,
        borderWidth: selected ? 2 : t.layout.cardBorderWidth,
        borderColor: selected ? t.colors.primary : t.colors.border,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={c.select([title, a.society_name, flat].filter(Boolean).join(', '))}
        accessibilityState={{ selected }}
        onPress={onSelect}
        testID={`address-select-${a.society_id}`}
        style={({ pressed }) => ({ flex: 1, flexDirection: 'row', gap: t.spacing.sm, padding: t.spacing.md, paddingRight: 0, opacity: pressed ? 0.7 : 1 })}
      >
        <View style={{ width: tile, height: tile, borderRadius: t.radius.tile, backgroundColor: t.colors.surface2, alignItems: 'center', justifyContent: 'center' }}>
          <Icon icon={(a.label && LABEL_ICON[a.label]) || MapPin} size={20} color="textPrimary" />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: t.spacing.xxs / 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: t.spacing.xs }}>
            <Text variant="label" weight="600">{title}</Text>
            {selected ? <StatusPill status="verified" label={c.selected} /> : null}
            {a.is_primary ? <StatusPill status="waiting" label={c.primary} /> : null}
          </View>
          {a.label ? <Text variant="bodySmall" color="textSecondary" numberOfLines={1}>{a.society_name}</Text> : null}
          <Text variant="caption" weight="400" color={flat ? 'textSecondary' : 'textMuted'}>{flat ?? c.flatMissing}</Text>
          {!a.served ? <Text variant="caption" color="dealAmberText">{c.notServed}</Text> : null}
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={c.menu(title)}
        onPress={onMenu}
        testID={`address-menu-${a.society_id}`}
        style={{ minWidth: t.layout.minTouch, minHeight: t.layout.minTouch, alignItems: 'center', justifyContent: 'center', marginTop: t.spacing.xxs }}
      >
        <Icon icon={EllipsisVertical} color="textSecondary" />
      </Pressable>
    </View>
  );
}
