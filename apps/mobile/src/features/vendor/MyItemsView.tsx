import { View } from 'react-native';
import { formatPrice, groupByCategory, itemState, ITEM_STATE_LABELS, ITEM_STATE_TONE, type ColorTokens, type ItemStateTone, type VendorItem } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Banner, Button, Card, EmptyState, SegmentedControl, SkeletonBlock, Text, Toggle } from '../../ui';
import { ProductImage } from '../shop/ProductImage';
import { en } from '../../i18n/en';

const s = en.vendorItems;
export type ItemsSegment = 'daily' | 'own';

const TONE: Record<ItemStateTone, { bg: keyof ColorTokens; fg: keyof ColorTokens }> = {
  green: { bg: 'primaryTint', fg: 'onPrimaryTint' },
  amber: { bg: 'dealAmberTint', fg: 'dealAmberText' },
  red: { bg: 'errorTint', fg: 'onErrorTint' },
  neutral: { bg: 'surface2', fg: 'textSecondary' },
};

export function ItemStateChip({ item }: { item: VendorItem }) {
  const t = useTheme();
  const st = itemState(item);
  const tone = TONE[ITEM_STATE_TONE[st]];
  return (
    <View
      testID={`state-${item.item_id}`}
      accessibilityLabel={ITEM_STATE_LABELS[st]}
      style={{ alignSelf: 'flex-start', backgroundColor: t.colors[tone.bg], borderRadius: t.radius.chip, paddingHorizontal: t.spacing.xs, paddingVertical: 2 }}
    >
      <Text variant="caption" weight="600" color={tone.fg}>{ITEM_STATE_LABELS[st]}</Text>
    </View>
  );
}

export type MyItemsHandlers = {
  onSegment: (s: ItemsSegment) => void;
  onAddDaily: () => void;
  onSetDefault: (item: VendorItem) => void;
  onRemove: (item: VendorItem) => void;
  onAddProduct: () => void;
  onEditProduct: (item: VendorItem) => void;
  onSetOnSale: (item: VendorItem, onSale: boolean) => void;
  onRetry: () => void;
};

/** Vendor "My items": daily items (Pheri's list, priced every day) and own products (standing price). Pure view. */
export function MyItemsView({
  items,
  loading,
  error,
  offline,
  segment,
  busyId,
  ...h
}: {
  items: VendorItem[] | undefined;
  loading: boolean;
  error: boolean;
  offline: boolean;
  segment: ItemsSegment;
  busyId?: string | null;
} & MyItemsHandlers) {
  const t = useTheme();
  const daily = (items ?? []).filter((i) => i.kind === 'daily');
  const own = (items ?? []).filter((i) => i.kind === 'own');
  return (
    <View style={{ gap: t.spacing.md }} testID="my-items">
      <SegmentedControl
        testID="items-seg"
        value={segment}
        onChange={h.onSegment}
        options={[
          { value: 'daily', label: daily.length ? `${s.segDaily} (${daily.length})` : s.segDaily },
          { value: 'own', label: own.length ? `${s.segOwn} (${own.length})` : s.segOwn },
        ]}
      />
      {offline ? <Banner kind="offline" message={s.offlineBody} /> : null}
      {loading ? (
        <SkeletonBlock kind="menuRow" count={4} />
      ) : error && !items ? (
        <EmptyState illustration="crate" title={s.loadError} actionLabel={en.common.retry} onAction={h.onRetry} testID="items-error" />
      ) : segment === 'daily' ? (
        <DailyList items={daily} busyId={busyId} {...h} />
      ) : (
        <OwnList items={own} busyId={busyId} {...h} />
      )}
    </View>
  );
}

function DailyList({ items, busyId, onAddDaily, onSetDefault, onRemove }: { items: VendorItem[]; busyId?: string | null } & MyItemsHandlers) {
  const t = useTheme();
  if (!items.length) {
    return <EmptyState illustration="crate" title={s.dailyEmpty} body={s.dailyEmptyBody} actionLabel={s.addDaily} onAction={onAddDaily} testID="daily-empty" />;
  }
  return (
    <View style={{ gap: t.spacing.md }}>
      <Text variant="bodySmall" color="textSecondary">{s.dailySub}</Text>
      {groupByCategory(items).map((g) => (
        <View key={g.title} style={{ gap: t.spacing.xs }}>
          <Text variant="sectionTitle" accessibilityRole="header">{g.title}</Text>
          {g.items.map((i) => (
            <Card key={i.item_id} testID={`daily-${i.item_id}`} style={{ gap: t.spacing.xs }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
                <ProductImage name={i.name} path={i.image_path} size={48} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text weight="600">{i.name}</Text>
                  <Text variant="caption" weight="400" color="textSecondary" testID={`default-${i.item_id}`}>
                    {i.price != null ? s.defaultPrice(formatPrice(i.price, i.unit)) : s.setDefaultPrice}
                    {i.today_price != null ? ` · ${s.todayPrice(formatPrice(i.today_price, i.unit))}` : ''}
                  </Text>
                </View>
              </View>
              {i.hidden_reason ? <Banner reveal={false} kind="error" message={s.hiddenBy(i.hidden_reason)} testID={`hidden-${i.item_id}`} /> : null}
              <View style={{ flexDirection: 'row', gap: t.spacing.xs }}>
                <View style={{ flex: 1 }}>
                  <Button variant="secondary" label={i.price != null ? s.edit : s.setDefaultPrice} onPress={() => onSetDefault(i)} testID={`set-default-${i.item_id}`} />
                </View>
                <Button variant="tertiary" label={s.remove} disabled={busyId === i.item_id} onPress={() => onRemove(i)} testID={`remove-${i.item_id}`} />
              </View>
            </Card>
          ))}
        </View>
      ))}
      <Button size="xl" variant="secondary" label={s.addDaily} onPress={onAddDaily} testID="add-daily" />
    </View>
  );
}

function OwnList({ items, busyId, onAddProduct, onEditProduct, onRemove, onSetOnSale }: { items: VendorItem[]; busyId?: string | null } & MyItemsHandlers) {
  const t = useTheme();
  if (!items.length) {
    return <EmptyState illustration="crate" title={s.ownEmpty} body={s.ownEmptyBody} actionLabel={s.addProduct} onAction={onAddProduct} testID="own-empty" />;
  }
  return (
    <View style={{ gap: t.spacing.sm }}>
      <Text variant="bodySmall" color="textSecondary">{s.ownSub}</Text>
      {items.map((i) => {
        const st = itemState(i);
        const canSell = i.review_status === 'approved' && !i.hidden_reason;
        return (
          <Card key={i.item_id} testID={`own-${i.item_id}`} style={{ gap: t.spacing.sm }}>
            <View style={{ flexDirection: 'row', gap: t.spacing.sm }}>
              <ProductImage name={i.name} path={i.image_path} size={64} muted={st !== 'live'} />
              <View style={{ flex: 1, gap: t.spacing.xxs }}>
                <Text weight="600">{i.name}</Text>
                <Text variant="bodySmall" color="textSecondary">{i.price != null ? formatPrice(i.price, i.unit) : ITEM_STATE_LABELS.no_price}</Text>
                <ItemStateChip item={i} />
              </View>
            </View>
            {st === 'hidden' ? <Banner reveal={false} kind="error" message={s.hiddenBy(i.hidden_reason!)} testID={`hidden-${i.item_id}`} /> : null}
            {st === 'rejected' ? <Banner reveal={false} kind="error" message={s.rejectedBecause(i.review_reason ?? '')} testID={`rejected-${i.item_id}`} /> : null}
            {st === 'pending' ? <Text variant="caption" weight="400" color="textSecondary" testID={`pending-${i.item_id}`}>{s.pendingNote}</Text> : null}
            {canSell ? (
              <Toggle
                label={s.pausedSwitch}
                value={!i.paused}
                disabled={busyId === i.item_id}
                onChange={(v) => onSetOnSale(i, v)}
                testID={`on-sale-${i.item_id}`}
              />
            ) : null}
            <View style={{ flexDirection: 'row', gap: t.spacing.xs }}>
              <View style={{ flex: 1 }}>
                <Button variant="secondary" label={st === 'rejected' ? s.fixAndResend : s.edit} onPress={() => onEditProduct(i)} testID={`edit-${i.item_id}`} />
              </View>
              <Button variant="tertiary" label={s.remove} disabled={busyId === i.item_id} onPress={() => onRemove(i)} testID={`remove-${i.item_id}`} />
            </View>
          </Card>
        );
      })}
      <Button size="xl" label={s.addProduct} onPress={onAddProduct} testID="add-product" />
    </View>
  );
}
