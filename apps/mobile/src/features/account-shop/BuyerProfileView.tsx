import { Pressable, View } from 'react-native';
import { Bell, Heart, HelpCircle, LogOut, MapPin, Settings } from 'lucide-react-native';
import type { OrderSummary } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Banner, Button, Icon, Section, SkeletonBlock, Text, type LucideIcon } from '../../ui';
import { LinkRow } from '../account/ProfileScreen';
import { en } from '../../i18n/en';
import { OrderCard, type OrderCardHandlers } from './OrderCard';
import type { CardNotice } from './useReorder';

const RECENT = 2;

function Tile({ icon, label, onPress, testID }: { icon: LucideIcon; label: string; onPress: () => void; testID: string }) {
  const t = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: t.layout.minTouch * 2,
        gap: t.spacing.xs,
        padding: t.spacing.sm,
        justifyContent: 'space-between',
        backgroundColor: pressed ? t.colors.surface2 : t.colors.surface,
        borderWidth: t.layout.cardBorderWidth,
        borderColor: t.colors.border,
        borderRadius: t.radius.card,
      })}
    >
      <Icon icon={icon} color="primary" />
      <Text variant="caption" weight="600">{label}</Text>
    </Pressable>
  );
}

export type ProfileHandlers = OrderCardHandlers & {
  onEditAccount: () => void;
  onAddresses: () => void;
  onFollowing: () => void;
  onNotifications: () => void;
  onSeeAllOrders: () => void;
  onShop: () => void;
  onSettings: () => void;
  onHelp: () => void;
  onSignOut: () => void;
  onRetryOrders: () => void;
};

/**
 * Buyer Profile (spec §4.11, ref 07): name and masked phone, tiles (Saved addresses · Following · Notifications),
 * the last two orders with See all, then Settings, Help and Log out.
 */
export function BuyerProfileView({
  name,
  phoneLast4,
  orders,
  ordersLoading,
  ordersError,
  rateable,
  reorderBusyId,
  reorderNoticeFor,
  now = new Date(),
  handlers: h,
}: {
  name: string;
  phoneLast4: string | null;
  orders: OrderSummary[] | undefined;
  ordersLoading: boolean;
  ordersError: boolean;
  rateable: ReadonlySet<string>;
  reorderBusyId?: string | null;
  /** Reorder answer for one card, shown under its button. */
  reorderNoticeFor?: (orderId: string) => CardNotice | null;
  now?: Date;
  handlers: ProfileHandlers;
}) {
  const t = useTheme();
  const p = en.account.profile;
  const recent = (orders ?? []).slice(0, RECENT);
  return (
    <View style={{ gap: t.spacing.sectionGap }}>
      <View style={{ gap: t.spacing.sm }} testID="profile-header">
        <View style={{ gap: t.spacing.xxs }}>
          <Text variant="h1">{name}</Text>
          <Text variant="bodySmall" color="textSecondary" testID="profile-phone">{phoneLast4 ? en.profile.phone(phoneLast4) : p.noPhone}</Text>
        </View>
        <Button label={p.editAccount} variant="secondary" fullWidth={false} onPress={h.onEditAccount} testID="edit-account" style={{ alignSelf: 'flex-start' }} />
      </View>

      <View style={{ flexDirection: 'row', gap: t.spacing.xs }}>
        <Tile icon={MapPin} label={p.addresses} onPress={h.onAddresses} testID="tile-addresses" />
        <Tile icon={Heart} label={p.following} onPress={h.onFollowing} testID="tile-following" />
        <Tile icon={Bell} label={p.notifications} onPress={h.onNotifications} testID="tile-notifications" />
      </View>

      <Section title={en.account.orders.recent} action={orders?.length ? { label: en.common.seeAll, onPress: h.onSeeAllOrders } : undefined} testID="recent-orders">
        {!orders && ordersLoading ? (
          <SkeletonBlock kind="list" count={2} />
        ) : !orders && ordersError ? (
          <Banner reveal={false} kind="error" message={en.account.orders.loadError} actionLabel={en.common.retry} onAction={h.onRetryOrders} testID="recent-error" />
        ) : recent.length ? (
          recent.map((o) => <OrderCard key={o.id} order={o} compact now={now} canRate={rateable.has(o.vendor_id)} busy={reorderBusyId === o.id ? 'reorder' : null} handlers={h} notice={reorderNoticeFor?.(o.id) ?? null} />)
        ) : (
          <View style={{ gap: t.spacing.xs }} testID="recent-empty">
            <Text color="textSecondary">{en.account.orders.empty.all.body}</Text>
            <Button label={en.account.orders.startShopping} variant="secondary" onPress={h.onShop} />
          </View>
        )}
      </Section>

      <View>
        <LinkRow icon={Settings} label={p.settings} onPress={h.onSettings} testID="row-settings" />
        <LinkRow icon={HelpCircle} label={p.help} onPress={h.onHelp} testID="row-help" />
        <LinkRow icon={LogOut} label={p.signOut} onPress={h.onSignOut} last chevron={false} testID="row-signout" />
      </View>
    </View>
  );
}
