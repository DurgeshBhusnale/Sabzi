import { View } from 'react-native';
import { formatQty, type OrderSummary } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Avatar, Banner, Button, Card, StatusPill, Text } from '../../ui';
import type { CardNotice } from './useReorder';
import { publicUrl } from '../../lib/storage';
import { en } from '../../i18n/en';
import { cardActions, money, orderChipLabel, orderPill, payable, visitLabel, type CardAction } from './orderView';

const MAX_LINES = 3;

export type OrderCardHandlers = {
  onOpen: (o: OrderSummary) => void;
  onCancel: (o: OrderSummary) => void;
  onReorder: (o: OrderSummary) => void;
  onRate: (o: OrderSummary) => void;
};

/** Quantity chip + item name, one row per line ("500 g  Tomato"). */
export function OrderLineRow({ qty, name, testID }: { qty: string; name: string; testID?: string }) {
  const t = useTheme();
  return (
    <View testID={testID} style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.xs }}>
      <View style={{ backgroundColor: t.colors.surface2, borderRadius: t.radius.tile, paddingHorizontal: t.spacing.xs, paddingVertical: t.spacing.xxs / 2 }}>
        <Text variant="caption" weight="600" color="textSecondary">{qty}</Text>
      </View>
      <Text variant="bodySmall" numberOfLines={1} style={{ flex: 1 }}>{name}</Text>
    </View>
  );
}

/**
 * Orders tab card (ref 07): vendor photo, name and society, status chip, items, visit time, total, and the
 * actions for the order's state (spec §4.10).
 */
export function OrderCard({
  order: o,
  canRate = false,
  busy = null,
  now = new Date(),
  compact = false,
  handlers,
  notice = null,
}: {
  order: OrderSummary;
  /** Profile "Recent orders": only Reorder / Rate on the card; the rest lives on the order screen */
  compact?: boolean;
  canRate?: boolean;
  /** action in flight for this card (spinner on that button) */
  busy?: CardAction | null;
  now?: Date;
  handlers: OrderCardHandlers;
  /** Answer to a tap on this card (reorder, cancel), shown right under its buttons. */
  notice?: CardNotice | null;
}) {
  const t = useTheme();
  const label = orderChipLabel(o);
  const actions = cardActions(o, { canRate, now }).filter((a) => !compact || a === 'reorder' || a === 'rate');
  const shown = o.lines.slice(0, MAX_LINES);
  const extra = o.lines.length - shown.length;
  const button = (a: CardAction) => {
    const common = { fullWidth: false, testID: `order-${a}-${o.id}`, loading: busy === a, style: { flexGrow: 1 } } as const;
    switch (a) {
      case 'cancel':
        return <Button key={a} {...common} label={en.account.orders.cancel} variant="destructive" onPress={() => handlers.onCancel(o)} />;
      case 'review':
        return <Button key={a} {...common} label={en.account.orders.review} onPress={() => handlers.onOpen(o)} />;
      case 'reorder':
        return <Button key={a} {...common} label={en.account.orders.reorder} variant="secondary" onPress={() => handlers.onReorder(o)} />;
      case 'rate':
        return <Button key={a} {...common} label={en.account.orders.rate} variant="tertiary" onPress={() => handlers.onRate(o)} />;
    }
  };
  return (
    <Card onPress={() => handlers.onOpen(o)} testID={`order-card-${o.id}`} accessibilityLabel={en.account.orders.open(o.vendor_name, label)} style={{ gap: t.spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
        <Avatar name={o.vendor_name} uri={publicUrl('vendor-photos', o.vendor_photo_path)} size={44} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="label" weight="600" numberOfLines={1}>{o.vendor_name}</Text>
          <Text variant="caption" weight="400" color="textSecondary" numberOfLines={1}>{o.society_name}</Text>
        </View>
        <StatusPill status={orderPill(o.status)} label={label} />
      </View>
      <View style={{ gap: t.spacing.xxs }}>
        {shown.map((l) => (
          <OrderLineRow key={l.item_id} qty={formatQty(Number(l.qty), l.unit)} name={l.name} testID={`order-line-${o.id}-${l.item_id}`} />
        ))}
        {extra > 0 ? <Text variant="caption" color="textSecondary">{en.account.orders.more(extra)}</Text> : null}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm, borderTopWidth: t.layout.cardBorderWidth, borderTopColor: t.colors.divider, paddingTop: t.spacing.sm }}>
        <Text variant="caption" weight="400" color="textSecondary" style={{ flex: 1 }} numberOfLines={1}>{visitLabel(o, now)}</Text>
        <Text variant="label" weight="600">{`${en.account.orders.total} ${money(payable(o))}`}</Text>
      </View>
      {actions.length ? <View style={{ flexDirection: 'row', gap: t.spacing.xs }}>{actions.map(button)}</View> : null}
      {notice ? <Banner kind={notice.kind} message={notice.message} actionLabel={notice.actionLabel} onAction={notice.onAction} reveal testID={`order-notice-${o.id}`} /> : null}
    </Card>
  );
}
