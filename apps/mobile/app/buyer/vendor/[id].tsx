import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, Share } from 'react-native';
import { ArrowLeft } from 'lucide-react-native';
import { useQueryClient } from '@tanstack/react-query';
import { IconCircleButton, Screen, Snackbar } from '../../../src/ui';
import { FollowSheet } from '../../../src/features/buyer/FollowSheet';
import { useMySocieties } from '../../../src/features/buyer/hooks';
import { follow, recordView, unfollow, vendorPhone } from '../../../src/features/buyer/api';
import { useCategories, useShopSociety, useShopVendor } from '../../../src/features/shop/hooks';
import { StoreView } from '../../../src/features/shop/StoreView';
import { ShopScope } from '../../../src/features/shop/ShopScope';
import { useCartBarFooter } from '../../../src/features/shop/CartBar';
import { shopKeys } from '../../../src/features/shop/api';
import { firstName } from '../../../src/features/shop/logic';
import { notificationPermission, openAppSettings } from '../../../src/lib/permissions';
import { vendorQrUrl } from '../../../src/ui/QrCard';
import { track } from '../../../src/lib/analytics';
import { en } from '../../../src/i18n/en';
import { NetworkBanner } from '../../../src/features/system/NetworkBanner';

/** Vendor store page (spec §4.5, reference `03`) + B-07 follow sheet. Never shows a phone number. */
export default function VendorStoreScreen() {
  const { id, society, follow: followParam } = useLocalSearchParams<{ id: string; society?: string; follow?: string }>();
  const societyId = useShopSociety(society);
  const mine = useMySocieties();
  const page = useShopVendor(id, societyId);
  const cats = useCategories();
  const qc = useQueryClient();
  const footer = useCartBarFooter();
  const [sheet, setSheet] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [autoDismissed, setAutoDismissed] = useState(false);
  const goBack = () => (router.canGoBack() ? router.back() : router.dismissTo('/(buyer)/home'));

  useEffect(() => {
    recordView(id).catch(() => undefined);
  }, [id]);

  const data = page.data;
  // Once per vendor, when we know what the buyer saw (open store or "not available here").
  const viewedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!data || viewedFor.current === id) return;
    viewedFor.current = id;
    track('vendor_page_viewed', {
      vendor_id: id,
      source: followParam === '1' ? 'qr' : 'app',
      available: !!data.available,
      following: data.available ? data.following.length > 0 : false,
      items: data.available ? (data.shop_menu?.items.length ?? 0) : 0,
      orders_paused: data.available ? !!data.orders_paused : false,
    });
  }, [id, data, followParam]);
  const name = data?.available ? data.vendor.display_name : '';
  const served = data?.available ? [...new Set(data.stops.map((s) => s.society_id))] : [];
  const following = data?.available ? data.following : [];
  const societyName = mine.data?.find((s) => s.id === societyId)?.name;
  const autoFollow = followParam === '1' && !!data?.available && following.length === 0 && !autoDismissed;
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ['buyer'] }), qc.invalidateQueries({ queryKey: shopKeys.all })]);

  return (
    <ShopScope societyId={societyId}>
      <Screen padded={false} footer={footer} refreshing={page.isRefetching} onRefresh={() => page.refetch()}>
        <NetworkBanner dataUpdatedAt={page.dataUpdatedAt || undefined} />
        <StoreView
          page={data}
          loading={page.isLoading}
          error={page.isError}
          societyName={societyName}
          categories={cats.data ?? []}
          onRetry={() => page.refetch()}
          topBar={<IconCircleButton icon={ArrowLeft} label={en.nav.back} onPress={goBack} testID="app-bar-back" />}
          actions={{
            follow: async () => {
              track('follow_sheet_opened', { vendor_id: id, following: following.length > 0 });
              setBlocked((await notificationPermission().catch(() => 'undetermined')) === 'denied');
              setSheet(true);
            },
            call: async () => {
              const phone = await vendorPhone(id).catch(() => null);
              track('vendor_called', { vendor_id: id, got_number: !!phone });
              if (phone) Linking.openURL(`tel:${phone}`);
            },
            share: () => {
              track('vendor_shared', { vendor_id: id });
              if (data?.available) Share.share({ message: en.vendor.shareText(name, vendorQrUrl(data.vendor.code)) });
            },
            seeReviews: () => router.push({ pathname: '/buyer/reviews', params: { vendorId: id, name } }),
            report: () => router.push({ pathname: '/buyer/report', params: { vendorId: id, name } }),
            goHome: () => router.dismissTo('/(buyer)/home'),
          }}
        />
        {toast ? <Snackbar kind="success" message={toast} /> : null}
        {data?.available ? (
          <FollowSheet
            visible={sheet || autoFollow}
            vendorName={name}
            societies={mine.data ?? []}
            servedSocietyIds={served}
            defaultSociety={societyId}
            initialPrefs={following[0]}
            following={following.length > 0}
            notificationsBlocked={blocked}
            onTurnOn={openAppSettings}
            onClose={() => {
              setSheet(false);
              setAutoDismissed(true);
            }}
            onFollow={async (soc, prefs) => {
              await follow(id, soc, prefs);
              track('vendor_followed', { vendor_id: id, via: autoFollow ? 'qr_prompt' : 'store', notify_arrival: prefs.notify_arrival, notify_deals: prefs.notify_deals, notifications_blocked: blocked, update: following.length > 0 });
              setSheet(false);
              setToast(en.buyer.followedSnack(firstName(name)));
              await refresh();
            }}
            onUnfollow={async () => {
              await unfollow(id, null);
              track('vendor_unfollowed', { vendor_id: id, via: 'store' });
              setSheet(false);
              setToast(en.buyer.unfollowedSnack(firstName(name)));
              await refresh();
            }}
          />
        ) : null}
      </Screen>
    </ShopScope>
  );
}
