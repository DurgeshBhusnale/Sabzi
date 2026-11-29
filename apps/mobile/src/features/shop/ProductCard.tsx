import { Pressable, StyleSheet, View } from 'react-native';
import { Star } from 'lucide-react-native';
import { formatAmount, UNIT_LABELS, type ShopItem } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Icon, PriceText, Text } from '../../ui';
import { AddControl } from './AddControl';
import { ProductImage } from './ProductImage';
import { useShopScope, type ShopVendorRef } from './ShopScope';
import { ratingShort } from './logic';
import { en } from '../../i18n/en';

/**
 * Evening deal (spec §5.7): display-only. Struck regular price → deal price, "At the gate this evening".
 * Orders always use the regular price, so this never sits on the ADD control.
 */
export function DealLine({ price, deal, unit, testID }: { price: number; deal: number; unit: ShopItem['unit']; testID?: string }) {
  const t = useTheme();
  return (
    <View testID={testID} style={{ alignSelf: 'flex-start', backgroundColor: t.colors.dealAmberTint, borderRadius: t.radius.input, paddingHorizontal: t.spacing.xs, paddingVertical: t.spacing.xxs }}>
      <Text variant="caption" color="dealAmberText">
        <Text variant="caption" weight="400" color="dealAmberText" strike>{formatAmount(price)}</Text>
        {` ${formatAmount(deal)} / ${UNIT_LABELS[unit]}`}
      </Text>
      <Text variant="tiny" color="dealAmberText">{en.shop.atTheGateThisEvening}</Text>
    </View>
  );
}

export function RatingLine({ avg, count }: { avg: number; count: number }) {
  const t = useTheme();
  return (
    <View style={[styles.row, { gap: t.spacing.xxs }]}>
      {count > 0 ? <Icon icon={Star} size={12} color="star" filled /> : null}
      <Text variant="caption" color="textSecondary">{count > 0 ? Number(avg).toFixed(1) : ratingShort(avg, count)}</Text>
    </View>
  );
}

/**
 * Spec §4.3 product card: picture, name, "by vendor" (hidden on his own page), ★ vendor rating, `₹40 / kg`,
 * evening deal line, "Sold out today" (still addable: checkout keeps today's visit closed), ADD → stepper.
 */
export function ProductCard({
  item,
  vendor,
  width,
  showVendor = true,
  disabled = false,
  round = false,
}: {
  item: ShopItem;
  vendor: ShopVendorRef;
  width: number;
  showVendor?: boolean;
  /** The vendor does not visit the buyer's society: no ADD (spec §4.5) */
  disabled?: boolean;
  /** Home rails use the round ⊕ */
  round?: boolean;
}) {
  const t = useTheme();
  const scope = useShopScope();
  const qty = scope.qtyOf(vendor.vendor_id, item.item_id);
  const id = `product-${vendor.vendor_id}-${item.item_id}`;
  const price = Number(item.price);
  const a11y = [item.name, showVendor ? en.shop.by(vendor.display_name) : null, `${formatAmount(price)} / ${UNIT_LABELS[item.unit]}`, item.sold_out ? en.shop.soldOutToday : null]
    .filter(Boolean)
    .join(', ');

  const control = (
    <AddControl
      testID={id}
      name={item.name}
      unit={item.unit}
      qty={qty}
      round={round}
      disabled={disabled}
      onAdd={() => scope.add(vendor, item)}
      onStep={(dir) => scope.step(vendor.vendor_id, item, dir)}
    />
  );

  return (
    <View testID={id} style={{ width, gap: t.spacing.xs }}>
      <Pressable accessibilityRole="button" accessibilityLabel={a11y} onPress={() => scope.openItem(item, vendor, { disabled })} style={{ gap: t.spacing.xxs }} testID={`${id}-open`}>
        <View>
          <ProductImage name={item.name} path={item.image_path} size={width} muted={item.sold_out} />
          {item.sold_out ? (
            <View testID={`${id}-soldout`} style={[styles.badge, { left: t.spacing.xs, bottom: t.spacing.xs, backgroundColor: t.colors.surface, borderRadius: t.radius.pill, paddingHorizontal: t.spacing.xs, paddingVertical: 2 }]}>
              <Text variant="tiny" color="textSecondary">{en.shop.soldOutToday}</Text>
            </View>
          ) : null}
        </View>
        <Text variant="label" numberOfLines={2} color={item.sold_out ? 'textSecondary' : 'textPrimary'}>{item.name}</Text>
        {showVendor ? <Text variant="caption" weight="400" color="textSecondary" numberOfLines={1}>{en.shop.by(vendor.display_name)}</Text> : null}
        <RatingLine avg={vendor.avg_rating} count={vendor.rating_count} />
      </Pressable>
      {round ? (
        <View style={[styles.row, { justifyContent: 'space-between', gap: t.spacing.xs }]}>
          <View style={{ flexShrink: 1 }}>
            <PriceText amount={formatAmount(price)} unit={UNIT_LABELS[item.unit]} />
          </View>
          {qty > 0 ? null : control}
        </View>
      ) : (
        <PriceText amount={formatAmount(price)} unit={UNIT_LABELS[item.unit]} />
      )}
      {item.deal_price != null ? <DealLine price={price} deal={Number(item.deal_price)} unit={item.unit} testID={`${id}-deal`} /> : null}
      {round && qty <= 0 ? null : control}
    </View>
  );
}

/** Two-column product grid (vendor page, category page, search results). */
export function ProductGrid({
  items,
  width,
  vendorOf,
  showVendor = true,
  disabled = false,
  testID,
}: {
  items: ShopItem[];
  /** full content width; each card is half minus the gap */
  width: number;
  vendorOf: (i: ShopItem) => ShopVendorRef;
  showVendor?: boolean;
  disabled?: boolean;
  testID?: string;
}) {
  const t = useTheme();
  const gap = t.spacing.sm;
  const cardW = Math.floor((width - gap) / 2);
  return (
    <View testID={testID} style={[styles.row, { flexWrap: 'wrap', columnGap: gap, rowGap: t.spacing.lg, alignItems: 'flex-start' }]}>
      {items.map((i) => {
        const v = vendorOf(i);
        return <ProductCard key={`${v.vendor_id}-${i.item_id}`} item={i} vendor={v} width={cardW} showVendor={showVendor} disabled={disabled} />;
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  badge: { position: 'absolute' },
});
