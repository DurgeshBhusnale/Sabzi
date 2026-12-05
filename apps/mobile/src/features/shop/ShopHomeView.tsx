import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Bell, ChevronDown, MapPin, Search } from 'lucide-react-native';
import { ADDRESS_LABEL_NAMES, addressLine, type Address, type ShopHome } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Button, EmptyState, Icon, Skeleton, SkeletonBlock, Text } from '../../ui';
import { CategoryTiles, DealsRail, FilterChips, HomeBanner, LiveStrip, VendorRailCard, type HomeBannerData } from './HomeParts';
import { filterVendors, toggleFilter, type ShopFilter } from './logic';
import { en } from '../../i18n/en';
import { track } from '../../lib/analytics';

// ---------------------------------------------------------------- header (spec §4.2 items 1–2)
/** Active address (label + society, tower-flat) with ▾, the bell, then the search bar. */
export function ShopHomeHeader({
  address,
  societyName,
  unread,
  onAddress,
  onBell,
  onSearch,
}: {
  address: Address | null;
  societyName?: string;
  unread: boolean;
  onAddress: () => void;
  onBell: () => void;
  onSearch: () => void;
}) {
  const t = useTheme();
  const society = address?.society_name ?? societyName;
  const title = address?.label ? ADDRESS_LABEL_NAMES[address.label] : (society ?? en.shop.addressFallback);
  const sub = address ? addressLine(address) : null;
  const subText = sub && sub !== title ? sub : null;
  return (
    <View style={{ paddingHorizontal: t.spacing.screen, paddingBottom: t.spacing.sm, gap: t.spacing.sm, backgroundColor: t.colors.bg }} testID="shop-header">
      <View style={[styles.row, { minHeight: t.layout.topAppBar, gap: t.spacing.xs }]}>
        <Pressable
          testID="address-switcher"
          accessibilityRole="button"
          accessibilityLabel={en.shop.addressA11y([title, subText].filter(Boolean).join(', '))}
          onPress={onAddress}
          style={[styles.row, styles.flex, { minHeight: t.layout.minTouch, gap: t.spacing.xs }]}
        >
          <Icon icon={MapPin} size={20} color="accent" />
          <View style={styles.flex}>
            <View style={[styles.row, { gap: t.spacing.xxs }]}>
              <Text variant="label" weight="700" numberOfLines={1} style={{ flexShrink: 1 }} testID="address-title">{title}</Text>
              <Icon icon={ChevronDown} size={16} />
            </View>
            {subText ? <Text variant="caption" weight="400" color="textSecondary" numberOfLines={1} testID="address-line">{subText}</Text> : null}
          </View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={en.nav.notifications} onPress={onBell} style={[styles.center, { minWidth: t.layout.minTouch, minHeight: t.layout.minTouch }]} testID="bell">
          <Icon icon={Bell} size={22} />
          {unread ? <View testID="unread-dot" style={[styles.dot, { backgroundColor: t.colors.error }]} /> : null}
        </Pressable>
      </View>
      <Pressable
        testID="search-bar"
        accessibilityRole="search"
        accessibilityLabel={en.shop.searchA11y}
        onPress={onSearch}
        style={[styles.row, { minHeight: t.heights.input, gap: t.spacing.xs, paddingHorizontal: t.spacing.md, borderRadius: t.radius.pill, borderWidth: 1, borderColor: t.colors.border, backgroundColor: t.colors.surface }]}
      >
        <Icon icon={Search} size={18} color="textSecondary" />
        <Text variant="body" color="textMuted" numberOfLines={1}>{en.shop.searchPlaceholder}</Text>
      </Pressable>
    </View>
  );
}

export type ShopHomeActions = {
  openVendor: (id: string) => void;
  openCategory: (id: string | null) => void;
  tellUs: () => void;
  pickAnother: () => void;
  retry: () => void;
};

/** Home body (spec §4.2 items 3–8), pure for tests: states loading, error, not served, filtered-empty, content. */
export function ShopHomeView({
  home,
  loading,
  error,
  banner,
  now,
  actions,
}: {
  home: ShopHome | undefined;
  loading: boolean;
  error: boolean;
  banner?: HomeBannerData | null;
  now?: Date;
  actions: ShopHomeActions;
}) {
  const t = useTheme();
  const [filters, setFilters] = useState<ReadonlySet<ShopFilter>>(new Set());
  const vendors = useMemo(() => filterVendors(home?.vendors ?? [], filters), [home, filters]);

  if (!home && (loading || !error)) {
    return (
      <View testID="home-loading" style={{ gap: t.spacing.lg }}>
        <View style={[styles.row, { gap: t.spacing.sm }]}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} width={72} height={72} />
          ))}
        </View>
        <SkeletonBlock kind="vendorCard" count={3} />
      </View>
    );
  }
  if (!home) {
    return <EmptyState testID="home-error" art="error" title={en.shop.loadErrorTitle} body={en.shop.loadErrorBody} actionLabel={en.common.retry} onAction={actions.retry} />;
  }
  if (!home.vendors.length) {
    // Not served yet: the existing B-03 empty-state copy and art.
    return (
      <EmptyState
        testID="home-empty"
        illustration="crate"
        title={en.buyer.noVendorsTitle}
        body={en.buyer.noVendorsBody}
        actionLabel={en.buyer.tellUs}
        onAction={actions.tellUs}
        secondaryLabel={en.buyer.pickAnother}
        onSecondary={actions.pickAnother}
      />
    );
  }

  /** Which part of Home sends people to a store: live strip, deals or the vendor rails. */
  const openFrom = (vendorId: string, section: 'live_strip' | 'deals_rail' | 'vendor_rail') => {
    track('home_vendor_opened', { vendor_id: vendorId, section });
    actions.openVendor(vendorId);
  };

  return (
    <View testID="home-view" style={{ gap: t.spacing.xl }}>
      <LiveStrip live={home.live} onOpen={(id) => openFrom(id, 'live_strip')} />
      <HomeBanner banner={banner} />
      <CategoryTiles
        categories={home.categories}
        onOpen={(id) => {
          track('home_category_opened', { category_id: id ?? 'all' });
          actions.openCategory(id);
        }}
      />
      <DealsRail deals={home.deals} onOpenVendor={(id) => openFrom(id, 'deals_rail')} />
      <View style={{ gap: t.spacing.sm }}>
        <Text variant="sectionTitle" accessibilityRole="header">{en.shop.vendorsForSociety}</Text>
        <FilterChips
          value={filters}
          onToggle={(f) => {
            track('filter_toggled', { filter: f, on: !filters.has(f), context: 'home' });
            setFilters((s) => toggleFilter(s, f));
          }}
        />
        {vendors.length ? (
          <View testID="vendor-list">
            {vendors.map((v) => (
              <VendorRailCard key={v.vendor_id} v={v} categories={home.categories} now={now} onOpen={() => openFrom(v.vendor_id, 'vendor_rail')} />
            ))}
          </View>
        ) : (
          <View style={{ gap: t.spacing.xs, paddingVertical: t.spacing.lg }} testID="no-match">
            <Text variant="label">{en.shop.noMatchTitle}</Text>
            <Text variant="bodySmall" color="textSecondary">{en.shop.noMatchBody}</Text>
            <Button label={en.shop.clearFilters} variant="secondary" fullWidth={false} onPress={() => setFilters(new Set())} testID="clear-filters" />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1, minWidth: 0 },
  center: { alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 12, right: 12, width: 8, height: 8, borderRadius: 4 },
});
