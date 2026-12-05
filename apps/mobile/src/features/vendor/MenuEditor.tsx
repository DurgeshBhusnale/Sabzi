import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { formatPrice, type Category, type PriceUnit } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Banner, BottomSheet, Button, ItemArt, ItemTile, PriceStepper, Snackbar, Text, isValidPrice } from '../../ui';
import { canPublish, copyLastMenu, groupDraft, matchesLastMenu, missingPrices, selectedItems, setPrice, toggleItem, toPublishItems, type Draft, type DraftItem, type MenuLine } from './menuLogic';
import { en } from '../../i18n/en';
import { track } from '../../lib/analytics';

/**
 * V-05 grid + V-06 price sheet. Tapping an unselected tile selects it and opens the price;
 * tapping a selected tile opens the price sheet where it can also be removed.
 */
export function MenuEditor({
  initial,
  lastMenu,
  onPublish,
  publishing,
  offlineNote,
  categories,
}: {
  initial: Draft;
  /** Most recent published menu before today (owner review 2026-11-21: "Last menu", not only yesterday's). */
  lastMenu: MenuLine[] | null;
  onPublish: (items: ReturnType<typeof toPublishItems>) => void;
  publishing: boolean;
  offlineNote?: string | null;
  /** Shop revamp §7: tiles grouped under these category headers. Without them (still loading) one flat grid. */
  categories?: Pick<Category, 'id' | 'name' | 'sort'>[] | null;
}) {
  const t = useTheme();
  const [draft, setDraft] = useState<Draft>(initial);
  const [editing, setEditing] = useState<string | null>(null);
  const [price, setPriceState] = useState(0);
  const [unit, setUnit] = useState<PriceUnit>('kg');
  const [toast, setToast] = useState<string | null>(null);

  const all = useMemo(() => Object.values(draft), [draft]);
  const selected = selectedItems(draft);
  const missing = missingPrices(draft);
  const groups = categories?.length ? groupDraft(all, categories, en.vendorOrders.otherCategory) : [{ id: 'all', name: '', items: all }];
  const rowsOf = (items: DraftItem[]) => {
    const rows: DraftItem[][] = [];
    for (let i = 0; i < items.length; i += 3) rows.push(items.slice(i, i + 3));
    return rows;
  };

  const open = (id: string) => {
    const d = draft[id]!;
    if (!d.selected) setDraft(toggleItem(draft, id));
    setPriceState(d.price ?? d.wasPrice ?? 0);
    setUnit(d.unit);
    setEditing(id);
  };
  const cur = editing ? draft[editing] : null;

  return (
    <View style={{ flex: 1 }}>
      <View style={{ gap: t.spacing.sm, marginBottom: t.spacing.sm }}>
        <Text variant="bodySmall" color="textSecondary">{en.vendor.usualCount(selected.length, all.length)}</Text>
        {/* UX-34: the fastest path to the 60-second menu. Fills the last menu's items and prices; never publishes. */}
        {lastMenu?.length && !matchesLastMenu(draft, lastMenu) ? (
          <Button
            size="xl"
            variant="secondary"
            label={en.vendor.lastMenu(lastMenu.length)}
            testID="copy-last-menu"
            onPress={() => {
              const r = copyLastMenu(draft, lastMenu);
              track('last_menu_copied', { copied: r.copied, last_menu_items: lastMenu.length });
              setDraft(r.draft);
              setToast(en.vendor.copied(r.copied));
            }}
          />
        ) : null}
      </View>
      {offlineNote ? <Banner kind="offline" message={offlineNote} /> : null}
      <View style={{ gap: t.spacing.md }}>
        {groups.map((g) => (
          <View key={g.id} style={{ gap: t.spacing.xs }} testID={`menu-group-${g.id}`}>
            {g.name ? <Text variant="sectionLabel" color="textSecondary" accessibilityRole="header" testID={`menu-group-title-${g.id}`}>{g.name}</Text> : null}
            {rowsOf(g.items).map((row, i) => (
              <View key={i} style={{ flexDirection: 'row', gap: t.spacing.xs }}>
                {row.map((d) => (
                  <ItemTile
                    key={d.itemId}
                    name={d.name}
                    state={d.selected ? (d.price != null ? 'priced' : 'selected') : 'unselected'}
                    price={d.price}
                    unit={d.unit}
                    wasPrice={d.wasPrice}
                    missingPrice={d.selected && !isValidPrice(d.price ?? 0)}
                    onPress={() => open(d.itemId)}
                  />
                ))}
                {Array.from({ length: 3 - row.length }).map((_, k) => (
                  <View key={`f${k}`} style={{ flex: 1 }} />
                ))}
              </View>
            ))}
          </View>
        ))}
      </View>
      <View style={{ gap: t.spacing.xs, marginTop: t.spacing.md }}>
        {missing.length ? <Text color="error" align="center" testID="missing-hint">{en.vendor.setPriceFor(missing.map((m) => m.name).join(', '))}</Text> : null}
        {toast ? <Snackbar kind="info" message={toast} /> : null}
        <Button
          size="xl"
          label={selected.length ? (publishing ? en.vendor.publishing : en.vendor.publish(selected.length)) : en.vendor.pickToPublish}
          disabled={!canPublish(draft)}
          loading={publishing}
          testID="publish"
          onPress={() => onPublish(toPublishItems(draft))}
        />
      </View>

      <BottomSheet
        visible={!!cur}
        onClose={() => setEditing(null)}
        testID="price-sheet"
        footer={
          cur ? (
            <View style={{ gap: t.spacing.xs }}>
              <Button
                size="xl"
                label={en.vendor.savePrice(formatPrice(price, unit))}
                disabled={!isValidPrice(price)}
                testID="save-price"
                onPress={() => {
                  setDraft(setPrice(draft, cur.itemId, price, unit));
                  setEditing(null);
                }}
              />
              <Button
                label={en.common.cancel}
                variant="tertiary"
                onPress={() => {
                  if (cur.price == null) setDraft(toggleItem(draft, cur.itemId));
                  setEditing(null);
                }}
              />
            </View>
          ) : null
        }
      >
        {cur ? (
          <View style={{ gap: t.spacing.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
              <ItemArt name={cur.name} size={48} />
              <Text variant="cardTitle">{cur.name}</Text>
            </View>
            <PriceStepper key={cur.itemId} price={price} unit={unit} wasPrice={cur.wasPrice} onChange={setPriceState} onUnitChange={setUnit} />
            {cur.selected && cur.price != null ? (
              <Button
                label={en.vendor.removeFromToday(cur.name)}
                variant="tertiary"
                onPress={() => {
                  setDraft(toggleItem(draft, cur.itemId));
                  setEditing(null);
                }}
              />
            ) : null}
          </View>
        ) : null}
      </BottomSheet>
    </View>
  );
}
