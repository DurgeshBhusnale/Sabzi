import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { toIstDate } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Dialog, Text } from '../../ui';
import { setOrdersPaused } from './api';
import { useInvalidateVendor, useMyVendor, vendorKeys } from './hooks';
import { useOffline } from '../../lib/offline/OfflineProvider';
import { en } from '../../i18n/en';

/**
 * "Taking orders" for today's visits (owner decision 2026-12-06: pause is for today only). Shared by the Home
 * header pill and the Orders tab switch. Stopping asks first; taking orders again does not.
 */
export function useTakingOrders() {
  const me = useMyVendor();
  const invalidate = useInvalidateVendor();
  const { online } = useOffline();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const paused = me.data ? me.data.orders_paused_on === toIstDate() : undefined;

  const apply = async (value: boolean): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      await setOrdersPaused(value);
      await invalidate(vendorKeys.me);
      return true;
    } catch {
      setError(en.vendorHome.pauseFailed);
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** take = true: start taking orders again; false: ask, then stop for today. */
  const request = (take: boolean) => {
    if (take) void apply(false);
    else setConfirm(true);
  };

  const dialog = (
    <Dialog
      visible={confirm}
      title={en.vendorItems.pauseConfirmTitle}
      body={en.vendorItems.pauseConfirmBody}
      confirmLabel={en.vendorItems.pauseConfirm}
      cancelLabel={en.common.cancel}
      loading={busy}
      onCancel={() => setConfirm(false)}
      onConfirm={async () => {
        await apply(true);
        setConfirm(false);
      }}
    />
  );

  return { paused, busy: busy || !online, error, request, dialog };
}

/** Header pill on Home: green dot "Taking orders" or amber "Paused today". 48 dp tall. */
export function TakingOrdersPill({ paused, busy, onPress }: { paused: boolean; busy?: boolean; onPress: () => void }) {
  const t = useTheme();
  const c = t.colors;
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: !paused, disabled: !!busy }}
      accessibilityLabel={en.vendorHome.takingOrdersA11y(!paused)}
      onPress={onPress}
      disabled={busy}
      testID="taking-orders-pill"
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: t.spacing.xxs,
        minHeight: t.layout.minTouch,
        paddingHorizontal: t.spacing.sm,
        borderRadius: t.radius.pill,
        borderWidth: t.layout.cardBorderWidth,
        borderColor: paused ? c.dealAmber : c.border,
        backgroundColor: paused ? c.dealAmberTint : pressed ? c.surface2 : c.surface,
        opacity: busy ? 0.6 : 1,
      })}
    >
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: paused ? c.dealAmber : c.accent }} />
      <Text variant="caption" weight="600">{paused ? en.vendorHome.ordersPaused : en.vendorHome.takingOrders}</Text>
    </Pressable>
  );
}
