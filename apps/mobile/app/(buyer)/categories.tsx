import { router } from 'expo-router';
import { View } from 'react-native';
import { useTheme } from '../../src/theme/ThemeProvider';
import { EmptyState, Screen, Skeleton, TopAppBar } from '../../src/ui';
import { NetworkBanner } from '../../src/features/system/NetworkBanner';
import { useCategories, useShopSociety } from '../../src/features/shop/hooks';
import { CategoryTile } from '../../src/features/shop/HomeParts';
import { useContentWidth } from '../../src/features/shop/ResultsGrid';
import { useCartBarFooter } from '../../src/features/shop/CartBar';
import { en } from '../../src/i18n/en';

const COLS = 3;

/** Categories tab (spec §4.4): a grid of category tiles → category page. */
export default function Categories() {
  const t = useTheme();
  const societyId = useShopSociety();
  const cats = useCategories();
  const footer = useCartBarFooter();
  const w = useContentWidth();
  const tile = Math.floor((w - t.spacing.sm * (COLS - 1)) / COLS);
  const open = (id: string | null) => router.push({ pathname: '/buyer/category/[id]', params: { id: id ?? 'all', society: societyId ?? '' } });

  return (
    <Screen header={<TopAppBar title={en.shop.categoriesTitle} />} footer={footer} refreshing={cats.isRefetching} onRefresh={() => cats.refetch()} testID="categories-screen">
      <NetworkBanner dataUpdatedAt={cats.dataUpdatedAt || undefined} />
      {cats.isLoading ? (
        <View testID="categories-loading" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.sm }}>
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} width={tile} height={tile} />
          ))}
        </View>
      ) : !cats.data ? (
        <EmptyState testID="categories-error" art="error" title={en.shop.loadErrorTitle} body={en.shop.loadErrorBody} actionLabel={en.common.retry} onAction={() => cats.refetch()} />
      ) : (
        <View testID="categories-grid" style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: t.spacing.sm, rowGap: t.spacing.lg }}>
          <CategoryTile category={null} width={tile} onPress={() => open(null)} />
          {cats.data.map((c) => (
            <CategoryTile key={c.id} category={c} width={tile} onPress={() => open(c.id)} />
          ))}
        </View>
      )}
    </Screen>
  );
}
