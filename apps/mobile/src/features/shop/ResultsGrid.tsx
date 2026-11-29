import { useWindowDimensions, View } from 'react-native';
import type { ShopItem, ShopSearchItem } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState, Skeleton, Text } from '../../ui';
import { ProductGrid } from './ProductCard';
import type { ShopVendorRef } from './ShopScope';
import { en } from '../../i18n/en';

export const searchVendorRef = (i: ShopSearchItem): ShopVendorRef => ({
  vendor_id: i.vendor_id,
  display_name: i.vendor_name,
  avg_rating: i.avg_rating,
  rating_count: i.rating_count,
  delivery_available: i.delivery_available,
});

/** Content width inside the 24 dp screen gutters. */
export function useContentWidth() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  return width - t.spacing.screen * 2;
}

export function GridSkeleton({ testID = 'grid-loading' }: { testID?: string }) {
  const t = useTheme();
  const w = useContentWidth();
  const card = Math.floor((w - t.spacing.sm) / 2);
  return (
    <View testID={testID} accessibilityLabel="Loading" accessibilityRole="progressbar" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.sm }}>
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={{ width: card, gap: t.spacing.xs }}>
          <Skeleton width={card} height={card} />
          <Skeleton width="70%" height={14} />
          <Skeleton width="40%" height={14} />
        </View>
      ))}
    </View>
  );
}

/** Two-column grid across vendors (search results, category page) with loading, error and empty states. */
export function ResultsGrid({
  items,
  loading,
  error,
  onRetry,
  emptyTitle,
  emptyBody,
  countLabel = true,
}: {
  items: ShopSearchItem[] | undefined;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  emptyTitle: string;
  emptyBody?: string;
  countLabel?: boolean;
}) {
  const t = useTheme();
  const w = useContentWidth();
  if (!items && (loading || !error)) return <GridSkeleton />;
  if (!items) return <EmptyState testID="grid-error" art="error" title={en.shop.loadErrorTitle} body={en.shop.loadErrorBody} actionLabel={en.common.retry} onAction={onRetry} />;
  if (!items.length) return <EmptyState testID="grid-empty" art="noResults" title={emptyTitle} body={emptyBody} />;
  return (
    <View style={{ gap: t.spacing.sm }}>
      {countLabel ? <Text variant="caption" color="textSecondary" testID="grid-count">{en.shop.results(items.length)}</Text> : null}
      <ProductGrid testID="results-grid" items={items} width={w} vendorOf={(i: ShopItem) => searchVendorRef(i as ShopSearchItem)} />
    </View>
  );
}
