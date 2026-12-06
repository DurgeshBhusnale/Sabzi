import { Pressable, StyleSheet, View } from 'react-native';
import { BadgeCheck, Bell, ChartColumn, CircleHelp, ListChecks, MapPinned, QrCode, Settings, Star, Store, UserRound, type LucideIcon } from 'lucide-react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { Avatar, Banner, Card, Icon, SectionHeader, Text, Toggle } from '../../ui';
import { LinkRow } from '../account/ProfileScreen';
import type { MyVendor, VendorStats } from './api';
import { publicUrl } from '../../lib/storage';
import { en } from '../../i18n/en';

const h = en.vendorHome;

export type AccountActions = {
  onQr: () => void;
  onReviews: () => void;
  onInsights: () => void;
  onEditShop: () => void;
  onStops: () => void;
  onProducts: () => void;
  onMembership?: () => void;
  onNotifications: () => void;
  onSettings: () => void;
  onHelp: () => void;
  onProfile: () => void;
  onToggle: (key: 'delivery_available' | 'allow_calls', value: boolean) => void;
};

function Tile({ icon, label, onPress, testID }: { icon: LucideIcon; label: string; onPress: () => void; testID: string }) {
  const t = useTheme();
  const c = t.colors;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: t.layout.vendorPrimaryHeight + t.spacing.xl,
        alignItems: 'center',
        justifyContent: 'center',
        gap: t.spacing.xxs,
        borderRadius: t.radius.card,
        borderWidth: t.layout.cardBorderWidth,
        borderColor: c.border,
        backgroundColor: pressed ? c.surface2 : c.surface,
      })}
    >
      <Icon icon={icon} color="primary" />
      <Text variant="caption" weight="600">{label}</Text>
    </Pressable>
  );
}

/**
 * Vendor Account (spec §6.6, replaces V-14 Me): shop header, three tiles, then Shop / App / Account lists. Numbers moved to
 * Insights; stops and timings live here now. Pure view for tests.
 */
export function AccountView({
  vendor,
  stats,
  stopsPerWeek,
  membershipLine,
  toggleBusy,
  toggleError,
  actions,
}: {
  vendor: MyVendor | null | undefined;
  stats: VendorStats | undefined;
  stopsPerWeek: number;
  membershipLine?: string | null;
  toggleBusy?: boolean;
  toggleError?: string | null;
  actions: AccountActions;
}) {
  const t = useTheme();
  const rating = stats && stats.rating_count ? h.ratingLine(Number(stats.avg_rating).toFixed(1), stats.rating_count) : h.noRatings;
  return (
    <View testID="account-view" style={{ gap: t.spacing.md }}>
      <Card style={{ gap: t.spacing.sm }} testID="account-header">
        <View style={[styles.row, { gap: t.spacing.sm }]}>
          <Avatar name={vendor?.display_name ?? ''} uri={publicUrl('vendor-photos', vendor?.photo_path)} size={56} />
          <View style={styles.flex}>
            <View style={[styles.row, { gap: t.spacing.xxs }]}>
              <Text variant="cardTitle" accessibilityRole="header" style={{ flexShrink: 1 }} numberOfLines={1}>{vendor?.display_name ?? ''}</Text>
              {vendor?.status === 'verified' ? <Icon icon={BadgeCheck} size={18} color="accent" /> : null}
            </View>
            <Text variant="caption" weight="400" color="textSecondary">
              {[`★ ${rating}`, vendor ? h.vehicle[vendor.vehicle] : null, vendor?.delivery_available ? h.deliversHome : null].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </View>
        <Pressable accessibilityRole="button" onPress={actions.onEditShop} hitSlop={8} testID="account-edit-shop" style={{ alignSelf: 'flex-start', minHeight: t.layout.minTouch, justifyContent: 'center' }}>
          <Text variant="label" color="accent">{h.editShop}</Text>
        </Pressable>
      </Card>

      <View style={[styles.row, { gap: t.spacing.xs, alignItems: 'stretch' }]}>
        <Tile icon={QrCode} label={h.tiles.qr} onPress={actions.onQr} testID="account-qr" />
        <Tile icon={Star} label={h.tiles.reviews} onPress={actions.onReviews} testID="account-reviews" />
        <Tile icon={ChartColumn} label={h.tiles.insights} onPress={actions.onInsights} testID="account-insights" />
      </View>

      {membershipLine && actions.onMembership ? (
        <Card>
          <LinkRow icon={BadgeCheck} label={en.membership.title} sub={membershipLine} onPress={actions.onMembership} testID="account-membership" last />
        </Card>
      ) : null}

      <View>
        <SectionHeader title={h.shop} />
        <Card>
          <LinkRow icon={Store} label={h.businessDetails} sub={h.businessDetailsSub} onPress={actions.onEditShop} testID="account-business" />
          <View style={{ borderBottomWidth: 1, borderBottomColor: t.colors.divider }}>
            <Toggle label={h.homeDelivery} description={h.homeDeliverySub} value={!!vendor?.delivery_available} onChange={(v) => actions.onToggle('delivery_available', v)} disabled={!vendor || toggleBusy} testID="account-delivery" />
          </View>
          <View style={{ borderBottomWidth: 1, borderBottomColor: t.colors.divider }}>
            <Toggle label={h.allowCalls} description={h.allowCallsSub} value={!!vendor?.allow_calls} onChange={(v) => actions.onToggle('allow_calls', v)} disabled={!vendor || toggleBusy} testID="account-calls" />
          </View>
          {toggleError ? <Banner kind="error" message={toggleError} testID="account-toggle-error" /> : null}
          <LinkRow icon={MapPinned} label={h.myStops} sub={h.myStopsSub(stopsPerWeek)} onPress={actions.onStops} testID="account-stops" />
          <LinkRow icon={ListChecks} label={h.myProducts} sub={h.myProductsSub} onPress={actions.onProducts} testID="account-products" last />
        </Card>
      </View>

      <View>
        <SectionHeader title={h.app} />
        <Card>
          <LinkRow icon={Bell} label={h.notifications} onPress={actions.onNotifications} testID="account-notifications" />
          <LinkRow icon={Settings} label={h.appearance} onPress={actions.onSettings} testID="account-settings" />
          <LinkRow icon={CircleHelp} label={h.help} onPress={actions.onHelp} testID="account-help" last />
        </Card>
      </View>

      <View>
        <SectionHeader title={h.accountSection} />
        <Card>
          <LinkRow icon={UserRound} label={h.profile} onPress={actions.onProfile} testID="account-profile" last />
        </Card>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center' }, flex: { flex: 1 } });
