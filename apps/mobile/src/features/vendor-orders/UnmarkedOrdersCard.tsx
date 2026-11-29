import { View } from 'react-native';
import type { VendorOrder } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Button, Card, RequestStatusBlock } from '../../ui';
import { en } from '../../i18n/en';
import { toAnswerCount, unmarkedCount } from './logic';

const s = en.vendorOrders;

/** V-04 reminder: "3 orders not marked yet" → Orders, Confirmed. Renders nothing when all are marked. */
export function UnmarkedOrdersCard({ orders, now = new Date(), onOpen }: { orders: VendorOrder[] | undefined; now?: Date; onOpen: () => void }) {
  const t = useTheme();
  const n = orders ? unmarkedCount(orders, now) : 0;
  if (!n) return null;
  return (
    <Card tint="amber" style={{ gap: t.spacing.sm }} testID="unmarked-orders">
      <RequestStatusBlock tone="action" headline={s.todayUnmarked(n)} detail={s.todayUnmarkedBody} />
      <View>
        <Button size="xl" label={s.todayUnmarkedCta} onPress={onOpen} testID="unmarked-orders-open" />
      </View>
    </Card>
  );
}

/** Number of new orders the vendor has to answer (Today next action, tab badge). */
export const newOrderCount = (orders: VendorOrder[] | undefined, now: Date = new Date()) => (orders ? toAnswerCount(orders, now) : 0);
