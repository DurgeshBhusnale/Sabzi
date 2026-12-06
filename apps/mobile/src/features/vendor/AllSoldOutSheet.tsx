import { router } from 'expo-router';
import { useState } from 'react';
import { BottomSheet, Button, Text } from '../../ui';
import { useInvalidateVendor, useStopsToday, vendorKeys } from './hooks';
import { skipStop, type DayMenu } from './api';
import { stopPhase } from './arrival';
import { en } from '../../i18n/en';
import { useInvalidateVendorOrders, useVendorOrders } from '../vendor-orders/hooks';
import { skipAllWarning } from '../vendor-orders/logic';
import { track } from '../../lib/analytics';

/**
 * V-10: once every item on today's menu is sold out, offer "Mark today as done" (skips the remaining stops). Moved from
 * the Sold out screen into the Menu tab (revamp spec §6.5), unchanged.
 */
export function AllSoldOutSheet({ menu }: { menu: DayMenu }) {
  const stops = useStopsToday();
  const invalidate = useInvalidateVendor();
  const orders = useVendorOrders({ refetchInterval: 120_000 });
  const invalidateOrders = useInvalidateVendorOrders();
  const [dismissed, setDismissed] = useState(false);
  const allSold = menu.lines.length > 0 && menu.lines.every((l) => l.soldOut);
  const remaining = (stops.data ?? []).filter((s) => stopPhase(s) === 'upcoming');
  const remainingFollowers = remaining.reduce((n, s) => n + s.followers, 0);
  // Skipping the remaining stops rejects their open orders: say so before the vendor taps.
  const ordersWarning = skipAllWarning(orders.data, remaining.map((s) => s.stopId));
  return (
    <BottomSheet
      visible={allSold && !dismissed}
      onClose={() => setDismissed(true)}
      title={en.vendor.everythingSold}
      testID="all-sold-sheet"
      footer={
        <>
          <Button
            size="xl"
            label={en.vendor.markDone}
            testID="mark-done"
            onPress={async () => {
              track('day_marked_done', { remaining_stops: remaining.length, remaining_followers: remainingFollowers, open_orders_warned: !!ordersWarning });
              for (const s of remaining) await skipStop(s.stopId).catch(() => undefined);
              await Promise.all([invalidate(vendorKeys.stops), invalidateOrders()]);
              setDismissed(true);
              router.navigate('/(vendor)/home');
            }}
          />
          <Button label={en.vendor.notYet} variant="tertiary" onPress={() => setDismissed(true)} />
        </>
      }
    >
      {ordersWarning ? <Text color="error" testID="done-orders-warning">{ordersWarning}</Text> : null}
      <Text color="textSecondary">{en.vendor.everythingSoldBody(remainingFollowers)}</Text>
    </BottomSheet>
  );
}
