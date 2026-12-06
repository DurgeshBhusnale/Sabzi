import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Screen, TopAppBar } from '../../../src/ui';
import { NetworkBanner } from '../../../src/features/system/NetworkBanner';
import { useCategories, useShopSearch, useShopSociety } from '../../../src/features/shop/hooks';
import { FilterChips } from '../../../src/features/shop/HomeParts';
import { ResultsGrid } from '../../../src/features/shop/ResultsGrid';
import { ShopScope } from '../../../src/features/shop/ShopScope';
import { useCartBarFooter } from '../../../src/features/shop/CartBar';
import { filterItems, toggleFilter, type ShopFilter } from '../../../src/features/shop/logic';
import { en } from '../../../src/i18n/en';
import { track } from '../../../src/lib/analytics';

/** Category page (spec §4.4, reference `06`): header, filter chips, 2-column grid across vendors. `id=all` lists everything. */
export default function CategoryPage() {
  const { id, society } = useLocalSearchParams<{ id: string; society?: string }>();
  const societyId = useShopSociety(society);
  const categoryId = id && id !== 'all' ? id : null;
  const cats = useCategories();
  const res = useShopSearch(societyId, '', categoryId);
  const [filters, setFilters] = useState<ReadonlySet<ShopFilter>>(new Set());
  const items = useMemo(() => (res.data ? filterItems(res.data, filters) : undefined), [res.data, filters]);
  const footer = useCartBarFooter();
  const title = categoryId ? (cats.data?.find((c) => c.id === categoryId)?.name ?? '') : en.shop.allItems;
  const goBack = () => (router.canGoBack() ? router.back() : router.dismissTo('/(buyer)/home'));
  const resultCount = res.data?.length;
  useEffect(() => {
    if (resultCount !== undefined) track('category_viewed', { category_id: categoryId ?? 'all', results: resultCount });
  }, [categoryId, resultCount]);

  return (
    <ShopScope societyId={societyId}>
      <Screen header={<TopAppBar title={title} onBack={goBack} />} footer={footer} refreshing={res.isRefetching} onRefresh={() => res.refetch()} testID="category-screen">
        <NetworkBanner dataUpdatedAt={res.dataUpdatedAt || undefined} />
        <FilterChips value={filters} onToggle={(f) => {
          track('filter_toggled', { filter: f, on: !filters.has(f), context: 'category' });
          setFilters((s) => toggleFilter(s, f));
        }} />
        <ResultsGrid
          items={items}
          loading={res.isLoading || !societyId}
          error={res.isError}
          onRetry={() => res.refetch()}
          emptyTitle={filters.size ? en.shop.noMatchTitle : en.shop.categoryEmpty}
          emptyBody={filters.size ? en.shop.noMatchBody : en.shop.categoryEmptyBody}
        />
      </Screen>
    </ShopScope>
  );
}
