import { ScrollView, View } from 'react-native';
import { matchesOrderFilter, ORDER_FILTER_LABELS, ORDER_FILTERS, type OrderFilter, type OrderSummary } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Banner, Chip, EmptyState, SkeletonBlock } from '../../ui';
import { en } from '../../i18n/en';
import { OrderCard, type OrderCardHandlers } from './OrderCard';
import type { CardNotice } from './useReorder';
import type { CardAction } from './orderView';

/** Filter chips: All · Waiting · Confirmed · Delivered · Rejected (Rejected also covers cancelled and expired). */
export function OrderFilterChips({ value, onChange }: { value: OrderFilter; onChange: (f: OrderFilter) => void }) {
  const t = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.spacing.xs, paddingVertical: t.spacing.xxs }} testID="order-filters">
      {ORDER_FILTERS.map((f) => (
        <Chip key={f} label={ORDER_FILTER_LABELS[f]} selected={value === f} onPress={() => onChange(f)} testID={`filter-${f}`} />
      ))}
    </ScrollView>
  );
}

/**
 * Orders tab body (spec §4.10): filter chips and order cards, with loading skeleton, error, offline and an empty
 * state per filter. Pull to refresh lives on the screen.
 */
export function OrdersView({
  orders,
  loading,
  error,
  offline,
  filter,
  onFilter,
  rateable,
  busy,
  now = new Date(),
  handlers,
  onRetry,
  onShop,
  noticeFor,
}: {
  orders: OrderSummary[] | undefined;
  loading: boolean;
  error: boolean;
  offline: boolean;
  filter: OrderFilter;
  onFilter: (f: OrderFilter) => void;
  /** vendor ids the buyer may rate now (3-day follow rule) */
  rateable: ReadonlySet<string>;
  busy?: { id: string; action: CardAction } | null;
  now?: Date;
  handlers: OrderCardHandlers;
  onRetry: () => void;
  onShop: () => void;
  /** Message for one card, shown under its buttons (owner fix 2026-12-06). */
  noticeFor?: (orderId: string) => CardNotice | null;
}) {
  const t = useTheme();
  const o = en.account.orders;
  if (!orders) {
    if (loading) return <View testID="orders-loading"><SkeletonBlock kind="list" count={3} /></View>;
    if (offline) return <EmptyState illustration="offline" art="offline" title={o.offlineTitle} body={o.offlineBody} actionLabel={en.common.retry} onAction={onRetry} testID="orders-offline" />;
    if (error) return <EmptyState illustration="list" art="error" title={o.loadError} body={o.loadErrorBody} actionLabel={en.common.retry} onAction={onRetry} testID="orders-error" />;
    return null;
  }
  const list = orders.filter((x) => matchesOrderFilter(x.status, filter));
  const empty = o.empty[filter];
  return (
    <View style={{ gap: t.spacing.md }}>
      <OrderFilterChips value={filter} onChange={onFilter} />
      {error && !offline ? <Banner reveal={false} kind="error" message={o.loadError} actionLabel={en.common.retry} onAction={onRetry} testID="orders-error-banner" /> : null}
      {list.length === 0 ? (
        <EmptyState
          illustration="list"
          art={filter === 'all' ? 'noRequests' : undefined}
          title={empty.title}
          body={empty.body}
          actionLabel={filter === 'all' ? o.startShopping : o.showAll}
          onAction={filter === 'all' ? onShop : () => onFilter('all')}
          testID={`orders-empty-${filter}`}
        />
      ) : (
        <View style={{ gap: t.spacing.stackGap }} testID="orders-list">
          {list.map((x) => (
            <OrderCard key={x.id} order={x} now={now} canRate={rateable.has(x.vendor_id)} busy={busy?.id === x.id ? busy.action : null} handlers={handlers} notice={noticeFor?.(x.id) ?? null} />
          ))}
        </View>
      )}
    </View>
  );
}
