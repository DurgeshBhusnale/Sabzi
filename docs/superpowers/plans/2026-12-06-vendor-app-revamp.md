# Vendor app revamp — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Ship the vendor revamp (Home · Orders · Menu · Account, live bar, Insights, ringing new-order pushes) plus two owner fixes: feedback messages always come into view and sit next to the action that caused them, and the daily stock photo is renamed.

**Architecture:** Mobile-only for PR 1–4 (reuses every RPC). PR 5 adds one migration (per-order vendor push), the `notify` kind, an Android `orders` channel and a bundled sound. Pure rules go in `packages/shared/src/vendorOrders.ts` (shared with the web portal) or feature `logic.ts` files, with Jest tests. Each PR: own branch from latest `main`, `pnpm verify`, security gate, PR, CI green, squash-merge, PROGRESS.md row.

**Tech stack:** Expo SDK 58 / React Native 0.88 / expo-router, TanStack Query, Supabase (Postgres, pgTAP, Deno edge functions), Jest + RNTL.

**Spec:** `docs/superpowers/specs/2026-12-06-vendor-app-revamp-design.md`. Owner decisions 2026-12-06: approve everything recommended, including the §10 recommendations (tiles in the morning then a list; takings on Home with hide; Stops leaves the tab bar; pause "for today" only). Q4 ringtone: a custom short Pheri chime bundled in the app. Every new order sends its own push (owner: "whenever a new order is placed, the vendor should get a notification"), replacing the 30-minute throttle.

## Global constraints
- Tokens only (`useTheme()`); vendor primary buttons ≥ 56 dp (`t.layout.vendorPrimaryHeight`), every touch target ≥ 48 dp.
- All strings in `apps/mobile/src/i18n/*.ts`; short, friendly Indian English; prices `₹40 / kg`.
- Times in IST via shared helpers; never show a buyer's phone.
- Don't edit migrations already on `main`; add new ones. pgTAP for each changed policy/RPC.
- Every screen keeps loading / empty / error / offline states.
- Old routes `/(vendor)/today`, `/(vendor)/stops`, `/(vendor)/me`, `/vendor/soldout`, `/vendor/items` keep working (redirect) for push taps and old links.

## Review focus
1. Accept all must never accept an order with a buyer note or in `price_changed` → test in `vendor-orders-revamp.test.tsx`.
2. A feedback message that mounts below or above the visible area scrolls into view → `scroll-reveal.test.tsx` with mocked measurements.
3. Takings count only today's (IST) delivered orders; `final_amount` wins over `total` → shared test.
4. Hand-over sort: pickup first, then tower then flat in natural order (B-2 before B-10), missing flat last → shared test.
5. Arrive button only for the stop whose window opens within 30 min or is open, never after it ended → `vendorHome` logic test.

---

## PR A — `fix-feedback-visibility` (owner fix: errors in view and in place)

### Task A1: Scroll-reveal for feedback
**Files:** create `apps/mobile/src/ui/ScrollReveal.tsx`; modify `src/ui/Screen.tsx`, `src/ui/BottomSheet.tsx`, `src/ui/Banner.tsx`, `src/ui/Snackbar.tsx`, `src/ui/TextInput.tsx`, `src/ui/index.ts`. Test `__tests__/scroll-reveal.test.tsx`.

**Interfaces (produces):**
- `ScrollRevealProvider({ scrollRef, children })`: tracks scroll offset (`onScroll` handler it returns via `useScrollRevealHandlers()`), viewport via `measureInWindow`.
- `useRevealOnShow(ref: RefObject<View>, key: unknown, enabled = true)`: when `key` becomes truthy or changes, after a frame measures `ref` and the scroll view in window coordinates; if the target is not fully inside the viewport (24 dp margin), `scrollTo({ y, animated: true })` so it is.
- `revealTarget(target: {y,h}, viewport: {y,h}, offset: number, margin = 24): number | null` — pure, exported for tests: `null` when visible; above → `offset + (target.y - viewport.y) - margin`; below → `offset + (target.y + target.h) - (viewport.y + viewport.h) + margin`; clamp ≥ 0.
- Banner reveals for kinds `error` and `success`, or when `reveal` prop is true. Snackbar always reveals. TextInput reveals when `error` turns non-empty. Works inside BottomSheet (its own provider).

- [ ] Test `revealTarget` (visible → null; above; below; clamp) and that a Banner `kind="error"` mounted inside `Screen` calls `scrollTo` when the mocked window measurements put it below the viewport.
- [ ] Implement; run `pnpm --filter mobile test -- scroll-reveal` → PASS.

### Task A2: Errors next to the action
**Files:** `src/features/account-shop/useReorder.tsx`, `OrderCard.tsx` (buyer), `OrdersView.tsx`, `BuyerProfileView.tsx`, `app/(buyer)/orders.tsx`, `app/(buyer)/profile*.tsx`, `app/buyer/orders/[id].tsx`, `OrderDetailView.tsx`. Test in `buyer-account.test.tsx`.
- `useReorder()` returns `{ reorder, busyId, dialog, notice: { orderId, message, kind, viewCart } | null, clearNotice }` instead of a top-of-screen `toast` node.
- Buyer `OrderCard` takes `notice?: { message; kind; actionLabel?; onAction? }` and renders `<Banner reveal>` directly **under its action buttons**. Cancel errors on the Orders tab also go to that card's notice; success toasts stay as snackbars.
- Order detail shows the reorder notice under the footer button.
- [ ] Test: reorder of an unavailable vendor shows the message inside `order-card-<id>` below the Reorder button, not in `orders-toast`.
- [ ] Sweep: every other `<Snackbar>` / error `<Banner>` already reveals via A1; move any error rendered far from its trigger (list in PR) next to it.
- [ ] `pnpm verify`; commit; PR; merge.

---

## PR B — `vendor-revamp-1-shell-home` (spec §6.1–6.3, 6.6–6.8, photo rename)

### Task B1: Shared + local rules
**Files:** `packages/shared/src/vendorOrders.ts` (+ test `packages/shared/src/vendorOrders.test.ts` or existing test file), `apps/mobile/src/features/vendor/homeLogic.ts` (+ `__tests__/vendor-home.test.ts`).
- `todayTakings(orders: VendorOrder[], today = toIstDate()): { delivered: number; deliveredCount: number; expected: number; toHandOver: number; orders: number }` — today's `slot_date`; delivered = Σ `final_amount ?? total` of `delivered`; expected = Σ total of `confirmed`; orders = delivered + not_delivered + confirmed + placed + price_changed.
- `arriveStopFor(stops: TodayStop[], now): TodayStop | null` — first not-skipped, not-arrived stop with window start − 30 min ≤ now < window end.
- `attentionItems(input): AttentionKey[]` ordered `not_verified, offline, unmarked, orders_paused, membership, notifications_blocked`; Home shows the first and "+n more".
- `ordersPerStop(orders, stopId, date): { open: number; toHandOver: number }`.

### Task B2: New tab shell + live bar
**Files:** `app/(vendor)/_layout.tsx`, new `app/(vendor)/home.tsx`, `orders.tsx` (unchanged content for now), new `app/(vendor)/menu.tsx` (wraps existing menu/items for now), new `app/(vendor)/account.tsx`; old `today.tsx`, `stops.tsx`, `me.tsx` become `<Redirect>` with `href: null`. New `src/features/vendor/LiveBar.tsx`. Remove `ArriveFab` usage (keep file? delete + its test lines).
- Tabs: `home` (House), `orders` (ClipboardList, badge = to answer), `menu` (Store, dot when not published → badge), `account` (UserRound).
- `LiveBar({ stop, opens, toHandOver, onOpen })` above the tab bar on every tab while `currentStop()` is set.
- `ArriveSheet` stays in the layout; opened from Home.

### Task B3: Home
**Files:** `src/features/vendor/HomeView.tsx` (replaces `TodayView.tsx`, keep `nextAction` exported from it or `homeLogic.ts`), `app/(vendor)/home.tsx`; tests in `vendor-screens.test.tsx` rewritten for Home.
- Header (photo, name ✓, date, Taking orders pill → confirm sheet → `setOrdersPaused`), one attention banner + "+n more" sheet, Next step card (states live/orders/set_menu/next_stop with **I've arrived** when `arriveStopFor`/done), takings card with eye toggle (AsyncStorage key `pheri.vendor.hideAmounts`), route timeline (rows with order chips, ⋮ → existing `SkipStopDialog`, Undo snackbar), menu card (photo thumb or fresh-photo tile), evening deal card (≥ 16:00 IST or all done, menu published).
- States: loading skeleton, offline, not verified, no stops, zero orders.

### Task B4: Account + Insights + What's new
**Files:** `src/features/vendor/AccountView.tsx`, `app/(vendor)/account.tsx`, `src/features/vendor/InsightsView.tsx`, `app/vendor/insights.tsx`, `src/features/vendor/insightsApi.ts` (`monthReport(month: string)` → `vendor_month_report`), `app/vendor/stops-week.tsx` (My stops & timings), `src/features/vendor/WhatsNewSheet.tsx`.
- Account: header card, tiles My QR / Reviews / Insights, membership row, Shop section (Business details, Home delivery + Buyers can call me switches → new `setVendorToggles({ delivery_available?, allow_calls? })` updating only those columns), My stops & timings, App section (Notifications, Appearance → settings, Help), Account section (Profile, Sign out via settings).
- Insights: month toggle (this/last), total + % vs previous month, day bars, by society, top items, followers block (moved from Me).
- What's new: 3 cards once per device (key `pheri.vendor.whatsNew.v1`).

### Task B5: Photo rename + restyle
- Strings: "Add today's photo" → **"Add a fresh photo"** (sub: "Show buyers your fresh stock or how you pack their orders. Optional."); "Today's photo added" → **"Fresh photo added"**; photo screen title → **"Fresh photo"**; buyer-facing "today's photo/No photo today" → "Fresh photo"/"No fresh photo today". Grep `photo` in `src/i18n`.
- Tests updated; `pnpm verify`; commit; PR; merge.

---

## PR C — `vendor-revamp-2-orders` (spec §6.4)

**Files:** `src/features/vendor-orders/VendorOrdersView.tsx` (rewrite), `OrderCard.tsx` (compact `NewOrderCard` + `OrderActionsSheet`), new `OrderDetailScreen` at `app/vendor/order/[id].tsx` + `src/features/vendor-orders/OrderDetailView.tsx`, new `AcceptAllSheet.tsx`, `PackView.tsx`, `HandOverView.tsx`; shared rules + tests.
- Shared: `bulkAcceptable(orders): { accept: VendorOrder[]; skipped: VendorOrder[] }` (only `placed` without buyer note); `handOverGroups(orders): { key: 'pickup' | string; title: string; orders: VendorOrder[] }[]` (pickup first, then by tower, natural flat order); `segmentCounts(orders, now)`.
- Visit chips (All + visits with work) above segments **New · Pack · Hand over · Past**. Pack = confirmed, visit not markable yet; Hand over = confirmed and `canMarkOrder`.
- Accept all: footer when ≥ 2 acceptable in the chosen visit → confirm sheet → sequential `answer_order` with progress text, per-order failure list + Retry.
- Pack: checklist (AsyncStorage `pheri.vendor.pack.<visitKey>`), "Bag by order" list with big order numbers.
- Hand over: grouped list, Delivered primary / Not delivered in row ⋯ (reuse `DeliveryList` mark logic), Mark all delivered.
- Card tap → order detail with timeline + actions.
- Tests: Accept all exclusions, failure report, hand-over order, pack ticks persist, detail actions. `pnpm verify`; PR; merge.

---

## PR D — `vendor-revamp-3-menu` (spec §6.5)

**Files:** `app/(vendor)/menu.tsx`, new `src/features/vendor/MenuTabView.tsx`, `MenuListRow.tsx`, reuse `MenuEditor` (unpublished), `MyItemsView` (My products segment), `menuLogic.ts` (`draftFromMenu`, `changeCount`), `app/vendor/menu.tsx` + `items.tsx` + `soldout.tsx` → redirect into the tab (with `?segment=`).
- Published: photo strip, search, category chips, list rows (price → `PriceStepper` sheet, In stock switch → `useSoldOut`), "Add items" → picker sheet of unselected usual items, sticky **Update menu (n changes)** → `publishMenu` (same membership/offline path as today), deal card ≥ 16:00.
- Tests; `pnpm verify`; PR; merge.

---

## PR E — `vendor-revamp-4-order-ring` (spec §7, owner: every new order notifies)

**Files:** migration `supabase/migrations/20261208000100_vendor_order_push.sql`, pgTAP `supabase/tests/31_vendor_order_push.test.sql`, `packages/shared/src/notifications.ts` (+ test), `supabase/functions/notify/handler.ts`, `supabase/functions/tests/notify_orders_test.ts`, `apps/mobile/src/features/notifications/NotificationsProvider.tsx`, `apps/mobile/app.json` (expo-notifications `sounds`), `apps/mobile/assets/sounds/new_order.wav` (generated chime), `apps/mobile/src/features/buyer/notificationCopy.ts` (route `vendor_new_order` → order detail), docs.
- Migration: `private.on_order_created()` enqueues `vendor_order_new` with the **order id** for every insert (no throttle); `notify_context` gains `vendor_order_new` (vendor recipient, order number/total/slot/society/buyer first name, line count).
- Shared: kind `vendor_new_order`; `vendorNewOrderMessage(buyer, total, slotStart, society, now)` → title "New order from Priya · ₹240", body "Green Park, today 6–8 PM. Accept it before your visit."; `channelFor('vendor_new_order') === 'orders'`; push allowed in quiet hours (transactional).
- App: channel `orders` (MAX importance, sound `new_order.wav`, vibration) created in `ensureAndroidChannels`.
- Requires a new native build (`eas build`); document in PR, PROGRESS, HANDOFF owner to-do.
- Tests: Deno handler test (kind, channel, message), shared tests, pgTAP (trigger enqueues per order, context shape, no phone). `pnpm verify`; CI (DB + functions jobs); PR; merge.

---

## After all PRs
- `docs/DECISIONS.md` entries (owner decisions above); `docs/PROGRESS.md` rows; spec status → approved; `docs/HANDOFF.md` owner to-do: new EAS build for the ring, then `eas update` with both commands from CLAUDE.md §3.1.
