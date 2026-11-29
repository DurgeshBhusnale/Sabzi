# Vendor Web Portal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A vendor portal at `/vendor` inside `apps/admin` with every vendor feature of the app except the gate actions, faster order handling and a monthly sales report.

**Architecture:** Next.js App Router pages under `apps/admin/app/vendor/`, client components talking to Supabase with the browser client (`apps/admin/lib/supabase.ts`) and the existing vendor RPCs; one new RPC for the report. Pure order rules move to `packages/shared` so app and web share them.

**Tech Stack:** Next.js 16, React 19, Tailwind 4 with Pheri tokens, supabase-js, Vitest + Testing Library, pgTAP.

**Spec:** `docs/superpowers/specs/2026-11-29-vendor-web-portal-design.md`

## Global Constraints

- Sign-in: Google (`signInWithOAuth`, `redirectTo = ${origin}/vendor/auth/callback`) and 6-digit email code (`signInWithOtp` + `verifyOtp` type `email`). No passwords. No new auth API.
- Gate actions phone-only: no "I've arrived" / "Leaving soon" / "I've left" / stock photo upload on the web.
- Never show a buyer's phone number to a vendor; vendor sees buyer name, flat, note.
- No hard-coded colours: Tailwind classes mapped from `packages/shared/src/tokens.ts` (as the admin panel does). No Tailwind sizing classes named after spacing tokens (`apps/admin/test/tailwind-collisions.test.ts`).
- Every page: loading skeleton, empty state, error with retry, offline banner.
- Prices `₹40 / kg` (`formatPrice`), times IST, short Indian English.
- No new dependencies.
- Orders refresh every 15 s while the tab is visible (no Realtime on `orders`).
- Report month = visit date (IST); sales = delivered at `final_amount ?? total`; accept rate = accepted ÷ (accepted + rejected).

## Review Focus

1. A buyer or admin account signing in at `/vendor/login` → told it isn't a vendor account; never lands on portal pages (test in Task 3).
2. Bulk action where some orders changed meanwhile (`order_closed`) → the rest still go through and the vendor sees which failed (test in Task 5).
3. Month with no orders (or before he joined) → empty report, not a crash or ₹NaN (pgTAP + Vitest in Tasks 2 and 8).
4. Vendor suspended / not verified → banner, and actions refused by the server show the friendly message (`vendor_suspended`) (test in Task 4).
5. Menu publish with a selected item without a valid price → blocked with a clear hint, nothing sent (test in Task 6).

---

### Task 1: Shared order rules

**Files:** Create `packages/shared/src/vendorOrders.ts`, `packages/shared/test/vendorOrders.test.ts`; modify `packages/shared/src/index.ts`, `packages/shared/package.json` (export `./vendorOrders`), `apps/mobile/src/features/vendor-orders/logic.ts` (re-export the moved functions).

**Produces:** `groupByVisit`, `Visit`, `visitKey`, `newOrders`, `toAnswerCount`, `acceptedOrders`, `whatToCarry`, `CarryLine`, `pastDays`, `PastDay`, `linePrice`, `repriceEffect`, `repriceTotal`, `repricePayload`, `unmarkedCount` with the same signatures as today in the mobile file, minus anything using `en` (the `label` of `CarryLine` stays a plain `formatQty` string).

- [ ] Move the functions; mobile file re-exports them; mobile tests unchanged and green (`pnpm --filter mobile test -- vendor-orders vendor-my-items`).
- [ ] Shared test: `whatToCarry` sums per item over confirmed/delivered orders; `pastDays` example from the mobile test.
- [ ] Commit `refactor(shared): vendor order rules shared by app and web`.

### Task 2: Monthly report RPC

**Files:** Create `supabase/migrations/20261202000100_vendor_month_report.sql`, `supabase/tests/24_vendor_month_report.test.sql`; regenerate `packages/shared/src/db.types.ts`; add `VendorMonthReport` type to `packages/shared/src/vendorOrders.ts`.

**Produces:** `vendor_month_report(p_month date) returns jsonb` (vendor only, `require_role('vendor')`), month = `date_trunc('month', p_month)` … end of month by `slot_date`:
`{ month, prev_month, current: Totals, previous: Totals, days: [{date, sales, orders}], societies: [{society_id, name, sales, orders}], items: [{item_id, name, unit, qty, orders, sales, prev_sales}], not_delivered: {buyer_not_there, vendor_unavailable, other}, rejected: number }`, `Totals = { sales, delivered, accepted, rejected, placed, avg_order }`.

- [ ] pgTAP: seed vendor with delivered/rejected/not-delivered orders in two months → totals, accept rate inputs, per-day, per-item; another vendor's orders not counted; buyer and admin get `wrong_role`; empty month returns zeros and empty arrays.
- [ ] Migration; `npx supabase test db` green; types regenerated. Commit `feat(db): vendor monthly report`.

### Task 3: Sign-in, role gate and sign-up

**Files:** Create `apps/admin/lib/vendor/session.tsx` (`VendorProvider`, `useVendor`), `apps/admin/lib/vendor/api.ts` (thin RPC/table calls used by all vendor pages), `apps/admin/lib/vendor/strings.ts`, `apps/admin/app/vendor/login/page.tsx`, `apps/admin/app/vendor/auth/callback/page.tsx`, `apps/admin/app/vendor/signup/page.tsx` (terms + name + phone → `set_role('vendor')` → business details → items → done); test `apps/admin/test/vendor-auth.test.tsx`.

**Produces:** `useVendor(): { loading, account: MyAccount | null, vendor: VendorRow | null, gate: 'signed_out' | 'buyer' | 'admin' | 'needs_signup' | 'needs_details' | 'ok', reload, signOut }`.

- [ ] Tests: gate per role (buyer → "This is a buyer account", admin → team message with `/login` link, no role → sign-up, vendor without details → details step, vendor → portal); email code flow calls `signInWithOtp` then `verifyOtp`; Google calls `signInWithOAuth` with the callback URL.
- [ ] Build pages; commit `feat(vendor-web): sign-in and sign-up`.

### Task 4: Portal shell and Today

**Files:** Create `apps/admin/app/vendor/(portal)/layout.tsx` (forest sidebar: Today, Orders (new count), Today's menu, My items, Stops, Reports, Reviews, QR code, Profile; vendor name, status, rating), `apps/admin/app/vendor/(portal)/today/page.tsx`, `apps/admin/components/vendor/ui.tsx` (status chips, offline banner hook `useOnline`), `apps/admin/lib/vendor/nav.ts`; test `apps/admin/test/vendor-today.test.tsx`.

- [ ] Tests: sidebar items in order; not-verified and suspended banners; "Not taking orders" banner; stops list shows live status from `my_stops_today` and the "Tap I've arrived on your phone" note, no arrival button; next-action card (set menu / answer N orders / done).
- [ ] Commit `feat(vendor-web): portal shell and Today`.

### Task 5: Orders

**Files:** Create `apps/admin/app/vendor/(portal)/orders/page.tsx`, `apps/admin/components/vendor/orders/*` (`OrdersTable`, `BulkBar`, `AnswerDialog`, `RepriceDialog`, `DeliveryDialog`, `PrintSheets`), `apps/admin/lib/vendor/orders.ts` (selection, keyboard, bulk runner, new-order detection); tests `apps/admin/test/vendor-orders.test.tsx`.

**Produces:** `runBulk(ids: string[], fn: (id: string) => Promise<unknown>): Promise<{ ok: string[]; failed: { id: string; code: string }[] }>`; `newOrderIds(prev: Set<string>, next: VendorOrder[]): string[]`; `keyAction(key: string): 'next' | 'prev' | 'select' | 'accept' | 'reject' | 'delivered' | 'help' | null`.

- [ ] Tests: tabs New / Confirmed / Past; visit chips filter; select all in a visit → Accept all calls `answer_order` per order; one `order_closed` failure is reported and the rest succeed; Reject needs a note; Change price raise vs lower message; Delivered / Not delivered (reason) with 5 s undo; keyboard J/K/X/A/R/D; Taking orders switch with confirm (today's visits only copy); new order id → sound + notification called once; print buttons render packing list and slips with buyer name, flat, items, no phone.
- [ ] Commit `feat(vendor-web): orders`.

### Task 6: Today's menu and evening deal

**Files:** Create `apps/admin/app/vendor/(portal)/menu/page.tsx`, `apps/admin/components/vendor/MenuEditor.tsx`, `apps/admin/components/vendor/DealPanel.tsx`; tests `apps/admin/test/vendor-menu.test.tsx`.

- [ ] Tests: items grouped by category with default price filled; Last menu copies prices; selected item without price blocks publish; publish sends `publish_menu` with today's IST date; sold-out toggle calls `set_sold_out`; deal only for unsold items, −10/−20 % presets, once a day (shows "sent at …"), hidden after the last stop is done; stock photo panel says "Take it with the phone app".
- [ ] Commit `feat(vendor-web): menu and deal`.

### Task 7: My items, Stops, Reviews, QR code, Profile

**Files:** Create pages `items`, `stops`, `reviews`, `qr`, `profile` under `apps/admin/app/vendor/(portal)/`, `apps/admin/components/vendor/ProductForm.tsx` (file upload to `item-images/<uid>/`), reuse `apps/admin/lib/pdf.ts` for the sticker; tests `apps/admin/test/vendor-pages.test.tsx`.

- [ ] Tests: My items daily/own tabs with status chips and reasons, add product validates with `productSchema`, edit warns about re-approval (`editNeedsReview`); Stops week grid, skip with "N orders will be rejected" warning, undo; Reviews reply (≤ 300) and flag; QR shows code and builds the sticker; Profile business details (re-verification warning), name/phone/email change with code, notification prefs, delete account with confirm.
- [ ] Commit `feat(vendor-web): items, stops, reviews, QR, profile`.

### Task 8: Reports

**Files:** Create `apps/admin/app/vendor/(portal)/reports/page.tsx`, `apps/admin/lib/vendor/report.ts` (`changePct`, `acceptRate`, `toCsv(orders: VendorOrder[]): string`); tests `apps/admin/test/vendor-report.test.tsx`.

- [ ] Tests: month picker (current + 11 before); KPI values and vs-previous changes; empty month state; CSV header `Order,Visit date,Society,Buyer,Item,Quantity,Unit,Unit price,Line total,Order status,Order total` with quoted fields.
- [ ] Commit `feat(vendor-web): monthly report`.

### Task 9: Docs, checks, PR

- [ ] `pnpm verify`, `npx supabase test db`, Deno tests, `next build` green.
- [ ] DECISIONS, PROGRESS, RELEASE_CHECKLIST (redirect URL), HANDOFF; public site "For vendors" page links to `/vendor/login`.
- [ ] Commit, push, open PR.
