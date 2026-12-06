import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { CircleCheck, Circle, DoorOpen, Store } from 'lucide-react-native';
import { useQueryClient } from '@tanstack/react-query';
import {
  addressLine,
  cutoffPhrase,
  doorAddressSchema,
  formatAmount,
  formatPrice,
  hasWeighedItems,
  lineTotal,
  motion,
  ORDER_LIMITS,
  placeOrderSchema,
  slotDayLabel,
  slotWindowLabel,
  stepQty,
  toIstDate,
  type Fulfilment,
  type ShopVendor,
} from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Banner, Button, EmptyState, Icon, Screen, SkeletonBlock, SlotTile, Snackbar, Text, TextInput, TopAppBar } from '../../ui';
import { useCart } from '../cart/CartProvider';
import { placeOrder, orderKeys, type PlaceOrderResult } from '../orders/api';
import { addressKeys, saveAddress } from '../address/api';
import { AppErrorException } from '../../lib/errors';
import { newClientId } from '../../lib/ids';
import { AddControl } from './AddControl';
import { ProductImage } from './ProductImage';
import { useAddressFor, useOrderSlots, useShopVendor } from './hooks';
import { clientIdFor, firstName, pickSlot, slotKey, soldOutBlocksSlot } from './logic';
import { useMembershipGate } from '../membership/gate';
import { en } from '../../i18n/en';
import { bucket, track } from '../../lib/analytics';
import { reportError } from '../../lib/monitoring';

export type CheckoutNav = {
  back: () => void;
  home: () => void;
  addMore: (vendorId: string) => void;
  placed: (r: PlaceOrderResult, vendorName: string) => void;
};

const errorCode = (e: unknown) => (e instanceof AppErrorException ? e.appError.code : 'unknown');
const errorMessage = (e: unknown) => (e instanceof AppErrorException ? e.message : en.errors.unknown);

/**
 * Cart + checkout on one screen (spec §4.7–4.8): lines with steppers, When (visit slots), How (pickup / door),
 * note, bill details and Place order. The server re-checks everything (place_order); this screen keeps the
 * buyer from sending what it would refuse and explains each refusal.
 */
export function CheckoutView({ societyId, nav, now: nowProp }: { societyId: string | null; nav: CheckoutNav; now?: Date }) {
  const t = useTheme();
  const qc = useQueryClient();
  const cartApi = useCart();
  const cart = cartApi.cart;
  const vendorQ = useShopVendor(cart?.vendorId, cart?.societyId ?? null);
  const slotsQ = useOrderSlots(cart?.vendorId, cart?.societyId);
  const { address, refetch: refetchAddresses } = useAddressFor(cart?.societyId ?? null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [fulfilment, setFulfilment] = useState<Fulfilment>('pickup');
  const [note, setNote] = useState('');
  // null = not typed yet: show what the saved address has
  const [towerInput, setTower] = useState<string | null>(null);
  const [flatInput, setFlat] = useState<string | null>(null);
  const [flatError, setFlatError] = useState<string | null>(null);
  const [savingFlat, setSavingFlat] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Membership gate (spec 2026-12-05 §7): Place order opens the sheet; paying places the same order.
  const gate = useMembershipGate('buyer');
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const client = useRef<{ cartKey: string; id: string } | null>(null);
  const now = nowProp ?? new Date();

  // On open (and after an item_unavailable refusal): fetch the vendor's current menu, bring the cart in line with
  // it (prices may have changed since the items were added) and say which items were dropped.
  const refetchVendor = vendorQ.refetch;
  const syncWithMenu = cartApi.syncWithMenu;
  const applyMenu = useCallback(
    (p: ShopVendor | undefined) => {
      if (!p?.available) return;
      const dropped = syncWithMenu(p.vendor.id, p.shop_menu?.items ?? []);
      if (dropped.length) track('cart_items_dropped', { vendor_id: p.vendor.id, count: dropped.length });
      if (dropped.length) setToast(en.shop.droppedToast(dropped.join(', ')));
    },
    [syncWithMenu],
  );
  const refreshMenu = useCallback(() => refetchVendor().then((r) => applyMenu(r.data)), [refetchVendor, applyMenu]);
  const vendorId = cart?.vendorId;
  useEffect(() => {
    if (!vendorId) return;
    refetchVendor()
      .then((r) => applyMenu(r.data))
      .catch(() => undefined);
  }, [vendorId, refetchVendor, applyMenu]);
  const page = vendorQ.data;

  // Funnel step: the cart/checkout was opened with something in it (once per vendor cart).
  const viewed = useRef<string | null>(null);
  const lineCount = cart?.lines.length ?? 0;
  useEffect(() => {
    if (!vendorId || !lineCount || viewed.current === vendorId) return;
    viewed.current = vendorId;
    track('checkout_viewed', { vendor_id: vendorId, lines: lineCount, total: cartApi.total, total_bucket: bucket(cartApi.total, [50, 100, 200, 500, 1000]) });
  }, [vendorId, lineCount, cartApi.total]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), motion.undoMs);
    return () => clearTimeout(id);
  }, [toast]);

  const header = <TopAppBar title={en.shop.cartTitle} onBack={nav.back} />;

  if (!cartApi.ready) {
    return (
      <Screen header={header}>
        <SkeletonBlock kind="list" count={3} />
      </Screen>
    );
  }
  if (!cart || !cart.lines.length) {
    return (
      <Screen header={header}>
        <EmptyState testID="cart-empty" illustration="crate" title={en.shop.cartEmptyTitle} body={en.shop.cartEmptyBody} actionLabel={en.shop.startShopping} onAction={nav.home} />
      </Screen>
    );
  }

  const first = firstName(cart.vendorName);
  const tower = towerInput ?? address?.tower ?? '';
  const flat = flatInput ?? address?.flat_no ?? '';
  const otherSociety = !!societyId && societyId !== cart.societyId;
  const vendorGone = !!page && (!page.available || !page.serves_society);
  const menuItems = page?.available ? (page.shop_menu?.items ?? []) : [];
  const soldOutNames = cart.lines.filter((l) => menuItems.some((m) => m.item_id === l.itemId && m.sold_out)).map((l) => l.name);
  const slots = slotsQ.data ?? [];
  const allowed = (s: { date: string }) => !soldOutBlocksSlot(s.date, soldOutNames, now);
  const slot = pickSlot(slots, chosen, allowed);
  const blockedToday = slots.some((s) => !allowed(s));
  const deliveryAvailable = page?.available ? page.vendor.delivery_available : cart.deliveryAvailable;
  const how: Fulfilment = fulfilment === 'door' && deliveryAvailable ? 'door' : 'pickup';
  const needsFlat = how === 'door' && !address?.flat_no;
  const total = cartApi.total;
  // Paused vendors: the server leaves today's visits out of the slots, so the buyer just picks a later one.
  const ordersPaused = !!page && page.available && !!page.orders_paused;
  const canPlace = !!slot && !needsFlat && !otherSociety && !vendorGone && !submitting;

  const saveFlat = async () => {
    const parsed = doorAddressSchema.safeParse({ society_id: cart.societyId, label: address?.label ?? null, tower: tower.trim() || null, flat_no: flat });
    if (!parsed.success) {
      setFlatError(parsed.error.issues[0]?.message ?? en.errors.address_incomplete);
      return;
    }
    setFlatError(null);
    setSavingFlat(true);
    try {
      await saveAddress(parsed.data);
      track('address_saved', { context: 'checkout', has_tower: !!parsed.data.tower });
      await qc.invalidateQueries({ queryKey: addressKeys.all });
      await refetchAddresses();
    } catch (e) {
      setFlatError(errorMessage(e));
    } finally {
      setSavingFlat(false);
    }
  };

  const submit = async (opts: { member?: boolean } = {}) => {
    if (!slot) return;
    setError(null);
    const parsed = placeOrderSchema.safeParse({
      vendor_id: cart.vendorId,
      society_id: cart.societyId,
      stop_id: slot.stop_id,
      date: slot.date,
      fulfilment: how,
      items: cart.lines.map((l) => ({ item_id: l.itemId, unit: l.unit, qty: l.qty })),
      note: note.trim() || null,
    });
    if (!parsed.success) {
      track('order_failed', { vendor_id: cart.vendorId, reason_code: 'validation' });
      setError(parsed.error.issues[0]?.message ?? en.errors.invalid_items);
      return;
    }
    if (gate.blocked && !opts.member) {
      gate.openFor(() => void submit({ member: true }));
      return;
    }
    // Same cart → same key, so a retry after a lost answer returns the same order (no duplicate).
    client.current = clientIdFor(client.current, cart.updatedAt, newClientId);
    setSubmitting(true);
    try {
      const r = await placeOrder(parsed.data, client.current.id);
      track('order_placed', {
        order_id: r.order_id,
        vendor_id: cart.vendorId,
        lines: cart.lines.length,
        total,
        total_bucket: bucket(total, [50, 100, 200, 500, 1000]),
        fulfilment: how,
        visit_today: slot.date === toIstDate(now),
        has_note: !!note.trim(),
        weighed_items: hasWeighedItems(cart.lines),
      });
      client.current = null;
      cartApi.clear();
      qc.invalidateQueries({ queryKey: orderKeys.all });
      nav.placed(r, cart.vendorName);
    } catch (e) {
      const code = errorCode(e);
      if (code === 'membership_required') {
        void gate.refetch();
        gate.openFor(() => void submit({ member: true }));
        return;
      }
      track('order_failed', { vendor_id: cart.vendorId, reason_code: code });
      if (code === 'unknown') reportError(e, 'checkout.place_order', { vendor_id: cart.vendorId, lines: cart.lines.length });
      setError(errorMessage(e));
      if (code === 'slot_closed') {
        setChosen(null);
        await slotsQ.refetch();
      } else if (code === 'item_unavailable') {
        await refreshMenu();
      } else if (code === 'door_unavailable') {
        setFulfilment('pickup');
        await vendorQ.refetch();
      } else if (code === 'address_incomplete') {
        await refetchAddresses();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const optionRow = (key: Fulfilment, title: string, body: string, icon: typeof Store) => {
    const selected = how === key;
    return (
      <Pressable
        key={key}
        testID={`how-${key}`}
        accessibilityRole="radio"
        accessibilityState={{ selected, checked: selected }}
        accessibilityLabel={`${title}. ${en.shop.free}`}
        onPress={() => {
          track('fulfilment_selected', { fulfilment: key });
          setFulfilment(key);
        }}
        style={[
          styles.row,
          {
            minHeight: t.layout.minTouch + t.spacing.md,
            gap: t.spacing.sm,
            paddingHorizontal: t.spacing.md,
            paddingVertical: t.spacing.sm,
            borderRadius: t.radius.card,
            borderWidth: 2,
            borderColor: selected ? t.colors.primary : t.colors.border,
            backgroundColor: selected ? t.colors.primaryTint : t.colors.surface,
          },
        ]}
      >
        <Icon icon={selected ? CircleCheck : Circle} size={22} color={selected ? 'primary' : 'textMuted'} />
        <Icon icon={icon} size={20} color="textSecondary" />
        <View style={styles.flex}>
          <Text variant="label" weight="600" color={selected ? 'onPrimaryTint' : 'textPrimary'}>{title}</Text>
          <Text variant="caption" weight="400" color="textSecondary">{body}</Text>
        </View>
        <Text variant="caption" color="accent">{en.shop.free}</Text>
      </Pressable>
    );
  };

  return (
    <Screen
      header={header}
      footer={
        <View style={{ gap: t.spacing.xs }}>
          {gate.blocked ? <Text variant="caption" weight="400" color="textSecondary" align="center" testID="membership-needed">{en.membership.neededToOrder}</Text> : null}
          <Button label={en.shop.placeOrder} size="xl" onPress={() => void submit()} disabled={!canPlace} loading={submitting} testID="place-order" />
        </View>
      }
      testID="checkout"
    >
      {otherSociety ? (
        <View testID="other-society" style={[{ backgroundColor: t.colors.dealAmberTint, borderRadius: t.radius.button, padding: t.spacing.md, gap: t.spacing.xs }]}>
          <Text variant="label" color="dealAmberText">{en.shop.otherSocietyTitle}</Text>
          <Text variant="caption" weight="400" color="dealAmberText">{en.shop.otherSocietyBody}</Text>
          <Button label={en.shop.clearCart} variant="secondary" fullWidth={false} onPress={() => {
            track('cart_cleared', { vendor_id: cart.vendorId, lines: cart.lines.length, reason: 'other_society' });
            cartApi.clear();
          }} testID="clear-cart" />
        </View>
      ) : null}
      {ordersPaused && !vendorGone && !otherSociety ? (
        <View testID="checkout-paused" style={[{ backgroundColor: t.colors.dealAmberTint, borderRadius: t.radius.button, padding: t.spacing.md, gap: t.spacing.xxs }]}>
          <Text variant="label" color="dealAmberText">{en.shop.ordersPausedTitle(first)}</Text>
          <Text variant="caption" weight="400" color="dealAmberText">{en.shop.ordersPausedBody}</Text>
        </View>
      ) : null}
      {vendorGone && !otherSociety ? (
        <View testID="vendor-gone" style={[{ backgroundColor: t.colors.errorTint, borderRadius: t.radius.button, padding: t.spacing.md, gap: t.spacing.xs }]}>
          <Text variant="label" color="onErrorTint">{en.shop.vendorGoneTitle}</Text>
          <Text variant="caption" weight="400" color="onErrorTint">{en.shop.vendorGoneBody}</Text>
          <Button label={en.shop.clearCart} variant="secondary" fullWidth={false} onPress={() => {
            track('cart_cleared', { vendor_id: cart.vendorId, lines: cart.lines.length, reason: 'vendor_unavailable' });
            cartApi.clear();
          }} testID="clear-cart-vendor" />
        </View>
      ) : null}

      {/* 1. items */}
      <View style={{ gap: t.spacing.sm }}>
        <Text variant="sectionTitle" accessibilityRole="header">{en.shop.from(cart.vendorName)}</Text>
        {cart.lines.map((l) => (
          <View key={l.itemId} style={[styles.row, { gap: t.spacing.sm }]} testID={`line-${l.itemId}`}>
            <ProductImage name={l.name} path={l.imagePath} size={44} />
            <View style={styles.flex}>
              <Text variant="label" numberOfLines={2}>{l.name}</Text>
              <Text variant="caption" weight="400" color="textSecondary">{formatPrice(l.price, l.unit)}</Text>
            </View>
            <View style={{ width: 132, gap: t.spacing.xxs, alignItems: 'flex-end' }}>
              <AddControl
                testID={`line-${l.itemId}`}
                name={l.name}
                unit={l.unit}
                qty={l.qty}
                onAdd={() => undefined}
                onStep={(dir) => cartApi.setQty(l.itemId, stepQty(l.unit, l.qty, dir))}
              />
              <Text variant="label" testID={`line-total-${l.itemId}`}>{formatAmount(lineTotal(l.price, l.qty))}</Text>
            </View>
          </View>
        ))}
        <Button label={en.shop.addMore} variant="tertiary" fullWidth={false} onPress={() => {
          track('checkout_add_more', { vendor_id: cart.vendorId });
          nav.addMore(cart.vendorId);
        }} testID="add-more" />
      </View>

      {/* 2. when */}
      <View style={{ gap: t.spacing.xs }}>
        <Text variant="sectionTitle" accessibilityRole="header">{en.shop.whenTitle}</Text>
        {slotsQ.isLoading ? (
          <SkeletonBlock kind="list" count={2} />
        ) : slotsQ.isError && !slotsQ.data ? (
          <Banner reveal={false} kind="error" message={en.errors.unknown} actionLabel={en.common.retry} onAction={() => slotsQ.refetch()} testID="slots-error" />
        ) : !slots.length ? (
          <Text variant="bodySmall" color="textSecondary" testID="no-slots">{en.shop.noSlots(first)}</Text>
        ) : (
          <View accessibilityRole="radiogroup" style={{ gap: t.spacing.xs }} testID="slot-list">
            <Text variant="caption" weight="400" color="textSecondary">{en.shop.whenHint(first)}</Text>
            {slots.map((s) => (
              <SlotTile
                key={slotKey(s)}
                testID={`slot-${s.stop_id}-${s.date}`}
                day={slotDayLabel(s.slot_start, now)}
                window={`${slotWindowLabel(s.slot_start, s.slot_end)} · ${s.gate_name}`}
                cutoff={en.shop.orderBy(cutoffPhrase(s.cutoff_at, now))}
                selected={!!slot && slotKey(s) === slotKey(slot)}
                disabled={!allowed(s)}
                onPress={() => setChosen(slotKey(s))}
              />
            ))}
            {blockedToday ? <Text variant="caption" color="error" testID="soldout-note">{en.shop.soldOutSlotNote(soldOutNames.join(', '))}</Text> : null}
          </View>
        )}
      </View>

      {/* 3. how */}
      <View style={{ gap: t.spacing.xs }} accessibilityRole="radiogroup">
        <Text variant="sectionTitle" accessibilityRole="header">{en.shop.howTitle}</Text>
        {optionRow('pickup', en.shop.pickupAt(slot?.gate_name ?? (page?.available ? page.next_visit?.gate_name : null) ?? en.shop.theGate), en.shop.pickupBody, Store)}
        {deliveryAvailable ? optionRow('door', en.shop.door, en.shop.doorBody(address ? addressLine(address) : ''), DoorOpen) : null}
        {needsFlat ? (
          <View testID="flat-form" style={{ gap: t.spacing.xs, padding: t.spacing.md, borderRadius: t.radius.card, backgroundColor: t.colors.surface, borderWidth: 1, borderColor: t.colors.border }}>
            <Text variant="label">{en.shop.flatTitle}</Text>
            <View style={[styles.row, { gap: t.spacing.xs, alignItems: 'flex-start' }]}>
              <View style={styles.flex}>
                <TextInput label={en.shop.towerLabel} placeholder={en.shop.towerPh} value={tower} onChangeText={setTower} maxLength={20} testID="tower-input" />
              </View>
              <View style={styles.flex}>
                <TextInput label={en.shop.flatLabel} placeholder={en.shop.flatPh} value={flat} onChangeText={setFlat} maxLength={20} error={flatError} testID="flat-input" />
              </View>
            </View>
            <Button label={en.shop.saveFlat} variant="secondary" onPress={saveFlat} loading={savingFlat} testID="save-flat" />
            <Text variant="caption" weight="400" color="textSecondary">{en.shop.addFlatFirst}</Text>
          </View>
        ) : null}
      </View>

      {/* 4. note */}
      <TextInput kind="multiline" label={en.shop.noteTitle} placeholder={en.shop.notePh} value={note} onChangeText={setNote} maxChars={ORDER_LIMITS.noteMaxChars} testID="note-input" />

      {/* 5. bill */}
      <View style={{ gap: t.spacing.xs, padding: t.spacing.md, borderRadius: t.radius.card, backgroundColor: t.colors.surface, borderWidth: 1, borderColor: t.colors.border }} testID="bill">
        <Text variant="sectionTitle" accessibilityRole="header">{en.shop.billTitle}</Text>
        <View style={[styles.row, styles.between]}>
          <Text variant="body">{en.shop.itemTotal}</Text>
          <Text variant="body" testID="bill-items">{formatAmount(total)}</Text>
        </View>
        <View style={[styles.row, styles.between]}>
          <Text variant="body">{en.shop.delivery}</Text>
          <Text variant="body" color="accent">{en.shop.free}</Text>
        </View>
        <View style={[styles.row, styles.between, { borderTopWidth: 1, borderTopColor: t.colors.divider, paddingTop: t.spacing.xs }]}>
          <Text variant="label" weight="700">{en.shop.total}</Text>
          <Text variant="price" testID="bill-total">{formatAmount(total)}</Text>
        </View>
        <Text variant="caption" weight="400" color="textSecondary">{en.shop.payCash(first)}</Text>
        {hasWeighedItems(cart.lines) ? <Text variant="caption" weight="400" color="textSecondary" testID="weight-note">{en.shop.weightNote}</Text> : null}
      </View>

      {error ? <Banner kind="error" message={error} testID="checkout-error" /> : null}
      {toast ? <Snackbar kind="info" message={toast} testID="cart-toast" /> : null}
      {gate.sheet}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  between: { justifyContent: 'space-between' },
  flex: { flex: 1, minWidth: 0 },
});
