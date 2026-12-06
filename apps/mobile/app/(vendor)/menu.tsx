import { router } from 'expo-router';
import { View } from 'react-native';
import { Camera, ListChecks, PackageX, Tag } from 'lucide-react-native';
import { formatIstTime } from '@sabzi/shared';
import { useTheme } from '../../src/theme/ThemeProvider';
import { Button, Card, Eyebrow, Screen, SkeletonBlock, Text, TopAppBar } from '../../src/ui';
import { LinkRow } from '../../src/features/account/ProfileScreen';
import { useInvalidateVendor, useTodayMenu, vendorKeys } from '../../src/features/vendor/hooks';
import { en } from '../../src/i18n/en';

/** Menu tab (spec §6.5): everything about today's menu in one place. */
export default function VendorMenuTab() {
  const t = useTheme();
  const menu = useTodayMenu();
  const invalidate = useInvalidateVendor();
  const h = en.vendorHome;
  const m = menu.data;
  const published = !!m?.publishedAt && (m?.lines.length ?? 0) > 0;
  const soldOut = m?.lines.filter((l) => l.soldOut).length ?? 0;
  return (
    <Screen header={<TopAppBar title={h.menuTitle} />} refreshing={menu.isRefetching} onRefresh={() => invalidate(vendorKeys.today)}>
      {menu.isLoading ? (
        <SkeletonBlock kind="list" count={3} />
      ) : (
        <View style={{ gap: t.spacing.md }} testID="menu-tab">
          {published ? (
            <Card testID="menu-tab-live" style={{ gap: t.spacing.xs }}>
              <Text variant="cardTitle">{h.menuLive(m!.lines.length)}</Text>
              <Text variant="caption" weight="400" color="textSecondary">{h.menuSub(soldOut, formatIstTime(m!.updatedAt))}</Text>
              <Button variant="secondary" label={h.editTodayMenu} onPress={() => router.push('/vendor/menu')} testID="menu-tab-edit" />
            </Card>
          ) : (
            <Card tint="amber" testID="menu-tab-missing" style={{ gap: t.spacing.xs }}>
              <Eyebrow>{h.nextStep}</Eyebrow>
              <Text variant="cardTitle">{h.menuNotLive}</Text>
              <Text variant="bodySmall" color="textSecondary">{h.menuNotLiveBody}</Text>
              <Button size="xl" label={en.vendor.setMenu} onPress={() => router.push('/vendor/menu')} testID="menu-tab-set" />
            </Card>
          )}
          <Card>
            {published ? <LinkRow icon={PackageX} label={h.soldOutLink} sub={h.soldOutSub(soldOut)} onPress={() => router.push('/vendor/soldout')} testID="menu-tab-soldout" /> : null}
            {published ? <LinkRow icon={Camera} label={h.freshPhotoLink} sub={h.freshPhotoSub(!!m?.stockPhotoPath)} onPress={() => router.push('/vendor/photo')} testID="menu-tab-photo" /> : null}
            {published ? <LinkRow icon={Tag} label={h.dealLink} sub={h.dealSub} onPress={() => router.push('/vendor/deal')} testID="menu-tab-deal" /> : null}
            <LinkRow icon={ListChecks} label={h.myProducts} sub={h.productsSub} onPress={() => router.push('/vendor/items')} testID="menu-tab-products" last />
          </Card>
        </View>
      )}
    </Screen>
  );
}
