import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BellRing } from 'lucide-react-native';
import { formatIstTime, formatRupees, shortSociety, type VendorOrder } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Icon, Text } from '../../ui';
import { en } from '../../i18n/en';
import { firstName } from './logic';

const SHOW_MS = 8000;

/** Orders a push banner already announced in the foreground, so this banner doesn't repeat them. */
const announced = new Set<string>();
export const markOrderAnnounced = (orderId: string) => {
  announced.add(orderId);
};

/** Orders waiting for the vendor that were not in the last list (newest first). The first list ever alerts nothing. */
export function arrivedOrders(seen: Set<string> | null, orders: VendorOrder[]): VendorOrder[] {
  if (!seen) return [];
  return orders.filter((o) => o.status === 'placed' && !seen.has(o.id) && !announced.has(o.id)).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

/**
 * Spec §6.4: when a new order arrives while the app is open, a banner slides in at the top: "New order from Priya ·
 * ₹240 · Green Park 6:00 PM — View". It hides after 8 s. The push (PR 4) covers the app being closed.
 */
export function NewOrderAlert({ orders, onView }: { orders: VendorOrder[] | undefined; onView: (id: string) => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const seen = useRef<Set<string> | null>(null);
  const [shown, setShown] = useState<VendorOrder | null>(null);
  useEffect(() => {
    if (!orders) return;
    const fresh = arrivedOrders(seen.current, orders);
    seen.current = new Set(orders.map((o) => o.id));
    if (fresh.length) setShown(fresh[0]!);
  }, [orders]);
  useEffect(() => {
    if (!shown) return;
    const id = setTimeout(() => setShown(null), SHOW_MS);
    return () => clearTimeout(id);
  }, [shown]);
  if (!shown) return null;
  const s = en.vendorOrders;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: insets.top + t.spacing.xs, paddingHorizontal: t.spacing.screen }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLiveRegion="polite"
        onPress={() => {
          setShown(null);
          onView(shown.id);
        }}
        testID="new-order-alert"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: t.spacing.sm,
          minHeight: t.layout.vendorPrimaryHeight,
          paddingHorizontal: t.spacing.md,
          borderRadius: t.radius.card,
          backgroundColor: t.colors.snackbarBg,
          shadowColor: t.colors.shadow,
          shadowOpacity: t.elevation.raised.shadowOpacity,
          shadowRadius: t.elevation.raised.shadowRadius,
          elevation: t.elevation.raised.elevation,
        }}
      >
        <Icon icon={BellRing} color="mint" />
        <Text variant="bodySmall" weight="500" style={{ flex: 1, color: t.colors.snackbarText }} numberOfLines={2}>
          {s.newOrderBanner(firstName(shown.buyer_name), formatRupees(Number(shown.total)), shortSociety(shown.society_name), formatIstTime(shown.slot_start))}
        </Text>
        <Text variant="label" style={{ color: t.colors.snackbarAction }}>{s.view}</Text>
      </Pressable>
    </View>
  );
}
