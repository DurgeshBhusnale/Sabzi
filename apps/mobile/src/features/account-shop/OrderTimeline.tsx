import { View } from 'react-native';
import { Check, Circle, CircleDot, X } from 'lucide-react-native';
import type { ColorTokens } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Icon, Text, type LucideIcon } from '../../ui';
import { eventCaption, type StepState, type TimelineStep } from './orderView';

const LOOK: Record<StepState, { icon: LucideIcon; fg: keyof ColorTokens; bg: keyof ColorTokens }> = {
  done: { icon: Check, fg: 'onPrimaryTint', bg: 'primaryTint' },
  current: { icon: CircleDot, fg: 'dealAmberText', bg: 'dealAmberTint' },
  todo: { icon: Circle, fg: 'textMuted', bg: 'surface2' },
  failed: { icon: X, fg: 'onErrorTint', bg: 'errorTint' },
};

/** Vertical status timeline: Placed → Accepted → Delivered, or the step where the order stopped. */
export function OrderTimeline({ steps, now = new Date() }: { steps: TimelineStep[]; now?: Date }) {
  const t = useTheme();
  const dot = t.heights.iconButton - t.spacing.xs;
  return (
    <View testID="order-timeline">
      {steps.map((s, i) => {
        const look = LOOK[s.state];
        const last = i === steps.length - 1;
        return (
          <View key={s.key} testID={`step-${s.key}-${s.state}`} style={{ flexDirection: 'row', gap: t.spacing.sm }}>
            <View style={{ alignItems: 'center', width: dot }}>
              <View style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: t.colors[look.bg], alignItems: 'center', justifyContent: 'center' }}>
                <Icon icon={look.icon} size={16} color={look.fg} />
              </View>
              {!last ? <View style={{ flex: 1, width: 2, minHeight: t.spacing.md, backgroundColor: s.state === 'done' ? t.colors.primaryTintStrong : t.colors.divider }} /> : null}
            </View>
            <View style={{ flex: 1, paddingBottom: last ? 0 : t.spacing.md, paddingTop: t.spacing.xxs, gap: t.spacing.xxs / 2 }}>
              <Text variant="label" weight={s.state === 'todo' ? '400' : '600'} color={s.state === 'todo' ? 'textMuted' : 'textPrimary'}>{s.label}</Text>
              {s.at ? <Text variant="caption" weight="400" color="textSecondary">{eventCaption(s.at, now)}</Text> : null}
              {s.note ? <Text variant="bodySmall" color="textSecondary">{`“${s.note}”`}</Text> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}
