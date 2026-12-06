import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { formatIstTime } from '@sabzi/shared';
import { useTheme } from '../../src/theme/ThemeProvider';
import { EmptyState, Screen, SegmentedControl, SkeletonBlock, Snackbar, Text, TopAppBar } from '../../src/ui';
import { MenuEditor } from '../../src/features/vendor/MenuEditor';
import { MenuListView, MenuUpdateBar } from '../../src/features/vendor/MenuListView';
import { MyProductsPanel } from '../../src/features/vendor/MyProductsPanel';
import { AllSoldOutSheet } from '../../src/features/vendor/AllSoldOutSheet';
import { buildDraft, toPublishItems } from '../../src/features/vendor/menuLogic';
import { applyEdits, changeCount, type MenuEdits } from '../../src/features/vendor/menuTab';
import { usePublishMenu } from '../../src/features/vendor/usePublishMenu';
import { useInvalidateVendor, useLastMenu, useSoldOut, useTodayMenu, useUsualItems, vendorKeys } from '../../src/features/vendor/hooks';
import { dealOpen } from '../../src/features/vendor/homeLogic';
import { categoriesList, shopKeys } from '../../src/features/shop/api';
import { NetworkBanner } from '../../src/features/system/NetworkBanner';
import { publicUrl } from '../../src/lib/storage';
import { toAppError } from '../../src/lib/errors';
import { en } from '../../src/i18n/en';

const s = en.vendorMenu;
type Segment = 'today' | 'products';

/**
 * Menu tab (vendor revamp spec §6.5, V-05/V-06/V-07/V-10/V-11): **Today's menu · My products**. Before publishing,
 * the picture tiles (fastest for the morning); after, a list with prices, In stock switches and **Update menu**.
 */
export default function VendorMenuTab() {
  const t = useTheme();
  const params = useLocalSearchParams<{ segment?: string; tab?: string }>();
  const [segment, setSegment] = useState<Segment>(params.segment === 'products' ? 'products' : 'today');
  // A link to the tab while it is open (e.g. a product review notification) switches the segment.
  const [linked, setLinked] = useState(params.segment);
  if (params.segment !== linked) {
    setLinked(params.segment);
    if (params.segment === 'products' || params.segment === 'today') setSegment(params.segment);
  }

  const usual = useUsualItems();
  const today = useTodayMenu();
  const last = useLastMenu();
  const categories = useQuery({ queryKey: shopKeys.categories, queryFn: () => categoriesList(), staleTime: 3_600_000 });
  const invalidate = useInvalidateVendor();
  const [toast, setToast] = useState<string | null>(null);
  const [edits, setEdits] = useState<MenuEdits>({});
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  const m = today.data;
  const published = !!m?.publishedAt && (m?.lines.length ?? 0) > 0;
  const loading = usual.isLoading || today.isLoading || last.isLoading;
  const base = useMemo(() => buildDraft(usual.data ?? [], m?.lines ?? null, last.data?.lines ?? null), [usual.data, m?.lines, last.data?.lines]);

  const pub = usePublishMenu({
    publishedToday: !!m?.publishedAt,
    hadLastMenu: !!last.data?.lines.length,
    onDone: (r) => {
      if (r.queued) return;
      setEdits({});
      setToast(published ? s.updated : s.liveFor(r.followers));
    },
  });

  const status = published ? s.statusLive(m!.lines.length, formatIstTime(m!.updatedAt)) : s.statusNotLive;
  const header = (
    <TopAppBar
      title={s.title}
      right={
        <View style={{ paddingHorizontal: t.spacing.sm, paddingVertical: t.spacing.xxs, borderRadius: t.radius.pill, backgroundColor: published ? t.colors.primaryTint : t.colors.dealAmberTint }}>
          <Text variant="caption" weight="600" color={published ? 'onPrimaryTint' : 'dealAmberText'} testID="menu-status">{status}</Text>
        </View>
      }
    />
  );

  const footer =
    segment === 'today' && published && (changeCount(base, edits) > 0 || pub.error) ? (
      <MenuUpdateBar
        base={base}
        edits={edits}
        updating={pub.publishing}
        notice={pub.error ? { kind: pub.queued ? 'offline' : 'error', message: pub.error } : null}
        onUpdate={() => void pub.publish(toPublishItems(applyEdits(base, edits)))}
        onDiscard={() => {
          setEdits({});
          pub.clearError();
        }}
      />
    ) : undefined;

  return (
    <Screen header={header} footer={footer} refreshing={today.isRefetching} onRefresh={() => invalidate(vendorKeys.today, vendorKeys.usual, vendorKeys.myItems)}>
      <SegmentedControl
        testID="menu-segments"
        value={segment}
        onChange={(v) => setSegment(v as Segment)}
        options={[
          { value: 'today', label: s.segToday },
          { value: 'products', label: s.segProducts },
        ]}
      />
      {segment === 'products' ? (
        <MyProductsPanel key={params.tab ?? 'daily'} initialSegment={params.tab === 'own' ? 'own' : 'daily'} />
      ) : (
        <>
          <NetworkBanner />
          {loading ? (
            <SkeletonBlock kind="menuRow" count={4} />
          ) : !usual.data?.length && !published ? (
            <EmptyState title={en.vendor.noUsualItems} actionLabel={en.vendor.editUsual} onAction={() => setSegment('products')} testID="menu-no-usual" />
          ) : published ? (
            <PublishedMenu base={base} edits={edits} onEdits={setEdits} categories={categories.data} />
          ) : (
            <MenuEditor
              initial={base}
              lastMenu={last.data?.lines ?? null}
              categories={categories.data}
              publishing={pub.publishing}
              offlineNote={pub.error}
              onPublish={(items) => void pub.publish(items)}
            />
          )}
        </>
      )}
      {toast ? <Snackbar kind="success" message={toast} testID="menu-toast" /> : null}
      {pub.sheet}
    </Screen>
  );
}

/** The published list, with the sold-out switch saving at once (V-10) and "Mark today as done" when all is sold. */
function PublishedMenu({ base, edits, onEdits, categories }: { base: ReturnType<typeof buildDraft>; edits: MenuEdits; onEdits: (e: MenuEdits) => void; categories: Parameters<typeof MenuListView>[0]['categories'] }) {
  const today = useTodayMenu();
  const sold = useSoldOut();
  const [stockError, setStockError] = useState<{ itemId: string; message: string } | null>(null);
  const m = today.data!;
  const showDeal = dealOpen(false) && !m.lines.some((l) => l.dealPrice != null);
  return (
    <>
      <MenuListView
        menu={m}
        base={base}
        edits={edits}
        onEdits={onEdits}
        categories={categories}
        photoUrl={publicUrl('stock-photos', m.stockPhotoPath)}
        onPhoto={() => router.push('/vendor/photo')}
        showDeal={showDeal}
        onDeal={() => router.push('/vendor/deal')}
        stockError={stockError}
        onToggleStock={(itemId, soldOut) => {
          setStockError(null);
          sold.mutate({ itemId, soldOut }, { onError: (e) => setStockError({ itemId, message: toAppError(e).message || s.stockFailed }) });
        }}
      />
      <AllSoldOutSheet menu={m} />
    </>
  );
}
