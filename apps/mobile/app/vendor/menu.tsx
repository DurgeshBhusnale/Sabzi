import { router } from 'expo-router';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, EmptyState, Screen, SkeletonBlock, TopAppBar } from '../../src/ui';
import { MenuEditor } from '../../src/features/vendor/MenuEditor';
import { buildDraft } from '../../src/features/vendor/menuLogic';
import { useInvalidateVendor, useLastMenu, useTodayMenu, useUsualItems, vendorKeys } from '../../src/features/vendor/hooks';
import { publishMenu } from '../../src/features/vendor/api';
import { useOffline } from '../../src/lib/offline/OfflineProvider';
import { NetworkBanner } from '../../src/features/system/NetworkBanner';
import { AppErrorException } from '../../src/lib/errors';
import { track } from '../../src/lib/analytics';
import { en } from '../../src/i18n/en';
import { categoriesList, shopKeys } from '../../src/features/shop/api';
import { useMembershipGate } from '../../src/features/membership/gate';

/** V-05 */
export default function SetMenu() {
  const usual = useUsualItems();
  const today = useTodayMenu();
  const last = useLastMenu();
  // Category headers (spec §7). The editor shows one flat grid until they load or if they fail.
  const categories = useQuery({ queryKey: shopKeys.categories, queryFn: () => categoriesList(), staleTime: 3_600_000 });
  const invalidate = useInvalidateVendor();
  const offline = useOffline();
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loading = usual.isLoading || today.isLoading || last.isLoading;
  // Membership gate (spec 2026-12-05 §7). Editing today's already published menu is allowed, as on the server.
  const gate = useMembershipGate('vendor');
  const publishedToday = !!today.data?.publishedAt;

  const publish = async (items: Parameters<typeof publishMenu>[0], opts: { member?: boolean } = {}) => {
    if (gate.blocked && !publishedToday && !opts.member) {
      gate.openFor(() => void publish(items, { member: true }));
      return;
    }
    setPublishing(true);
    setError(null);
    try {
      const r = await offline.runOrQueue('publish_menu', { items }, 'menu', (cid) => publishMenu(items, cid));
      track('menu_published', { items: items.length, queued: r.queued, republish: !!today.data?.publishedAt, followers: r.queued ? null : r.result.followers, had_last_menu: !!last.data?.lines.length });
      if (r.queued) {
        setError(en.system.queuedMenu);
        setTimeout(() => router.replace('/(vendor)/today'), 1500);
        return;
      }
      await invalidate(vendorKeys.today);
      router.replace({ pathname: '/(vendor)/today', params: { published: String(r.result.followers) } });
    } catch (e) {
      if (e instanceof AppErrorException && e.appError.code === 'membership_required') {
        void gate.refetch();
        gate.openFor(() => void publish(items, { member: true }));
        return;
      }
      setError(e instanceof AppErrorException ? e.message : en.errors.network);
    } finally {
      setPublishing(false);
    }
  };

  return (
    <Screen header={<TopAppBar title={en.vendor.menuTitle} onBack={() => router.back()} />}>
      <NetworkBanner />
      {loading ? (
        <SkeletonBlock kind="menuRow" count={4} />
      ) : !usual.data?.length ? (
        <EmptyState title={en.vendor.noUsualItems} actionLabel={en.vendor.editUsual} onAction={() => router.push('/vendor/items')} />
      ) : (
        <MenuEditor
          initial={buildDraft(usual.data, today.data?.lines ?? null, last.data?.lines ?? null)}
          lastMenu={last.data?.lines ?? null}
          categories={categories.data}
          publishing={publishing}
          offlineNote={error}
          onPublish={(items) => void publish(items)}
        />
      )}
      {!loading && usual.data?.length ? <Button label={en.vendorItems.meLink} variant="tertiary" onPress={() => router.push('/vendor/items')} /> : null}
      {gate.sheet}
    </Screen>
  );
}
