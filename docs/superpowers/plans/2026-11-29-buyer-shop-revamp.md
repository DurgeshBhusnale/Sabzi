# Buyer Shop Revamp Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the buyer app into a Toing-style shop (product-first Home, vendor store pages, one-vendor cart, orders the vendor accepts), with categories and saved addresses.

**Architecture:** A **base** PR adds all database objects (categories, item fields, addresses, orders, RPCs, notifications), shared types/rules, and the mobile API + cart store, while the old request flow keeps working. Three parallel **lanes** then build the screens on top of the base contract; lane 3 finally removes the request flow.

**Tech Stack:** Supabase Postgres (RLS, `security definer` RPCs, pg_cron, pg_net), pgTAP, Deno edge function `notify`, Expo React Native + expo-router + TanStack Query, Zod, Jest/RNTL, Vitest, Next.js admin.

**Spec:** `docs/superpowers/specs/2026-11-29-buyer-shop-revamp-design.md`

## Global Constraints

- Never edit a migration already on `main`; add new files `supabase/migrations/20261129xxxxxx_*.sql`.
- Every RPC: `security definer set search_path = ''`, `revoke … from public, anon`, `grant … to authenticated` (service-role-only for notify contexts).
- Buyer phone numbers are never returned to vendors or other buyers; vendors see buyer name + address snapshot + note.
- Prices `numeric(7,2)` 1–999; money totals rounded to whole rupees; times stored UTC, shown IST.
- No fee rows anywhere; pickup and door delivery are both free.
- No "Popular" tags. Evening deal prices are display-only.
- One address per society; max 3 addresses; one primary.
- Strings in `apps/mobile/src/i18n/en.ts`; tokens only (no hard-coded colours/sizes); touch targets ≥ 48 dp, vendor primary buttons ≥ 56 dp.
- `pnpm verify` and `npx supabase test db` green before every push; Deno tests for `notify` changes.

## Review Focus

1. **Placing an order after the cutoff or for a past visit** → refused with `slot_closed`, never stored (pgTAP in Task B3).
2. **Item not on the vendor's current menu / sold out today for a today visit** → refused (`item_unavailable`), but a later-day visit accepts a today-sold-out item (pgTAP in B3).
3. **Retried place_order with the same client_id (offline / double tap)** → returns the same order, no duplicate (pgTAP in B3, Jest in B6).
4. **Door delivery when the vendor does not deliver or the address has no flat** → refused (`door_unavailable` / `address_incomplete`) (pgTAP in B3).
5. **Another buyer or another vendor touching an order** → `order_not_found`; vendor read model contains no phone (pgTAP in B3).

---

## Contract (used by every lane)

### Data
- `item_categories(id uuid, name text, slug text unique, image_path text null, sort int, active bool)`. Seed slugs: `vegetables, leafy-greens, fruits, exotic, sprouts-healthy, herbs-others`.
- `items.category_id uuid` (filled for all items; trigger defaults null → `vegetables`), `items.description text null (≤200)`.
- `price_unit` gains `pack`, `box`.
- `buyer_societies.label text null ('home'|'parents'|'other')`, `tower text null (≤20)`, `flat_no text null (≤20)`.
- `order_status` enum: `placed, price_changed, confirmed, rejected, cancelled, expired, delivered, not_delivered`.
- `orders` / `order_items` as spec §6; `orders.number` = 6-char code from `VENDOR_CODE_ALPHABET` shown as `#K7Q2M9`.

### RPCs (JSON shapes are the TypeScript types in `packages/shared/src/orders.ts`)
| RPC | Returns |
|---|---|
| `shop_home(p_society_id uuid)` | `ShopHome` |
| `shop_vendor(p_vendor_id uuid, p_society_id uuid)` | `ShopVendor` |
| `shop_search(p_society_id uuid, p_q text default null, p_category_id uuid default null)` | `ShopSearchItem[]` |
| `order_slots(p_vendor_id uuid, p_society_id uuid)` | `RequestSlot[]` (same shape as `request_slots`) |
| `place_order(p_vendor_id, p_society_id, p_stop_id, p_date date, p_fulfilment text, p_items jsonb, p_note text default null, p_client_id uuid default null)` | `{ order_id, number, status }` |
| `cancel_order(p_order_id uuid)` | void |
| `respond_to_price(p_order_id uuid, p_accept boolean)` | void |
| `my_orders()` | `OrderSummary[]` (last 60 days, newest first) |
| `order_detail(p_order_id uuid)` | `OrderDetail` (buyer or that vendor) |
| `report_order_not_received(p_order_id uuid)` | void |
| `vendor_orders(p_from date default ist_today()-1, p_to date default ist_today()+3)` | `VendorOrder[]` |
| `answer_order(p_order_id uuid, p_action text, p_note text default null, p_prices jsonb default null)` | `{ status }` — action `accept` \| `reject` \| `reprice`; prices `[{item_id, price}]` |
| `mark_order_delivery(p_order_ids uuid[], p_outcome text, p_reason request_miss_reason default null, p_final_amount numeric default null)` | int |
| `my_addresses()` | `Address[]` |
| `save_address(p_society_id uuid, p_label text, p_tower text, p_flat_no text)` | void (creates or updates; max 3) |
| `remove_address(p_society_id uuid)` | void (primary moves to the oldest remaining) |
| `item_categories_list()` | `Category[]` (active, by sort) |
| `admin_orders(p_from date, p_to date, p_status text default null, p_vendor uuid default null, p_society uuid default null)` | `AdminOrder[]` |

Errors (Postgres `raise exception` text): `slot_closed, item_unavailable, door_unavailable, address_incomplete, too_many_open_orders, too_many_lines, invalid_qty, order_not_found, order_closed, note_required, invalid_price, delivery_window_closed, dispute_closed, too_many_addresses`.

### Notifications (`notify` kinds)
- `order_update` (buyer; ref = order id): on vendor accept / reject / reprice-up / expiry / not_delivered / auto-reject.
- `vendor_order_update` (vendor): buyer cancelled; buyer accepted or declined a new price.
- `vendor_new_orders` (vendor ping, 30 min throttle via existing `private.request_pings`).
- Arrival: `stop_event` context adds buyers with a `confirmed` order for that stop's visit today (`order_buyer: true`); they get "Ramesh is at Gate 1 with your order" even without following or with arrival muted.
- Tap payloads: `{ order_id }` → buyer `/buyer/orders/[id]`, vendor `/(vendor)/orders`.

---

## Base (one PR: branch `claude/practical-einstein-5slq1j`)

### Task B1: Catalog migration (categories, item fields, units, addresses)

**Files:**
- Create: `supabase/migrations/20261129000100_price_units.sql` (enum values only)
- Create: `supabase/migrations/20261129000200_catalog_addresses.sql`
- Test: `supabase/tests/18_catalog_addresses.test.sql`

**Interfaces:** Produces tables/columns above, `item_categories_list`, `my_addresses`, `save_address`, `remove_address`, `admin` RLS on `item_categories` (select all authenticated, write `is_admin()`). Adds master items for fruits and sprouts (Banana, Apple, Papaya, Pomegranate, Orange, Guava, Watermelon, Sweet lime, Grapes, Mango, Moong sprouts, Matki sprouts, Mixed sprouts) with `on conflict do nothing`, and categorises every existing item by name.

- [ ] Write pgTAP: categories seeded (6), every approved item has a category, null category insert defaults to vegetables, `save_address` creates then updates, 4th address → `too_many_addresses`, label/tower/flat lengths validated, another buyer cannot read addresses, `remove_address` moves primary.
- [ ] Run `npx supabase db reset && npx supabase test db` → new file fails.
- [ ] Write the migrations.
- [ ] Re-run → all pass. Commit `feat(db): item categories, descriptions, pack/box units, address fields`.

### Task B2: Shop read models

**Files:** Create `supabase/migrations/20261129000300_shop_read.sql`; Test `supabase/tests/19_shop.test.sql`.

**Interfaces:** `shop_home`, `shop_vendor`, `shop_search`, `order_slots`, helper `public.shop_menu(p_vendor uuid)` → `{date, is_today, published_at, stock_photo_path, items: ShopItem[]}` using today's published menu else the latest published one (§5.2).

- [ ] pgTAP: home lists Ramesh/Sunita for Green Park with items carrying category_id; unverified vendor absent; shop_menu falls back to the last published menu with `is_today=false`; search "tom" finds Tomato with vendor name; category filter works; anon cannot execute.
- [ ] Implement; tests pass; commit `feat(db): shop home, vendor and search read models`.

### Task B3: Orders

**Files:** Create `supabase/migrations/20261129000400_orders.sql`; Test `supabase/tests/20_orders.test.sql`.

**Interfaces:** tables `orders`, `order_items`, enum `order_status`, enum `order_fulfilment ('pickup','door')`, all order RPCs in the contract, triggers: skip/not_going/vendor status change/account deletion → auto-reject or cancel (spec §5.6), pg_cron `orders-expire` every 10 min sets `expired` (reads also derive it).

Rules (spec §5.1–5.4): price snapshot from `shop_menu`; kg qty multiple of 0.25, 0.25–20; other units integer 1–50; ≤30 lines; ≤5 open orders; reject needs note; reprice up → `price_changed`, otherwise `confirmed`; buyer cancels `placed`/`price_changed` any time before slot start, `confirmed` only before cutoff; delivery marking window = existing `delivery_deadline` rules; dispute 24 h files a report.

- [ ] pgTAP covering every Review Focus line plus: accept → confirmed; reprice up → price_changed → respond true → confirmed; reprice down → confirmed; reject without note → `note_required`; skip_stop rejects open orders with vendor note; vendor_orders shows buyer name + flat, no phone keys; expiry job flips placed past slot to expired; mark delivered + dispute creates report.
- [ ] Implement; tests pass; commit `feat(db): orders with accept, reject, reprice, delivery`.

### Task B4: Order notifications

**Files:** Create `supabase/migrations/20261129000500_order_notify.sql`; Modify `supabase/functions/notify/handler.ts`, `packages/shared/src/notifications.ts`, tests `supabase/functions/tests/notify_test.ts`, `packages/shared/src/notifications.test.ts`, pgTAP `supabase/tests/21_order_notify.test.sql`.

**Interfaces:** NotifKind adds `order_update | vendor_order_update | vendor_new_orders | order_arrival`. Copy builders `orderUpdateMessage(vendor, {status, number, note, total})`, `vendorOrderUpdateMessage(buyer, {event, number})`, `vendorNewOrdersMessage(count)`, `orderArrivalMessage(vendor, gate)`. `notify_context('order', id)`, `('vendor_order', id)`, `('vendor_orders', vendor_id)`; `stop_event` recipients carry `order_buyer`.

- [ ] Vitest for each copy builder; Deno test: order arrival recipient muted for arrivals still gets `order_arrival`, de-duplicated against follower arrival; pgTAP: context shapes.
- [ ] Implement; tests pass; commit `feat(notify): order updates and arrival with your order`.

### Task B5: Shared types, rules, schemas

**Files:** Create `packages/shared/src/orders.ts`, `packages/shared/src/orders.test.ts`; Modify `constants.ts` (PRICE_UNITS + `pack`,`box`, UNIT_LABELS, CATEGORY_SLUGS, ORDER_LIMITS, analytics events `order_placed, order_answered, order_cancelled`), `schemas.ts` (`placeOrderSchema`, `answerOrderSchema`, `addressSchema`), `index.ts`, `package.json` exports; regenerate `db.types.ts`.

**Interfaces:** `qtyStep(unit)`, `qtyMin(unit)`, `qtyMax(unit)`, `formatQty(qty, unit)` (`1.5 kg`, `750 g`, `2 × 500 g`, `3 bunches`), `lineTotal(price, qty)`, `orderTotal(lines)`, `orderFilterOf(status): 'waiting'|'confirmed'|'delivered'|'rejected'`, `ORDER_FILTERS`, `orderStatusLabel(status)`, `canBuyerCancel(order, now)`, types `ShopItem, VendorRail, ShopHome, ShopVendor, ShopSearchItem, Category, Address, OrderStatus, OrderSummary, OrderDetail, OrderLine, VendorOrder, AdminOrder, Fulfilment`.

- [ ] Vitest: steps/limits per unit, formatQty cases, lineTotal rounding (₹40 × 0.75 = 30; ₹33 × 0.25 = 8), filters, cancel window, schema rejects 0.3 kg.
- [ ] Implement; `pnpm --filter @sabzi/shared test` passes; commit.

### Task B6: Mobile API, cart store, analytics

**Files:** Create `apps/mobile/src/features/shop/api.ts`, `apps/mobile/src/features/orders/api.ts`, `apps/mobile/src/features/address/api.ts`, `apps/mobile/src/features/cart/cart.ts` (pure reducer), `apps/mobile/src/features/cart/CartProvider.tsx` (context + AsyncStorage persistence key `cart:v1:<userId>`), tests `apps/mobile/__tests__/cart.test.ts`, `apps/mobile/__tests__/orders-api.test.ts`.

**Interfaces:**
- `shopHome(societyId)`, `shopVendor(vendorId, societyId)`, `shopSearch(societyId, q?, categoryId?)`, `categoriesList()`.
- `orderSlots`, `placeOrder(input: PlaceOrderInput)` (generates client_id once per cart submit), `cancelOrder`, `respondToPrice`, `myOrders`, `orderDetail`, `reportOrderNotReceived`, `vendorOrders`, `answerOrder`, `markOrderDelivery`, `adminOrders` (admin app has its own copy).
- `myAddresses`, `saveAddress`, `removeAddress`.
- Cart: `useCart() → { cart: Cart | null, add(item: CartItemInput, vendor: CartVendor): 'added' | 'conflict', setQty(itemId, qty), remove(itemId), clear(), replaceWith(vendor, item), count, total }`; `Cart = { vendorId, vendorName, societyId, deliveryAvailable, lines: { itemId, name, unit, price, qty, imagePath }[] }`. `add` returns `'conflict'` when the cart holds another vendor (UI shows the dialog, then calls `replaceWith`).
- Query keys `shopKeys`, `orderKeys`, `addressKeys`.
- Mount `CartProvider` in `apps/mobile/app/_layout.tsx` (inside auth/session provider).

- [ ] Jest: reducer add/merge/qty/remove/total, conflict on second vendor, replaceWith, persistence round-trip, place_order maps errors to `AppErrorException` codes and reuses client_id on retry.
- [ ] Implement; `pnpm --filter mobile test` passes; commit.

### Task B7: Docs and PR

- [ ] Update `CLAUDE.md` §6 cart rule; `docs/DECISIONS.md` (2026-11-29 decisions); `docs/QUESTIONS.md` (owner answers; support email `tusharbusnaye@gmail.com` into `SUPPORT_EMAIL`; WhatsApp pending); dedupe `docs/PROGRESS.md` rows; add PROGRESS row.
- [ ] `pnpm verify`, `npx supabase test db`, `deno test` in `supabase/functions` → all green.
- [ ] Push, open PR to `main`, wait for CI (verify, database, functions), squash-merge.

---

## Lanes (after the base is merged; each lane branches from latest `main`)

Each lane: read the spec + this plan's Contract + `docs/design/references/toing/*`; build every listed screen with loading/empty/error/offline states; Jest/RNTL tests per screen state and per rule; `pnpm verify`; PR; add a `docs/PROGRESS.md` row (lanes 1 and 2 add rows only at the end of the table section to avoid conflicts: newest first, insert directly under the header).

### Lane 1 — Buyer shop (branch `lane1-buyer-shop`)
Owns: `app/(buyer)/home.tsx`, new `app/(buyer)/categories.tsx`, `app/buyer/category/[id].tsx`, `app/buyer/search.tsx`, `app/buyer/vendor/[id].tsx` (store layout), `app/buyer/cart.tsx` (checkout), `app/buyer/order-placed.tsx`, new UI in `src/features/shop/*` (ProductCard, AddControl/stepper, VendorRailCard, CategoryTiles, FilterChips, LiveStrip, CartBar, ItemSheet, ReplaceCartDialog, HomeBanner slot).
Acceptance: spec §4.2–4.8, §5.2–5.4, §5.7. Checkout asks for tower/flat inline when door is chosen and the address lacks it (uses `saveAddress`). Remove the "request" entry points from vendor page/home.

### Lane 2 — Buyer account (branch `lane2-buyer-account`)
Owns: `app/(buyer)/_layout.tsx` (tabs Home · Categories · Orders · Profile; Lane 1 creates `categories.tsx`, Lane 2 registers it — if the file is missing, create a placeholder that Lane 1 will overwrite), new `app/(buyer)/orders.tsx`, `app/buyer/orders/[id].tsx`, `app/buyer/addresses.tsx`, `app/buyer/address-edit.tsx`, `app/buyer/following.tsx` (moved), `app/(buyer)/profile.tsx`, `app/account/settings.tsx` + `profile.tsx` restyle, society picker → "Select your society" (`10`), notification tap routing for `order_update`/`order_arrival`. Delete `app/(buyer)/following.tsx` and `app/(buyer)/requests.tsx` tabs.
Acceptance: spec §4.9–4.11, §5.1 buyer side (cancel, price review, dispute, reorder via `useCart`).

### Lane 3 — Vendor + admin + retire requests (branch `lane3-vendor-admin`)
Owns: `app/(vendor)/requests.tsx` → `orders.tsx` (tab rename), vendor orders UI (accept with note, reject with note + quick chips, change price sheet using the existing price wheel, confirmed list / what to carry / delivered marking adapted from `DeliveryOrders.tsx`), Today next-action + unmarked cards on orders, skip-stop warning ("n orders will be rejected"), menu editor grouped by category, custom item form (category, photo, description, unit incl. pack/box), vendor tap routing; admin Categories page, Items page fields, Orders page, dashboard metrics on orders; then a final migration `20261129000900_retire_requests.sql` dropping the requests table, RPCs, views, triggers, digest cron and notify branches, deleting `src/features/engagement` request code, `app/buyer/request.tsx`, `app/buyer/requests/[id].tsx`, shared `requests.ts` parts no longer used (keep slot helpers used by orders), and their tests.
Acceptance: spec §7, §6 "Requests are retired".
