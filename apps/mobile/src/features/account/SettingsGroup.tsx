import { Pressable, View } from 'react-native';
import type { ReactNode } from 'react';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../../ui';

/**
 * Settings section (ref 08): uppercase header, rows on one white surface, optional note under it.
 * Used by Settings and Edit account so both screens read the same way.
 */
export function SettingsGroup({ title, note, children, testID }: { title: string; note?: string; children: ReactNode; testID?: string }) {
  const t = useTheme();
  return (
    <View style={{ gap: t.spacing.xs }} testID={testID}>
      <Text variant="sectionLabel" color="textSecondary" accessibilityRole="header">{title}</Text>
      <View style={{ backgroundColor: t.colors.surface, borderWidth: t.layout.cardBorderWidth, borderColor: t.colors.border, borderRadius: t.radius.card, paddingHorizontal: t.spacing.md }}>
        {children}
      </View>
      {note ? <Text variant="caption" weight="400" color="textSecondary">{note}</Text> : null}
    </View>
  );
}

/**
 * Outlined field with its label on the border and an EDIT action on the right (ref 09). The whole field is the
 * touch target when it has an action.
 */
export function OutlinedField({ label, value, placeholder, action, onPress, testID }: { label: string; value: string | null; placeholder?: string; action?: string; onPress?: () => void; testID?: string }) {
  const t = useTheme();
  const body = (
    <>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="body" color={value ? 'textPrimary' : 'textMuted'} numberOfLines={1}>{value ?? placeholder ?? ''}</Text>
      </View>
      {action ? <Text variant="button" color="accent">{action}</Text> : null}
    </>
  );
  const box = {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: t.spacing.sm,
    minHeight: t.heights.input + t.spacing.xs,
    paddingHorizontal: t.spacing.md,
    borderWidth: t.layout.cardBorderWidth,
    borderColor: t.colors.border,
    borderRadius: t.radius.pill,
    backgroundColor: t.colors.bg,
  };
  return (
    <View style={{ paddingTop: t.spacing.xs }} testID={testID}>
      {onPress ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`${label}${value ? `, ${value}` : ''}${action ? `. ${action}` : ''}`} onPress={onPress} style={({ pressed }) => [box, pressed ? { backgroundColor: t.colors.surface2 } : null]} testID={testID ? `${testID}-edit` : undefined}>
          {body}
        </Pressable>
      ) : (
        <View style={box} accessible accessibilityLabel={`${label}${value ? `, ${value}` : ''}`}>
          {body}
        </View>
      )}
      {/* Label sits on the border, on the page ground, like an outlined text field. */}
      <View style={{ position: 'absolute', top: 0, left: t.spacing.md, paddingHorizontal: t.spacing.xxs, backgroundColor: t.colors.bg }} pointerEvents="none">
        <Text variant="sectionLabel" color="textSecondary">{label}</Text>
      </View>
    </View>
  );
}
