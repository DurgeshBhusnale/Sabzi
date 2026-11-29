import { Image, Pressable, ScrollView, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import { BadgeCheck, ChevronRight, Radio, Truck } from 'lucide-react-native';
import { formatAmount, UNIT_LABELS, type Category, type ShopDealItem, type ShopHome, type VendorRail } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Avatar, Chip, Icon, ItemArt, Text, VENDOR_ART } from '../../ui';
import { publicUrl } from '../../lib/storage';
import { ProductCard } from './ProductCard';
import { ProductImage } from './ProductImage';
import { CATEGORY_FALLBACK_ART, nextVisitLine, SHOP_FILTER_LABELS, SHOP_FILTERS, type ShopFilter } from './logic';
import { en } from '../../i18n/en';

const TILE = 72;
const RAIL_CARD = 132;
const DEAL_CARD = 148;

// ---------------------------------------------------------------- live strip (spec §4.2 item 3)
export function LiveStrip({ live, onOpen }: { live: ShopHome['live']; onOpen: (vendorId: string) => void }) {
  const t = useTheme();
  if (!live.length) return null;
  return (
    <View style={{ gap: t.spacing.xs }} testID="live-strip">
      {live.map((l) => {
        const text = (l.status === 'leaving_soon' ? en.shop.liveLeavingSoon : en.shop.liveAtGate)(l.display_name, l.gate_name);
        return (
          <Pressable
            key={l.vendor_id}
            testID={`live-${l.vendor_id}`}
            accessibilityRole="button"
            accessibilityLabel={`${text}. ${en.shop.liveView}`}
            onPress={() => onOpen(l.vendor_id)}
            style={({ pressed }) => [
              styles.row,
              {
                minHeight: t.layout.minTouch + t.spacing.xs,
                gap: t.spacing.sm,
                paddingHorizontal: t.spacing.md,
                borderRadius: t.radius.card,
                borderLeftWidth: 3,
                borderLeftColor: t.colors.liveEdge,
                backgroundColor: pressed ? t.colors.primaryTintStrong : t.colors.primaryTint,
              },
            ]}
          >
            <Icon icon={Radio} size={18} color="accent" />
            <Text variant="label" color="onPrimaryTint" style={styles.flex} numberOfLines={2}>{text}</Text>
            <Text variant="button" color="accent">{en.shop.liveView}</Text>
            <Icon icon={ChevronRight} size={16} color="accent" />
          </Pressable>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------- banner slot (spec §4.2 item 4)
export type HomeBannerData = { image: ImageSourcePropType; label: string; onPress?: () => void };

/** Reserved for future deal drops / ads. Renders nothing without a banner (no placeholder art). */
export function HomeBanner({ banner }: { banner?: HomeBannerData | null }) {
  const t = useTheme();
  if (!banner) return null;
  return (
    <Pressable testID="home-banner" accessibilityRole="button" accessibilityLabel={banner.label} onPress={banner.onPress}>
      <Image source={banner.image} resizeMode="cover" style={{ width: '100%', aspectRatio: 2, borderRadius: t.radius.card }} />
    </Pressable>
  );
}

// ---------------------------------------------------------------- category tiles (spec §4.2 item 5)
function CategoryArt({ category, size }: { category: Category | null; size: number }) {
  const t = useTheme();
  if (!category) {
    return <Image source={VENDOR_ART.basket} resizeMode="contain" style={{ width: size, height: size, borderRadius: t.radius.tile }} />;
  }
  if (category.image_path) return <ProductImage name={category.name} path={category.image_path} size={size} />;
  return <ItemArt name={CATEGORY_FALLBACK_ART[category.slug] ?? category.name} size={size} />;
}

export function CategoryTile({ category, onPress, width = TILE }: { category: Category | null; onPress: () => void; width?: number }) {
  const t = useTheme();
  const name = category?.name ?? en.shop.all;
  return (
    <Pressable
      testID={`category-${category?.id ?? 'all'}`}
      accessibilityRole="button"
      accessibilityLabel={name}
      onPress={onPress}
      style={({ pressed }) => ({ width, alignItems: 'center', gap: t.spacing.xxs, opacity: pressed ? 0.8 : 1 })}
    >
      <CategoryArt category={category} size={Math.min(width, TILE)} />
      <Text variant="caption" align="center" numberOfLines={2}>{name}</Text>
    </Pressable>
  );
}

/** Horizontal row: All + each category. */
export function CategoryTiles({ categories, onOpen }: { categories: Category[]; onOpen: (id: string | null) => void }) {
  const t = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.spacing.sm }} testID="category-tiles">
      <CategoryTile category={null} onPress={() => onOpen(null)} />
      {categories.map((c) => (
        <CategoryTile key={c.id} category={c} onPress={() => onOpen(c.id)} />
      ))}
    </ScrollView>
  );
}

// ---------------------------------------------------------------- filter chips (spec §4.2 item 7)
export function FilterChips({ value, onToggle }: { value: ReadonlySet<ShopFilter>; onToggle: (f: ShopFilter) => void }) {
  const t = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.spacing.xs }} testID="filter-chips">
      {SHOP_FILTERS.map((f) => (
        <Chip key={f} label={SHOP_FILTER_LABELS[f]} selected={value.has(f)} onPress={() => onToggle(f)} testID={`filter-${f}`} />
      ))}
    </ScrollView>
  );
}

// ---------------------------------------------------------------- evening deals rail (spec §4.2 item 6, §5.7)
/** Display-only: no ADD. Tapping a deal opens the vendor's page. */
export function DealsRail({ deals, onOpenVendor }: { deals: ShopDealItem[]; onOpenVendor: (vendorId: string) => void }) {
  const t = useTheme();
  if (!deals.length) return null;
  return (
    <View style={{ gap: t.spacing.sectionHeaderGap }} testID="deals-rail">
      <View style={{ gap: 2 }}>
        <Text variant="sectionTitle" accessibilityRole="header">{en.shop.eveningDeals}</Text>
        <Text variant="caption" weight="400" color="textSecondary">{en.shop.atTheGateThisEvening}</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.spacing.sm }}>
        {deals.map((d) => {
          const price = Number(d.price);
          const deal = Number(d.deal_price ?? d.price);
          return (
            <Pressable
              key={`${d.vendor_id}-${d.item_id}`}
              testID={`deal-${d.vendor_id}-${d.item_id}`}
              accessibilityRole="button"
              accessibilityLabel={en.shop.dealA11y(d.name, d.vendor_name, formatAmount(price), formatAmount(deal))}
              onPress={() => onOpenVendor(d.vendor_id)}
              style={({ pressed }) => ({ width: DEAL_CARD, gap: t.spacing.xxs, opacity: pressed ? 0.85 : 1 })}
            >
              <ProductImage name={d.name} path={d.image_path} size={DEAL_CARD} />
              <Text variant="label" numberOfLines={1}>{d.name}</Text>
              <Text variant="caption" weight="400" color="textSecondary" numberOfLines={1}>{en.shop.by(d.vendor_name)}</Text>
              <Text variant="price" color="dealAmberText">
                <Text variant="caption" weight="400" color="textMuted" strike>{formatAmount(price)}</Text>
                {` ${formatAmount(deal)}`}
                <Text variant="caption" weight="400" color="textSecondary">{` / ${UNIT_LABELS[d.unit]}`}</Text>
              </Text>
              <Text variant="tiny" color="dealAmberText">{en.shop.atTheGateThisEvening}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

// ---------------------------------------------------------------- vendor card with rail (spec §4.2 item 8)
export function VendorRailCard({ v, categories, onOpen, now }: { v: VendorRail; categories: Category[]; onOpen: () => void; now?: Date }) {
  const t = useTheme();
  const visit = nextVisitLine(v, now);
  const cats = v.category_ids.map((id) => categories.find((c) => c.id === id)?.name).filter(Boolean).join(', ');
  const items = v.menu?.items ?? [];
  const rating = v.rating_count > 0 ? `${Number(v.avg_rating).toFixed(1)} ★` : en.shop.newVendor;
  const ref = { vendor_id: v.vendor_id, display_name: v.display_name, avg_rating: v.avg_rating, rating_count: v.rating_count, delivery_available: v.delivery_available };
  return (
    <View testID={`vendor-rail-${v.vendor_id}`} style={{ gap: t.spacing.sm, paddingVertical: t.spacing.md, borderTopWidth: 1, borderTopColor: t.colors.divider }}>
      <Pressable accessibilityRole="button" accessibilityLabel={en.shop.viewStore(v.display_name)} onPress={onOpen} style={[styles.row, { gap: t.spacing.sm, minHeight: t.layout.minTouch }]} testID={`vendor-open-${v.vendor_id}`}>
        <Avatar name={v.display_name} uri={publicUrl('vendor-photos', v.photo_path)} size={44} />
        <View style={[styles.flex, { gap: 2 }]}>
          <View style={[styles.row, { gap: t.spacing.xs, flexWrap: 'wrap' }]}>
            <View style={[styles.row, { gap: 2 }]}>
              <Icon icon={BadgeCheck} size={14} color="accent" />
              <Text variant="tiny" color="accent">{en.shop.tagVerified}</Text>
            </View>
            {v.delivery_available ? (
              <View style={[styles.row, { gap: 2 }]} testID={`delivers-${v.vendor_id}`}>
                <Icon icon={Truck} size={14} color="accent" />
                <Text variant="tiny" color="accent">{en.shop.tagDeliversHome}</Text>
              </View>
            ) : null}
          </View>
          <Text variant="cardTitle" numberOfLines={1}>{v.display_name}</Text>
          <Text variant="caption" color={visit.tone === 'live' ? 'accent' : visit.tone === 'muted' ? 'textMuted' : 'textSecondary'} testID={`visit-${v.vendor_id}`}>
            {`${rating} · ${visit.text}`}
          </Text>
          {cats ? <Text variant="caption" weight="400" color="textSecondary" numberOfLines={1}>{cats}</Text> : null}
          {v.orders_paused ? <Text variant="caption" color="dealAmberText" testID={`paused-${v.vendor_id}`}>{en.shop.ordersPausedShort}</Text> : null}
        </View>
        <Icon icon={ChevronRight} size={20} color="textSecondary" />
      </Pressable>
      {items.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.spacing.sm }} testID={`rail-${v.vendor_id}`}>
          {items.map((i) => (
            <ProductCard key={i.item_id} item={i} vendor={ref} width={RAIL_CARD} showVendor={false} disabled={!!v.orders_paused} round />
          ))}
        </ScrollView>
      ) : (
        <Text variant="bodySmall" color="textSecondary" testID={`no-menu-${v.vendor_id}`}>{en.shop.noMenuYet}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center' }, flex: { flex: 1, minWidth: 0 } });
