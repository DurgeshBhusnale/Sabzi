import { router } from 'expo-router';
import { View } from 'react-native';
import { useTheme } from '../../src/theme/ThemeProvider';
import { Screen } from '../../src/ui';
import { NetworkBanner } from '../../src/features/system/NetworkBanner';
import { X01NoInternet } from '../../src/features/system/SystemStates';
import { useOffline } from '../../src/lib/offline/OfflineProvider';
import { NotificationsBlockedBanner } from '../../src/features/notifications/BlockedBanner';
import { useMySocieties, useNotifications } from '../../src/features/buyer/hooks';
import { useAddressFor, useShopHome, useShopLiveRefresh, useShopSociety } from '../../src/features/shop/hooks';
import { ShopHomeHeader, ShopHomeView } from '../../src/features/shop/ShopHomeView';
import { ShopScope } from '../../src/features/shop/ShopScope';
import { useCartBarFooter } from '../../src/features/shop/CartBar';

/** Buyer shop Home (spec §4.2, reference `01`, `02`): product-first, one rail per vendor. */
export default function BuyerHome() {
  const t = useTheme();
  const societyId = useShopSociety();
  const home = useShopHome(societyId);
  const { address } = useAddressFor(societyId);
  const mine = useMySocieties();
  const notifs = useNotifications();
  const { online } = useOffline();
  const cartFooter = useCartBarFooter();
  useShopLiveRefresh(!!societyId);
  if (!online && !home.data && !home.isLoading) return <X01NoInternet onRetry={() => home.refetch()} />;
  const society = mine.data?.find((s) => s.id === societyId);
  const openVendor = (id: string) => router.push({ pathname: '/buyer/vendor/[id]', params: { id, society: societyId ?? '' } });

  return (
    <ShopScope societyId={societyId}>
      <Screen
        header={
          <ShopHomeHeader
            address={address}
            societyName={society?.name}
            unread={(notifs.data ?? []).some((n) => !n.opened_at)}
            onAddress={() => router.push({ pathname: '/buyer/addresses', params: { pick: '1' } })}
            onBell={() => router.push('/buyer/notifications')}
            onSearch={() => router.push({ pathname: '/buyer/search', params: { society: societyId ?? '' } })}
          />
        }
        footer={cartFooter}
        refreshing={home.isRefetching}
        onRefresh={() => home.refetch()}
      >
        <View style={{ gap: t.spacing.xs }}>
          <NetworkBanner dataUpdatedAt={home.dataUpdatedAt || undefined} />
          <NotificationsBlockedBanner role="buyer" />
        </View>
        <ShopHomeView
          home={home.data}
          loading={home.isLoading}
          error={home.isError}
          actions={{
            openVendor,
            openCategory: (id) => router.push({ pathname: '/buyer/category/[id]', params: { id: id ?? 'all', society: societyId ?? '' } }),
            tellUs: () => router.push({ pathname: '/buyer-setup/not-served', params: { name: society?.name ?? '', id: societyId ?? '' } }),
            pickAnother: () => router.push({ pathname: '/buyer/addresses', params: { pick: '1' } }),
            retry: () => home.refetch(),
          }}
        />
      </Screen>
    </ShopScope>
  );
}
