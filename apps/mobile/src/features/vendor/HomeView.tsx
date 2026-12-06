import { useState, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { BadgeCheck, Camera, ChevronRight, Eye, EyeOff, MoreVertical } from 'lucide-react-native';
import { formatRupees, formatIstTime, IST_OFFSET_MINUTES, openOrdersForStop, todayTakings, toIstDate, type VendorOrder } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Avatar, Banner, BottomSheet, Button, Card, Eyebrow, Icon, Skeleton, SkeletonBlock, Text } from '../../ui';
import { allStopsDone, currentStop, stopPhase, type TodayStop } from './arrival';
import type { DayMenu, MyVendor, VendorStats } from './api';
import { arriveStopFor, clockMinutes, dealOpen, istMinutes } from './homeLogic';
import { TakingOrdersPill } from './TakingOrders';
import { publicUrl } from '../../lib/storage';
import { en } from '../../i18n/en';

const h = en.vendorHome;

export type HomeActions = {
  onSetMenu: () => void;
  onEditMenu: () => void;
  onAddPhoto: () => void;
  onOpenLive: () => void;
  onSendDeal: () => void;
  onOrders: () => void;
  onArrive: (stop: TodayStop) => void;
  onStopMenu: (stop: TodayStop) => void;
  onWeek: () => void;
  onInsights: () => void;
  onShareQr: () => void;
  onTogglePause: () => void;
  onToggleHide: () => void;
};

export type NextStep = 'live' | 'orders' | 'set_menu' | 'done' | 'next_stop';

/**
 * Spec §6.2 (UX-31 kept): the one next step for the vendor, by state. Pure for tests.
 * New orders to answer come right after being live at a stop (they expire when the visit starts).
 */
export function nextAction(o: { published: boolean; live: boolean; done: boolean; newOrders?: number }): NextStep {
  if (o.live) return 'live';
  if (o.newOrders) return 'orders';
  if (!o.published) return 'set_menu';
  if (o.done) return 'done';
  return 'next_stop';
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayLabel = (d: Date) => {
  const ist = new Date(d.getTime() + IST_OFFSET_MINUTES * 60000);
  return `${DAYS[ist.getUTCDay()]}, ${ist.getUTCDate()} ${MONTHS[ist.getUTCMonth()]}`;
};
/** "08:00:00" → "8:00 AM" */
export function clockLabel(hhmm: string): string {
  const [hr = 0, m = 0] = hhmm.split(':').map(Number);
  return `${hr % 12 === 0 ? 12 : hr % 12}:${String(m).padStart(2, '0')} ${hr >= 12 ? 'PM' : 'AM'}`;
}
const clockShort = (hhmm: string) => clockLabel(hhmm).replace(/ (AM|PM)$/, '');

/** Attention slot: at most one banner, the rest behind "+n more" (spec §6.2). */
function AttentionSlot({ items }: { items: { key: string; node: ReactNode }[] }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  if (!items.length) return null;
  return (
    <View style={{ gap: t.spacing.xxs }} testID="home-attention">
      {items[0]!.node}
      {items.length > 1 ? (
        <Pressable accessibilityRole="button" onPress={() => setOpen(true)} hitSlop={8} style={{ alignSelf: 'flex-end', minHeight: t.layout.minTouch, justifyContent: 'center' }} testID="home-attention-more">
          <Text variant="label" color="accent">{h.moreAlerts(items.length - 1)}</Text>
        </Pressable>
      ) : null}
      <BottomSheet visible={open} onClose={() => setOpen(false)} title={h.alertsTitle} testID="home-attention-sheet">
        {items.map((i) => (
          <View key={i.key}>{i.node}</View>
        ))}
      </BottomSheet>
    </View>
  );
}

/** Next step card: one big card, one 56 dp button. */
function NextStepCard({ tone, eyebrow, title, body, cta, onPress, testID }: { tone: 'forest' | 'amber' | 'plain'; eyebrow?: string; title: string; body?: string; cta?: string; onPress?: () => void; testID: string }) {
  const t = useTheme();
  const c = t.colors;
  const forest = tone === 'forest';
  return (
    <View
      testID={testID}
      style={{
        backgroundColor: forest ? c.forest : tone === 'amber' ? c.dealAmberTint : c.surface,
        borderColor: tone === 'amber' ? c.dealAmber : c.border,
        borderWidth: forest ? 0 : t.layout.cardBorderWidth,
        borderRadius: t.radius.card,
        padding: t.spacing.md,
        gap: t.spacing.xs,
      }}
    >
      {eyebrow ? <Eyebrow onDark={forest}>{eyebrow}</Eyebrow> : null}
      <Text variant="cardTitle" color={forest ? 'onForest' : 'textPrimary'} accessibilityRole="header">{title}</Text>
      {body ? <Text variant="bodySmall" color={forest ? 'onForestMuted' : 'textSecondary'}>{body}</Text> : null}
      {cta && onPress ? <Button size="xl" variant={forest ? 'accent' : 'primary'} label={cta} onPress={onPress} testID={`${testID}-cta`} style={{ marginTop: t.spacing.xxs }} /> : null}
    </View>
  );
}

function TakingsCard({ orders, now, hidden, onToggleHide, onInsights, onShareQr }: { orders: VendorOrder[] | undefined; now: Date; hidden: boolean; onToggleHide: () => void; onInsights: () => void; onShareQr: () => void }) {
  const t = useTheme();
  const k = todayTakings(orders ?? [], toIstDate(now));
  const money = (n: number) => (hidden ? h.hidden : formatRupees(n));
  return (
    <Card onPress={onInsights} testID="home-takings" accessibilityLabel={`${h.today}. ${hidden ? h.hidden : formatRupees(k.delivered)}. ${h.takingsHint}`} style={{ gap: t.spacing.xxs }}>
      <View style={styles.row}>
        <Text variant="caption" weight="600" color="textSecondary" style={styles.flex}>{h.today}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={hidden ? h.showA11y : h.hideA11y}
          onPress={onToggleHide}
          hitSlop={12}
          testID="home-hide-amounts"
          style={[styles.row, { gap: t.spacing.xxs, minHeight: t.layout.minTouch, paddingLeft: t.spacing.sm }]}
        >
          <Icon icon={hidden ? Eye : EyeOff} size={16} color="textSecondary" />
          <Text variant="caption" color="textSecondary">{hidden ? h.show : h.hide}</Text>
        </Pressable>
      </View>
      <Text variant="display" testID="home-takings-amount">{money(k.delivered)}</Text>
      {k.orders ? (
        <>
          <Text variant="bodySmall" color="textSecondary">{h.takingsLine(k.orders, k.deliveredCount, k.toHandOver)}</Text>
          {k.expected ? <Text variant="caption" weight="400" color="textSecondary" testID="home-expected">{h.expectedLine(money(k.expected))}</Text> : null}
        </>
      ) : (
        <>
          <Text variant="bodySmall" color="textSecondary">{h.noOrdersYet}</Text>
          <Button variant="secondary" label={h.shareQr} onPress={onShareQr} testID="home-share-qr" />
        </>
      )}
    </Card>
  );
}

function RouteRow({ s, now, orders, onArrive, arriveFor, onMenu, last }: { s: TodayStop; now: Date; orders: VendorOrder[]; onArrive: (s: TodayStop) => void; arriveFor: TodayStop | null; onMenu: (s: TodayStop) => void; last: boolean }) {
  const t = useTheme();
  const c = t.colors;
  const phase = stopPhase(s, now);
  const date = toIstDate(now);
  const open = openOrdersForStop(orders, s.stopId, date);
  const handed = orders.filter((o) => o.stop_id === s.stopId && o.slot_date === date && o.status === 'delivered').length;
  const isNext = !!arriveFor && arriveFor.stopId === s.stopId;
  const sub =
    phase === 'skipped' ? h.stopSkipped
      : phase === 'done' ? h.stopDone(handed)
        : phase === 'current' ? h.stopNow
          : [open ? h.stopOrders(open) : null, h.stopFollowers(s.followers)].filter(Boolean).join(' · ');
  const dot = phase === 'done' ? c.accent : phase === 'current' || isNext ? c.dealAmber : phase === 'skipped' ? c.error : c.border;
  return (
    <View testID={`route-${s.stopId}`} style={{ gap: t.spacing.xs, paddingVertical: t.spacing.sm, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth * 2, borderBottomColor: c.divider, opacity: phase === 'done' || phase === 'skipped' ? 0.7 : 1 }}>
      <View style={[styles.row, { gap: t.spacing.sm }]}>
        <Text variant="price" color="textSecondary" style={{ width: 48 }}>{clockShort(s.windowStart)}</Text>
        <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: phase === 'upcoming' && !isNext ? 'transparent' : dot, borderWidth: 2, borderColor: dot }} />
        <View style={styles.flex}>
          <Text variant="label">{`${s.societyName} · ${s.gateName}`}</Text>
          <Text variant="caption" weight="400" color={phase === 'skipped' ? 'error' : phase === 'current' ? 'accent' : 'textSecondary'}>{sub}</Text>
        </View>
        {phase === 'upcoming' || phase === 'skipped' ? (
          <Pressable accessibilityRole="button" accessibilityLabel={h.stopMenuA11y(s.societyName)} onPress={() => onMenu(s)} hitSlop={8} testID={`route-menu-${s.stopId}`} style={{ minWidth: t.layout.minTouch, minHeight: t.layout.minTouch, alignItems: 'center', justifyContent: 'center' }}>
            <Icon icon={MoreVertical} color="textSecondary" />
          </Pressable>
        ) : null}
      </View>
      {isNext ? <Button size="xl" label={h.arrived} onPress={() => onArrive(s)} testID={`route-arrive-${s.stopId}`} /> : null}
    </View>
  );
}

/**
 * Vendor Home (spec §6.2, replaces V-04 Today): header with Taking orders, one attention banner, the next step,
 * today's takings, today's route, the menu and the evening deal. Pure view for tests.
 */
export function HomeView({
  vendor,
  menu,
  stops,
  stats,
  orders,
  loading,
  now = new Date(),
  openCount = 0,
  newOrders = 0,
  hideAmounts = false,
  paused = false,
  pauseBusy = false,
  pauseError = null,
  attention = [],
  actions,
}: {
  vendor: MyVendor | null | undefined;
  menu: DayMenu | null | undefined;
  stops: TodayStop[] | undefined;
  stats: VendorStats | undefined;
  orders: VendorOrder[] | undefined;
  loading: boolean;
  now?: Date;
  openCount?: number;
  newOrders?: number;
  hideAmounts?: boolean;
  paused?: boolean;
  pauseBusy?: boolean;
  /** Changing "Taking orders" failed: shown right under the header. */
  pauseError?: string | null;
  attention?: { key: string; node: ReactNode }[];
  actions: HomeActions;
}) {
  const t = useTheme();
  if (loading) {
    return (
      <View testID="home-loading" style={{ gap: t.spacing.md }}>
        <View style={[styles.row, { gap: t.spacing.sm }]}>
          <Skeleton width={44} height={44} round />
          <View style={{ flex: 1, gap: t.spacing.xxs }}>
            <Skeleton width="60%" height={16} />
            <Skeleton width="40%" height={12} />
          </View>
        </View>
        <Skeleton height={150} />
        <Skeleton height={110} />
        <SkeletonBlock kind="list" count={2} />
      </View>
    );
  }
  const all = stops ?? [];
  const live = currentStop(all, now);
  const published = !!menu?.publishedAt && (menu?.lines.length ?? 0) > 0;
  const done = allStopsDone(all, now);
  const arriveFor = arriveStopFor(all, now);
  const next = all.find((s) => stopPhase(s, now) === 'upcoming') ?? null;
  const step = nextAction({ published, live: !!live, done, newOrders });
  const photoUrl = publicUrl('stock-photos', menu?.stockPhotoPath);
  const soldOut = menu?.lines.filter((l) => l.soldOut).length ?? 0;
  const showDeal = published && dealOpen(done, now) && !menu?.lines.some((l) => l.dealPrice != null);
  const verified = vendor?.status === 'verified';
  const stepArrives = step === 'next_stop' && verified && !!next && arriveFor?.stopId === next.stopId;
  const firstVisit = (orders ?? []).filter((o) => o.status === 'placed' && Date.parse(o.slot_start) > now.getTime()).sort((a, b) => Date.parse(a.slot_start) - Date.parse(b.slot_start))[0];

  const nextCard =
    step === 'live' && live ? (
      <NextStepCard tone="forest" testID="home-step-live" eyebrow={en.vendor.liveAtGate} title={h.liveTitle(`${live.societyName}, ${live.gateName}`)} body={h.liveBody(formatIstTime(live.arrivedAt!), openCount)} cta={h.openLive} onPress={actions.onOpenLive} />
    ) : step === 'orders' ? (
      <NextStepCard
        tone="amber"
        testID="home-step-orders"
        eyebrow={h.nextStep}
        title={firstVisit ? h.newOrdersTitle(newOrders, firstVisit.society_name.replace(/\s+(Residency|Society)$/i, '')) : h.newOrdersTitleMany(newOrders)}
        body={firstVisit ? h.replyBy(formatIstTime(firstVisit.cutoff_at)) : undefined}
        cta={h.answerOrders}
        onPress={actions.onOrders}
      />
    ) : step === 'set_menu' ? (
      <NextStepCard tone="forest" testID="home-step-menu" eyebrow={h.nextStep} title={h.setPricesTitle} body={h.setPricesBody(stats?.followers ?? 0)} cta={h.setMenu} onPress={actions.onSetMenu} />
    ) : step === 'done' ? (
      <NextStepCard tone="plain" testID="home-step-done" title={h.doneTitle} body={h.doneBody} cta={showDeal ? h.dealCta : undefined} onPress={actions.onSendDeal} />
    ) : next ? (
      <NextStepCard
        tone={arriveFor ? 'forest' : 'plain'}
        testID="home-step-next-stop"
        eyebrow={h.nextStopEyebrow(Math.max(0, clockMinutes(next.windowStart) - istMinutes(now)))}
        title={h.nextStopTitle(`${next.societyName}, ${next.gateName}`, clockLabel(next.windowStart))}
        body={arriveFor ? h.nextStopBody(openOrdersForStop(orders ?? [], next.stopId, toIstDate(now)), next.followers) : h.laterStopBody}
        cta={stepArrives ? h.arrived : undefined}
        onPress={() => actions.onArrive(next)}
      />
    ) : (
      <NextStepCard tone="plain" testID="home-step-no-stops" title={h.noMoreStops} />
    );

  return (
    <View testID="home-view" style={{ gap: t.spacing.md }}>
      <View style={[styles.row, { gap: t.spacing.sm }]}>
        <Avatar name={vendor?.display_name ?? ''} uri={publicUrl('vendor-photos', vendor?.photo_path)} size={44} />
        <View style={styles.flex}>
          <View style={[styles.row, { gap: t.spacing.xxs }]}>
            <Text variant="label" weight="700" numberOfLines={1} accessibilityRole="header" style={{ flexShrink: 1 }}>{vendor?.display_name ?? ''}</Text>
            {vendor?.status === 'verified' ? <Icon icon={BadgeCheck} size={16} color="accent" /> : null}
          </View>
          <Text variant="caption" weight="400" color="textSecondary">{dayLabel(now)}</Text>
        </View>
        <TakingOrdersPill paused={paused} busy={pauseBusy} onPress={actions.onTogglePause} />
      </View>

      {pauseError ? <Banner kind="error" message={pauseError} testID="pause-error" /> : null}
      <AttentionSlot items={attention} />
      {nextCard}

      <TakingsCard orders={orders} now={now} hidden={hideAmounts} onToggleHide={actions.onToggleHide} onInsights={actions.onInsights} onShareQr={actions.onShareQr} />

      <Card testID="home-route" style={{ paddingVertical: t.spacing.xs }}>
        <View style={[styles.row, { minHeight: t.layout.minTouch }]}>
          <Text variant="caption" weight="600" color="textSecondary" style={styles.flex}>{h.route}</Text>
          <Pressable accessibilityRole="button" onPress={actions.onWeek} hitSlop={8} style={[styles.row, { minHeight: t.layout.minTouch, gap: t.spacing.xxs }]} testID="home-week">
            <Text variant="label" color="accent">{h.fullWeek}</Text>
            <Icon icon={ChevronRight} size={16} color="accent" />
          </Pressable>
        </View>
        {all.length === 0 ? (
          <Text variant="bodySmall" color="textSecondary" style={{ paddingBottom: t.spacing.sm }}>{verified ? h.noStopsToday : h.noStopsYet}</Text>
        ) : (
          all.map((s, i) => <RouteRow key={s.stopId} s={s} now={now} orders={orders ?? []} onArrive={actions.onArrive} arriveFor={verified && !stepArrives ? arriveFor : null} onMenu={actions.onStopMenu} last={i === all.length - 1} />)
        )}
      </Card>

      {published ? (
        <Card testID="home-menu" onPress={actions.onEditMenu} accessibilityLabel={`${h.menuLive(menu!.lines.length)}. ${h.edit}`}>
          <View style={[styles.row, { gap: t.spacing.sm }]}>
            {photoUrl ? (
              <Pressable accessibilityRole="button" accessibilityLabel={h.changePhoto} onPress={actions.onAddPhoto} testID="home-photo-change" style={{ minWidth: t.layout.minTouch, minHeight: t.layout.minTouch, justifyContent: 'center' }}>
                <Image source={{ uri: photoUrl }} style={{ width: 48, height: 48, borderRadius: t.radius.tile, backgroundColor: t.colors.surface2 }} accessibilityIgnoresInvertColors />
              </Pressable>
            ) : null}
            <View style={styles.flex}>
              <Text variant="label">{h.menuLive(menu!.lines.length)}</Text>
              <Text variant="caption" weight="400" color="textSecondary">{h.menuSub(soldOut, formatIstTime(menu!.updatedAt))}</Text>
            </View>
            <Text variant="label" color="accent">{h.edit}</Text>
          </View>
        </Card>
      ) : null}

      {published && !photoUrl ? (
        <Card testID="home-photo" onPress={actions.onAddPhoto} accessibilityLabel={`${h.freshPhotoTitle}. ${h.freshPhotoBody}`}>
          <View style={[styles.row, { gap: t.spacing.sm }]}>
            <View style={{ width: 48, height: 48, borderRadius: t.radius.tile, backgroundColor: t.colors.primaryTint, alignItems: 'center', justifyContent: 'center' }}>
              <Icon icon={Camera} color="primary" />
            </View>
            <View style={styles.flex}>
              <Text variant="label">{h.freshPhotoTitle}</Text>
              <Text variant="caption" weight="400" color="textSecondary">{h.freshPhotoBody}</Text>
            </View>
          </View>
        </Card>
      ) : null}

      {showDeal && step !== 'done' ? (
        <Card testID="home-deal" tint="amber" style={{ gap: t.spacing.xs }}>
          <Eyebrow>{h.dealEyebrow}</Eyebrow>
          <Text variant="cardTitle">{h.dealTitle(stats?.followers ?? 0)}</Text>
          <Text variant="bodySmall" color="textSecondary">{h.dealBody}</Text>
          {/* filled, so it stands out from the amber card (an outline button looked like part of the card) */}
          <Button label={h.dealCta} onPress={actions.onSendDeal} testID="home-deal-cta" />
        </Card>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center' }, flex: { flex: 1 } });
