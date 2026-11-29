import { useMemo, useState, type ReactNode } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { BadgeCheck, BellRing, Flag, Phone, Share2, Star, Truck, UserPlus } from 'lucide-react-native';
import { formatIstTime, formatTimeWindow, type Category, type ShopVendor } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Button, Chip, EmptyState, Icon, ListRow, Skeleton, SkeletonBlock, Text, TextInput, VENDOR_ART } from '../../ui';
import { publicUrl } from '../../lib/storage';
import { ProductGrid } from './ProductCard';
import { useContentWidth } from './ResultsGrid';
import { firstName, menuWeekday, nextVisitLine } from './logic';
import { en } from '../../i18n/en';

const PHOTO_HEIGHT = 180;
const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const daysText = (days: number[]) => (days.length === 7 ? en.buyer.daily : days.map((d) => DAY[d - 1]).join(' '));

export type StoreActions = {
  follow: () => void;
  call: () => void;
  share: () => void;
  seeReviews: () => void;
  report: () => void;
  goHome: () => void;
};

/**
 * Vendor store page (spec §4.5, reference `03`): header photo, identity, actions, search + category chips,
 * "Today's menu (n)" grid with ADD, then stops, reviews and Report. Pure for tests; must sit inside ShopScope.
 */
export function StoreView({
  page,
  loading,
  error,
  societyName,
  categories = [],
  actions,
  onRetry,
  topBar,
  now,
}: {
  page: ShopVendor | undefined;
  loading: boolean;
  error: boolean;
  societyName?: string;
  categories?: Category[];
  actions: StoreActions;
  onRetry: () => void;
  /** Round back button laid over the photo */
  topBar?: ReactNode;
  now?: Date;
}) {
  const t = useTheme();
  const w = useContentWidth();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string | null>(null);
  const menu = page?.available ? page.shop_menu : null;
  const allItems = useMemo(() => menu?.items ?? [], [menu]);
  const items = useMemo(() => {
    const term = q.trim().toLowerCase();
    return allItems.filter((i) => (!cat || i.category_id === cat) && (!term || i.name.toLowerCase().includes(term)));
  }, [allItems, q, cat]);
  // Vendor catalogue: daily items (today's or the last menu) and his own products at standing prices.
  const daily = useMemo(() => allItems.filter((i) => i.kind !== 'own'), [allItems]);
  const own = useMemo(() => allItems.filter((i) => i.kind === 'own'), [allItems]);
  const dailyShown = items.filter((i) => i.kind !== 'own');
  const ownShown = items.filter((i) => i.kind === 'own');
  const pad = { paddingHorizontal: t.spacing.screen };
  const bar = topBar ? <View style={[styles.topBar, { paddingHorizontal: t.spacing.md, paddingTop: t.spacing.xs }]}>{topBar}</View> : null;

  if (!page && (loading || !error)) {
    return (
      <View testID="store-loading">
        <Skeleton height={PHOTO_HEIGHT} width="100%" />
        {bar}
        <View style={[pad, { gap: t.spacing.md, paddingTop: t.spacing.md }]}>
          <Skeleton width="60%" height={28} />
          <Skeleton width="40%" height={14} />
          <SkeletonBlock kind="menuRow" count={4} />
        </View>
      </View>
    );
  }
  if (!page) {
    return (
      <View style={[pad, { paddingTop: t.spacing.huge * 2 }]}>
        {bar}
        <EmptyState testID="store-error" art="error" title={en.shop.loadErrorTitle} body={en.shop.loadErrorBody} actionLabel={en.common.retry} onAction={onRetry} />
      </View>
    );
  }
  if (!page.available) {
    return (
      <View style={[pad, { paddingTop: t.spacing.huge * 2 }]}>
        {bar}
        <EmptyState illustration="store" title={en.buyer.unavailableTitle} body={societyName ? en.buyer.unavailableBody(societyName) : undefined} actionLabel={en.common.goHome} onAction={actions.goHome} testID="vendor-unavailable" />
      </View>
    );
  }

  const v = page.vendor;
  const first = firstName(v.display_name);
  const following = page.following.length > 0;
  const photo = publicUrl('stock-photos', menu?.stock_photo_path) ?? publicUrl('vendor-photos', v.photo_path);
  const visit = nextVisitLine({ today: page.today, next_visit: page.next_visit }, now);
  const avg = Number(v.avg_rating);
  const storeCats = categories.filter((c) => allItems.some((i) => i.category_id === c.id));
  // "Not taking orders today" blocks today's visits only; checkout offers his later visits.
  const canOrder = page.serves_society;
  const ref = { vendor_id: v.id, display_name: v.display_name, avg_rating: v.avg_rating, rating_count: v.rating_count, delivery_available: v.delivery_available };

  return (
    <View testID="vendor-page">
      {photo ? (
        <Image source={{ uri: photo }} style={{ width: '100%', height: PHOTO_HEIGHT, backgroundColor: t.colors.surface2 }} testID="store-photo" />
      ) : (
        <View style={{ height: PHOTO_HEIGHT, backgroundColor: t.colors.artPanel, alignItems: 'center', justifyContent: 'center' }} testID="store-art">
          <Image source={VENDOR_ART.basket} resizeMode="contain" style={{ height: PHOTO_HEIGHT - t.spacing.xl, width: PHOTO_HEIGHT * 1.5 }} />
        </View>
      )}
      {bar}

      <View style={[pad, { gap: t.spacing.lg, paddingTop: t.spacing.md }]}>
        {/* identity */}
        <View style={{ gap: t.spacing.xxs }}>
          <View style={[styles.row, { gap: t.spacing.sm, alignItems: 'flex-start' }]}>
            <Text variant="h1" accessibilityRole="header" style={styles.flex}>{v.display_name}</Text>
            <View
              testID="rating-badge"
              style={[styles.row, { gap: t.spacing.xxs, backgroundColor: v.rating_count > 0 ? t.colors.primary : t.colors.primaryTint, borderRadius: t.radius.button, paddingHorizontal: t.spacing.xs, paddingVertical: t.spacing.xxs, marginTop: t.spacing.xxs }]}
            >
              {v.rating_count > 0 ? <Icon icon={Star} size={12} color="onPrimary" filled /> : null}
              <Text variant="caption" color={v.rating_count > 0 ? 'onPrimary' : 'onPrimaryTint'}>
                {v.rating_count > 0 ? `${avg.toFixed(1)} · ${v.rating_count}` : en.shop.newVendor}
              </Text>
            </View>
          </View>
          <Text variant="bodySmall" color={visit.tone === 'live' ? 'accent' : 'textSecondary'} testID="store-visit">
            {societyName ? en.shop.nextVisitAt(visit.text, societyName) : visit.text}
          </Text>
          <View style={[styles.row, { gap: t.spacing.sm, flexWrap: 'wrap' }]}>
            <View style={[styles.row, { gap: t.spacing.xxs }]}>
              <Icon icon={BadgeCheck} size={16} color="accent" />
              <Text variant="caption" color="accent">{en.shop.tagVerified}</Text>
            </View>
            {v.delivery_available ? (
              <View style={[styles.row, { gap: t.spacing.xxs }]} testID="store-delivers">
                <Icon icon={Truck} size={16} color="accent" />
                <Text variant="caption" color="accent">{en.shop.tagDeliversHome}</Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* actions */}
        <View style={[styles.row, { gap: t.spacing.xs }]}>
          <View style={styles.flex}>
            <Button label={following ? en.buyer.following : en.buyer.follow} icon={following ? BellRing : UserPlus} variant="secondary" onPress={actions.follow} testID="follow-button" />
          </View>
          {v.allow_calls ? (
            <View style={styles.flex}>
              <Button label={en.buyer.call} icon={Phone} variant="secondary" onPress={actions.call} testID="call-button" />
            </View>
          ) : null}
          <View style={styles.flex}>
            <Button label={en.shop.share} icon={Share2} variant="secondary" onPress={actions.share} testID="share-button" />
          </View>
        </View>

        {page.serves_society && page.orders_paused ? (
          <View testID="orders-paused" style={{ backgroundColor: t.colors.dealAmberTint, borderRadius: t.radius.button, padding: t.spacing.md, gap: t.spacing.xxs }}>
            <Text variant="label" color="dealAmberText">{en.shop.ordersPausedTitle(first)}</Text>
            <Text variant="caption" weight="400" color="dealAmberText">{en.shop.ordersPausedBody}</Text>
          </View>
        ) : null}

        {!page.serves_society ? (
          <View testID="not-serving" style={{ backgroundColor: t.colors.dealAmberTint, borderRadius: t.radius.button, padding: t.spacing.md, gap: t.spacing.xxs }}>
            <Text variant="label" color="dealAmberText">{en.shop.notServingTitle(societyName ?? '')}</Text>
            <Text variant="caption" weight="400" color="dealAmberText">{en.shop.notServingBody}</Text>
          </View>
        ) : null}

        {/* menu */}
        {!menu || !allItems.length ? (
          <View testID="no-menu" style={{ gap: t.spacing.xxs }}>
            <Text variant="sectionTitle">{en.shop.noMenuYet}</Text>
            <Text variant="bodySmall" color="textSecondary">{en.shop.noMenuBody(first)}</Text>
          </View>
        ) : (
          <View style={{ gap: t.spacing.sm }} testID="menu-section">
            <TextInput kind="search" placeholder={en.shop.searchInStore(first)} value={q} onChangeText={setQ} testID="store-search" />
            {storeCats.length > 1 ? (
              <View style={[styles.row, { flexWrap: 'wrap', gap: t.spacing.xs }]} testID="store-categories">
                <Chip label={en.shop.all} selected={!cat} onPress={() => setCat(null)} testID="store-cat-all" />
                {storeCats.map((c) => (
                  <Chip key={c.id} label={c.name} selected={cat === c.id} onPress={() => setCat(cat === c.id ? null : c.id)} testID={`store-cat-${c.id}`} />
                ))}
              </View>
            ) : null}
            {daily.length ? (
              <View style={{ gap: t.spacing.sm }} testID="daily-section">
                <View style={{ gap: 2 }}>
                  <Text variant="sectionTitle" accessibilityRole="header">{en.shop.todaysMenu(daily.length)}</Text>
                  {menu.updated_at ? (
                    <Text variant="caption" weight="400" color={menu.is_today ? 'textSecondary' : 'dealAmberText'} testID="menu-meta">
                      {menu.is_today || !menu.date ? en.shop.updatedAt(formatIstTime(menu.updated_at)) : `${en.shop.pricesFrom(menuWeekday(menu.date))} · ${en.shop.updatedAt(formatIstTime(menu.updated_at))}`}
                    </Text>
                  ) : null}
                </View>
                {dailyShown.length ? (
                  <ProductGrid testID="store-grid" items={dailyShown} width={w} vendorOf={() => ref} showVendor={false} disabled={!canOrder} />
                ) : (
                  <Text variant="bodySmall" color="textSecondary" testID="no-items-match">{en.shop.noItemsMatch}</Text>
                )}
              </View>
            ) : null}
            {own.length ? (
              <View style={{ gap: t.spacing.sm }} testID="own-section">
                <View style={{ gap: 2 }}>
                  <Text variant="sectionTitle" accessibilityRole="header">{en.shop.ownProducts(first, own.length)}</Text>
                  <Text variant="caption" weight="400" color="textSecondary">{en.shop.ownProductsSub}</Text>
                </View>
                {ownShown.length ? (
                  <ProductGrid testID="store-own-grid" items={ownShown} width={w} vendorOf={() => ref} showVendor={false} disabled={!canOrder} />
                ) : (
                  <Text variant="bodySmall" color="textSecondary" testID="no-own-match">{en.shop.noItemsMatch}</Text>
                )}
              </View>
            ) : null}
          </View>
        )}

        {/* stops */}
        {page.stops.length ? (
          <View testID="store-stops">
            <Text variant="sectionTitle" accessibilityRole="header">{en.shop.stopsAndTimes}</Text>
            {page.stops.map((s, i) => (
              <ListRow
                key={s.stop_id}
                title={`${s.society_name} · ${s.gate_name}`}
                subtitle={s.skipped_today ? en.vendor.notGoingToday : `${daysText(s.days_of_week)} · ${formatTimeWindow(s.window_start, s.window_end)}`}
                subtitleColor={s.skipped_today ? 'error' : 'textSecondary'}
                last={i === page.stops.length - 1}
              />
            ))}
          </View>
        ) : null}

        {/* reviews */}
        <View style={{ gap: t.spacing.xs }} testID="store-reviews">
          <Text variant="sectionTitle" accessibilityRole="header">{en.shop.reviews}</Text>
          {v.rating_count > 0 ? (
            <>
              <View style={[styles.row, { gap: t.spacing.xs }]}>
                <Text variant="cardTitle">{avg.toFixed(1)}</Text>
                <Icon icon={Star} size={16} color="star" filled />
                <Text variant="caption" weight="400" color="textSecondary">{en.buyer.ratingsCount(v.rating_count)}</Text>
              </View>
              <Button label={en.shop.seeReviews} variant="tertiary" fullWidth={false} onPress={actions.seeReviews} testID="see-reviews" />
            </>
          ) : (
            <Text variant="bodySmall" color="textSecondary">{en.shop.noReviews}</Text>
          )}
        </View>

        <Button label={en.shop.report} icon={Flag} variant="tertiary" fullWidth={false} onPress={actions.report} testID="report-link" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1, minWidth: 0 },
  topBar: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-between' },
});
