import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { X } from 'lucide-react-native';
import { formatAmount, UNIT_LABELS, type ShopItem } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { BottomSheet, IconCircleButton, PriceText, Text } from '../../ui';
import { AddControl } from './AddControl';
import { CartBar } from './CartBar';
import { DealLine, ProductCard, RatingLine } from './ProductCard';
import { ProductImage } from './ProductImage';
import { useShopScope, type ShopVendorRef } from './ShopScope';
import { useCategories, useShopVendor } from './hooks';
import { firstName } from './logic';
import { en } from '../../i18n/en';

const RAIL_CARD = 120;

/** Spec §4.6 (`04`): big picture, name, vendor, ★, price (+ deal), category, description, ADD, "More from …". */
export function ItemSheet({
  item,
  vendor,
  disabled,
  onClose,
  onViewCart,
}: {
  item: ShopItem;
  vendor: ShopVendorRef;
  disabled: boolean;
  onClose: () => void;
  onViewCart?: () => void;
}) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const scope = useShopScope();
  const cats = useCategories();
  const store = useShopVendor(vendor.vendor_id, scope.societyId);
  const qty = scope.qtyOf(vendor.vendor_id, item.item_id);
  const category = cats.data?.find((c) => c.id === item.category_id)?.name;
  const more = store.data?.available ? (store.data.shop_menu?.items ?? []).filter((i) => i.item_id !== item.item_id).slice(0, 10) : [];
  const price = Number(item.price);
  const imgSize = Math.min(width - t.spacing.screen * 2, 280);

  return (
    <BottomSheet visible onClose={onClose} testID="item-sheet" footer={<CartBar onPress={onViewCart} />}>
      <View style={styles.closeRow}>
        <IconCircleButton icon={X} label={en.shop.close} onPress={onClose} testID="item-sheet-close" />
      </View>
      <View style={{ alignItems: 'center' }}>
        <ProductImage name={item.name} path={item.image_path} size={imgSize} muted={item.sold_out} />
      </View>
      <View style={{ gap: t.spacing.xxs }}>
        <Text variant="cardTitle" accessibilityRole="header">{item.name}</Text>
        <Text variant="bodySmall" color="textSecondary">{en.shop.by(vendor.display_name)}</Text>
        <RatingLine avg={vendor.avg_rating} count={vendor.rating_count} />
      </View>
      <View style={[styles.row, { justifyContent: 'space-between', gap: t.spacing.sm }]}>
        <View style={{ gap: t.spacing.xxs, flexShrink: 1 }}>
          <PriceText amount={formatAmount(price)} unit={UNIT_LABELS[item.unit]} />
          {item.sold_out ? <Text variant="caption" color="textSecondary" testID="item-sheet-soldout">{en.shop.soldOutToday}</Text> : null}
        </View>
        <View style={{ width: 148 }}>
          <AddControl
            testID="item-sheet"
            name={item.name}
            unit={item.unit}
            qty={qty}
            disabled={disabled}
            onAdd={() => scope.add(vendor, item)}
            onStep={(dir) => scope.step(vendor.vendor_id, item, dir)}
          />
        </View>
      </View>
      {item.deal_price != null ? <DealLine price={price} deal={Number(item.deal_price)} unit={item.unit} /> : null}
      {category ? <Text variant="caption" color="textSecondary" testID="item-sheet-category">{category}</Text> : null}
      {item.description ? <Text variant="body">{item.description}</Text> : null}
      {more.length ? (
        <View style={{ gap: t.spacing.sm }} testID="item-sheet-more">
          <Text variant="sectionTitle">{en.shop.moreFrom(firstName(vendor.display_name))}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.spacing.sm }}>
            {more.map((i) => (
              <ProductCard key={i.item_id} item={i} vendor={vendor} width={RAIL_CARD} showVendor={false} disabled={disabled} round />
            ))}
          </ScrollView>
        </View>
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  closeRow: { alignItems: 'flex-end' },
});
