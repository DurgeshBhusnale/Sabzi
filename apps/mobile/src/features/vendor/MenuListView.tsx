import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Camera, Plus, Tag } from 'lucide-react-native';
import { formatPrice, type Category, type PriceUnit } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Banner, BottomSheet, Button, Card, Chip, Icon, ItemArt, PriceStepper, Text, TextInput, isValidPrice } from '../../ui';
import { en } from '../../i18n/en';
import type { DayMenu } from './api';
import type { Draft, DraftItem } from './menuLogic';
import { addable, applyEdits, changeCount, filterRows, menuRows, type MenuEdits } from './menuTab';

const s = en.vendorMenu;
/** Search shows once the list is longer than a screen. */
const SEARCH_FROM = 7;

export type MenuListProps = {
  menu: DayMenu;
  /** Usual items with today's published menu selected (`buildDraft`). */
  base: Draft;
  edits: MenuEdits;
  onEdits: (e: MenuEdits) => void;
  categories?: Pick<Category, 'id' | 'name' | 'sort'>[] | null;
  photoUrl: string | null;
  onPhoto: () => void;
  showDeal: boolean;
  onDeal: () => void;
  onToggleStock: (itemId: string, soldOut: boolean) => void;
  /** A sold-out switch that didn't save: the message shows under that row. */
  stockError?: { itemId: string; message: string } | null;
};

/**
 * Menu tab after publishing (vendor revamp spec §6.5): the fresh photo, search and category chips, then one row per item
 * with its price (tap to change) and an **In stock** switch that saves at once. Price changes, additions and removals are
 * pending edits until **Update menu (n changes)** (see `MenuUpdateBar`). Pure view for tests.
 */
export function MenuListView({ menu, base, edits, onEdits, categories, photoUrl, onPhoto, showDeal, onDeal, onToggleStock, stockError }: MenuListProps) {
  const t = useTheme();
  const c = t.colors;
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState('all');
  const [priceFor, setPriceFor] = useState<{ id: string; price: number; unit: PriceUnit } | null>(null);
  const [adding, setAdding] = useState(false);

  const draft = applyEdits(base, edits);
  const published = new Map(menu.lines.map((l) => [l.itemId, l]));
  const rows = menuRows(draft, menu.lines.map((l) => l.itemId));
  const sortedCats = [...(categories ?? [])].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
  const known = new Set(sortedCats.map((x) => x.id));
  const chips = [
    ...sortedCats.filter((x) => rows.some((r) => r.categoryId === x.id)).map((x) => ({ id: x.id, name: x.name })),
    ...(rows.some((r) => !r.categoryId || !known.has(r.categoryId)) ? [{ id: 'other', name: s.otherCategory }] : []),
  ];
  const activeCat = cat === 'all' || chips.some((x) => x.id === cat) ? cat : 'all';
  const shown = filterRows(rows, query, activeCat, known);
  const toAdd = addable(draft);
  const cur = priceFor ? draft[priceFor.id] : null;

  const edit = (id: string, e: MenuEdits[string]) => onEdits({ ...edits, [id]: e });
  const openPrice = (d: DraftItem) => setPriceFor({ id: d.itemId, price: d.price ?? d.wasPrice ?? 0, unit: d.unit });

  return (
    <View style={{ gap: t.spacing.md }} testID="menu-list">
      {showDeal ? (
        <Card tint="amber" style={{ gap: t.spacing.xs }} testID="menu-deal">
          <View style={[styles.row, { gap: t.spacing.xs }]}>
            <Icon icon={Tag} color="dealAmberText" />
            <Text variant="cardTitle">{s.dealTitle}</Text>
          </View>
          <Text variant="bodySmall" color="textSecondary">{s.dealBody}</Text>
          <Button size="xl" label={s.dealAction} onPress={onDeal} testID="menu-deal-send" />
        </Card>
      ) : null}

      {photoUrl ? (
        <Card style={[styles.row, { gap: t.spacing.sm }]} testID="menu-photo">
          <Image source={{ uri: photoUrl }} accessibilityLabel={s.photoA11y} style={{ width: 72, height: 72, borderRadius: t.radius.tile }} />
          <Text variant="label" style={styles.flex}>{en.vendorHome.freshPhotoAdded}</Text>
          <Button variant="secondary" fullWidth={false} label={s.photoChange} onPress={onPhoto} testID="menu-photo-change" />
        </Card>
      ) : (
        <Card onPress={onPhoto} accessibilityLabel={s.photoAdd} testID="menu-photo-add" style={[styles.row, { gap: t.spacing.sm }]}>
          <View style={{ width: 56, height: 56, borderRadius: t.radius.tile, backgroundColor: c.primaryTint, alignItems: 'center', justifyContent: 'center' }}>
            <Icon icon={Camera} color="primary" />
          </View>
          <View style={styles.flex}>
            <Text variant="label" weight="700">{s.photoAdd}</Text>
            <Text variant="caption" weight="400" color="textSecondary">{s.photoAddSub}</Text>
          </View>
        </Card>
      )}

      {rows.length >= SEARCH_FROM ? (
        <TextInput value={query} onChangeText={setQuery} placeholder={s.searchPh} accessibilityLabel={s.searchA11y} testID="menu-search" />
      ) : null}
      {chips.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.spacing.xs }} testID="menu-cats">
          <Chip label={s.allCategories} selected={activeCat === 'all'} onPress={() => setCat('all')} testID="menu-cat-all" />
          {chips.map((x) => (
            <Chip key={x.id} label={x.name} selected={activeCat === x.id} onPress={() => setCat(x.id)} testID={`menu-cat-${x.id}`} />
          ))}
        </ScrollView>
      ) : null}

      <Card style={{ paddingVertical: t.spacing.xxs }}>
        {shown.length ? (
          shown.map((d, i) => {
            const line = published.get(d.itemId);
            const soldOut = !!line?.soldOut;
            const isNew = !line;
            const repriced = !!line && (line.price !== d.price || line.unit !== d.unit);
            const deal = line?.dealPrice != null && !repriced ? line.dealPrice : null;
            return (
              <View key={d.itemId} style={i ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.divider } : null} testID={`menu-row-${d.name}`}>
                <View style={[styles.row, { gap: t.spacing.sm, minHeight: t.layout.vendorPrimaryHeight + t.spacing.sm }]}>
                  <ItemArt name={d.name} size={56} muted={soldOut} />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={s.priceA11y(d.name, formatPrice(d.price ?? 0, d.unit))}
                    onPress={() => openPrice(d)}
                    testID={`menu-price-${d.name}`}
                    style={{ flex: 1, minHeight: t.layout.vendorPrimaryHeight, justifyContent: 'center' }}
                  >
                    <View style={[styles.row, { gap: t.spacing.xs }]}>
                      <Text variant="label" weight="700" color={soldOut ? 'textSecondary' : 'textPrimary'} numberOfLines={1} style={{ flexShrink: 1 }}>{d.name}</Text>
                      {isNew || repriced ? (
                        <View style={{ paddingHorizontal: t.spacing.xs, borderRadius: t.radius.chip, backgroundColor: c.dealAmberTint }}>
                          <Text variant="caption" weight="600" color="dealAmberText" testID={`menu-pending-${d.name}`}>{isNew ? s.newBadge : s.changedBadge}</Text>
                        </View>
                      ) : null}
                    </View>
                    <View style={[styles.row, { gap: t.spacing.xs }]}>
                      <Text variant="price" weight="600" color="primary" strike={deal != null} testID={`menu-price-text-${d.name}`}>{formatPrice(d.price ?? 0, d.unit)}</Text>
                      {deal != null ? <Text variant="caption" weight="600" color="dealAmberText">{s.dealWas(`₹${deal}`)}</Text> : null}
                    </View>
                  </Pressable>
                  {line ? (
                    <Pressable
                      accessibilityRole="switch"
                      accessibilityState={{ checked: !soldOut }}
                      accessibilityLabel={s.stockA11y(d.name, !soldOut)}
                      onPress={() => onToggleStock(d.itemId, !soldOut)}
                      testID={`menu-stock-${d.name}`}
                      style={{ width: '32%', minHeight: t.layout.vendorPrimaryHeight, alignItems: 'flex-end', justifyContent: 'center', gap: 2 }}
                    >
                      <Switch
                        value={!soldOut}
                        onValueChange={(on) => onToggleStock(d.itemId, !on)}
                        importantForAccessibility="no-hide-descendants"
                        trackColor={{ true: c.switchTrackOn, false: c.switchTrackOff }}
                        thumbColor={c.surface}
                      />
                      <Text variant="caption" weight="600" color={soldOut ? 'error' : 'textSecondary'}>{soldOut ? s.soldOut : s.inStock}</Text>
                    </Pressable>
                  ) : null}
                </View>
                {stockError?.itemId === d.itemId ? <Banner kind="error" message={stockError.message} testID={`menu-stock-error-${d.name}`} /> : null}
              </View>
            );
          })
        ) : (
          <View style={{ paddingVertical: t.spacing.md, gap: t.spacing.xxs }} testID="menu-no-match">
            <Text variant="label" weight="700" align="center">{s.noMatch}</Text>
            <Text variant="bodySmall" color="textSecondary" align="center">{s.noMatchBody}</Text>
          </View>
        )}
      </Card>

      <Card onPress={() => setAdding(true)} accessibilityLabel={s.addItems} testID="menu-add" style={[styles.row, { gap: t.spacing.sm, minHeight: t.layout.vendorPrimaryHeight }]}>
        <Icon icon={Plus} color="primary" />
        <View style={styles.flex}>
          <Text variant="label" weight="700" color="primary">{s.addItems}</Text>
          <Text variant="caption" weight="400" color="textSecondary">{s.addItemsSub(toAdd.length)}</Text>
        </View>
      </Card>

      <BottomSheet visible={adding} onClose={() => setAdding(false)} title={s.addTitle} testID="menu-add-sheet">
        {toAdd.length ? (
          <View>
            {toAdd.map((d, i) => (
              <Pressable
                key={d.itemId}
                accessibilityRole="button"
                accessibilityLabel={s.addRowA11y(d.name)}
                onPress={() => {
                  setAdding(false);
                  openPrice(d);
                }}
                testID={`menu-add-${d.name}`}
                style={[styles.row, { gap: t.spacing.sm, minHeight: t.layout.vendorPrimaryHeight }, i ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.divider } : null]}
              >
                <ItemArt name={d.name} size={40} />
                <Text variant="label" style={styles.flex}>{d.name}</Text>
                {d.price ?? d.wasPrice ? <Text variant="caption" weight="400" color="textSecondary">{formatPrice((d.price ?? d.wasPrice)!, d.unit)}</Text> : null}
                <Icon icon={Plus} color="primary" />
              </Pressable>
            ))}
          </View>
        ) : (
          <Text color="textSecondary" testID="menu-add-empty">{s.addEmpty}</Text>
        )}
      </BottomSheet>

      <BottomSheet
        visible={!!cur && !!priceFor}
        onClose={() => setPriceFor(null)}
        title={cur?.name}
        testID="menu-price-sheet"
        footer={
          cur && priceFor ? (
            <View style={{ gap: t.spacing.xs }}>
              <Button
                size="xl"
                label={en.vendor.savePrice(formatPrice(priceFor.price, priceFor.unit))}
                disabled={!isValidPrice(priceFor.price)}
                testID="menu-price-save"
                onPress={() => {
                  edit(cur.itemId, { selected: true, price: priceFor.price, unit: priceFor.unit });
                  setPriceFor(null);
                }}
              />
              {cur.selected ? (
                <Button
                  variant="tertiary"
                  label={s.removeFromToday(cur.name)}
                  testID="menu-remove"
                  onPress={() => {
                    edit(cur.itemId, { selected: false, price: cur.price, unit: cur.unit });
                    setPriceFor(null);
                  }}
                />
              ) : null}
            </View>
          ) : null
        }
      >
        {cur && priceFor ? (
          <PriceStepper
            key={cur.itemId}
            price={priceFor.price}
            unit={priceFor.unit}
            wasPrice={cur.wasPrice}
            onChange={(price) => setPriceFor({ ...priceFor, price })}
            onUnitChange={(unit) => setPriceFor({ ...priceFor, unit })}
            testID="menu-stepper"
          />
        ) : null}
      </BottomSheet>
    </View>
  );
}

/** Sticky footer while there are pending edits: **Update menu (n changes)** and Discard. Errors show right above it. */
export function MenuUpdateBar({
  base,
  edits,
  updating,
  notice,
  onUpdate,
  onDiscard,
}: {
  base: Draft;
  edits: MenuEdits;
  updating: boolean;
  /** A failed update (error) or "Saved · will go live when online" (offline). */
  notice?: { kind: 'error' | 'offline'; message: string } | null;
  onUpdate: () => void;
  onDiscard: () => void;
}) {
  const t = useTheme();
  const n = changeCount(base, edits);
  // publish_menu refuses an empty menu: to stop for the day the vendor uses the In stock switches instead.
  const empty = n > 0 && !menuRows(applyEdits(base, edits), []).length;
  if (!n && !notice) return null;
  return (
    <View style={{ gap: t.spacing.xs }} testID="menu-update-bar">
      {notice ? <Banner kind={notice.kind} message={notice.message} testID="menu-update-notice" /> : null}
      {empty ? <Text variant="bodySmall" color="error" align="center" testID="menu-keep-one">{s.keepOne}</Text> : null}
      {n ? (
        <>
          <Button size="xl" label={s.update(n)} loading={updating} disabled={updating || empty} onPress={onUpdate} testID="menu-update" />
          <Button variant="tertiary" label={s.discard} disabled={updating} onPress={onDiscard} testID="menu-discard" />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
});
