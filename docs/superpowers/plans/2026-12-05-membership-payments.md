# Membership and Razorpay Payments Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A buyer membership (needed to place an order) and a vendor membership (needed to publish a menu), paid as a fixed-length pass through Razorpay. Admin controls every part, and all of it is switched off by default.

**Architecture:**
- **Rules live in Postgres:** settings, plans, memberships, payments, the gates (triggers on `orders` and `daily_menus`) and row-level security. pgTAP tests them.
- **Edge functions are thin Razorpay adapters:**
  - `payments-create-order` creates the Razorpay order.
  - `payments-confirm` checks the signature and fetches the payment from Razorpay's API.
  - `razorpay-webhook` checks the signature and drops duplicate events.

  All three call service-role SQL functions.
- **Checkout runs on our own page `/pay`** (Checkout.js) in the Next app. The phone opens it in a browser tab (`expo-web-browser`, already a dependency) and returns through the `pheri://` deep link. The vendor portal uses the same Checkout.js helper.

**Tech Stack:**
- Supabase: Postgres, pgTAP, Deno edge functions, pg_cron, pg_net
- Expo / React Native with expo-router and Jest
- Next.js App Router with Vitest
- Zod in `packages/shared`
- Razorpay Orders API and Checkout.js

**Spec:** `docs/superpowers/specs/2026-12-05-membership-payments-design.md`

**Change from the spec (§3, §7), recorded in DECISIONS:** the app uses the hosted `/pay` page in a browser tab instead of the `react-native-razorpay` native SDK.
- The native module can't be built or checked in this environment, and React Native 0.88's new architecture makes it a compatibility risk.
- `expo-web-browser` is already installed, so there's no new dependency.
- The app and the portal share one checkout, which Playwright can test end to end.
- The spec already named this as the fallback.

## Global Constraints

- **Default state:** everything is off. `payments_enabled = false` and `membership_required = {"buyer": false, "vendor": false}`. With these defaults, behaviour must be identical to today.
- **Money:** integer **paise** in the database and over the API. INR only. Prices include GST. Shown as `₹99 / 30 days`, using `formatPaise`.
- **Placeholder plans:** vendor ₹99 / 30 days and buyer ₹99 / 30 days (9900 paise, 30 days).
- **Defaults:** grace 0 days for buyers and 2 for vendors. Trial 0 days for both. `free_until` is null.
- **Stacking cap:** `ends_at` may be at most 3 plan periods ahead of now.
- **Rate limit:** at most 5 `begin_membership_payment` calls per user per rolling hour.
- **Error code:** the gate raises exactly `membership_required`.
- **Secrets:**
  - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` live only in edge function secrets.
  - The admin app reads the public key id from `NEXT_PUBLIC_RAZORPAY_KEY_ID`.
  - Never log request bodies or secrets.
- **Times:** stored in UTC, shown in IST (`Asia/Kolkata`).
- **Mobile rules:**
  - all strings in `apps/mobile/src/i18n/en.ts`
  - tokens only, no hard-coded colours or sizes
  - vendor primary buttons at least 56 dp tall, every touch target at least 48 dp
- **Migrations:** new files `supabase/migrations/202612070001xx_*.sql`. Never edit an existing migration.
- **Branch:** commit on `ccr-54c3bf58-djgfa6`. Commit messages end with the session attribution lines.
- **Allowed new dependencies:** none. Razorpay is called with `fetch`, and Checkout.js loads from `https://checkout.razorpay.com/v1/checkout.js`.

## Review Focus

1. **Webhook and confirm arriving together:** exactly one membership row and one paid payment. Pinned in Task 3: `activate twice → one membership`.
2. **User closes the payment tab after paying:** the webhook activates the membership, and the app shows Member the next time it reads the status. Pinned in Task 10: the reducer turns `cancelled` into `success` when the status check comes back active.
3. **Offline vendor publish queued, then the membership expires:** the queue item stops with "Membership needed" and doesn't retry forever. Pinned in Task 11 (executor permanent-error test).
4. **Admin changes the price while a checkout is open:** activation compares Razorpay's amount with the amount **stored on the payment**, not the current plan, and the length of the pass bought comes from the payment row. Pinned in Task 3.
5. **Membership ends late in the IST evening:** "Valid until" shows the IST date, and grace is counted from `ends_at`, not from the start of the day. Pinned in Task 1 (`membershipView` IST test).

---

### Task 1: Shared membership module

**Files:**
- Create: `packages/shared/src/membership.ts`
- Modify: `packages/shared/src/index.ts` (export it), `packages/shared/src/notifications.ts` (add `'membership_expiring' | 'membership_expired'` to `NotifKind`, plus copy builders)
- Test: `packages/shared/test/membership.test.ts`

**Interfaces:**
- Produces:
  - `type MemberRole = 'buyer' | 'vendor'`
  - `type MembershipSource = 'paid' | 'trial' | 'free_until' | 'grace' | 'none'`
  - `type MembershipStatus = { role: MemberRole; required: boolean; active: boolean; source: MembershipSource; ends_at: string | null; grace_until: string | null; payments_enabled: boolean; vendor_verified: boolean | null; plan: Plan | null }`
  - `type Plan = { id: string; role: MemberRole; name: string; price_paise: number; duration_days: number; perks: string[]; active: boolean }`
  - `membershipSettingsSchema` (Zod): `{ payments_enabled: boolean; membership_required: {buyer: boolean; vendor: boolean}; grace_days: {buyer: int 0–30; vendor: int 0–30}; trial_days: {buyer: int 0–365; vendor: int 0–365}; free_until: 'YYYY-MM-DD' | null }`
  - `planInputSchema`: `{ role; name 1–40 chars; price_paise int 100–999900; duration_days int 1–366; perks: string[] max 8, each 1–80 chars, trimmed }`
  - `razorpayIds`: `order_id` matches `/^order_[A-Za-z0-9]{14}$/`, `payment_id` matches `/^pay_[A-Za-z0-9]{14}$/`, `signature` matches `/^[a-f0-9]{64}$/`
  - `confirmPaymentSchema = z.object({ razorpay_order_id, razorpay_payment_id, razorpay_signature })`, using those regexes
  - `formatPaise(p: number): string` (`9900 → '₹99'`, `9950 → '₹99.50'`)
  - `planLabel(plan: Pick<Plan,'price_paise'|'duration_days'>): string` returns `'₹99 / 30 days'`; for 1 day it returns `'₹99 / 1 day'`
  - `type MembershipBanner = 'none' | 'expiring' | 'grace' | 'expired'`
  - `membershipBanner(s: MembershipStatus, now: Date): MembershipBanner`. `expiring` means `source === 'paid'` and `ends_at - now ≤ 3 days`. `grace` means `source === 'grace'`. `expired` means `required && !active`. Otherwise `none`.
  - `istDateLabel(iso: string): string`, for example `'7 Jan 2027'`, in Asia/Kolkata
  - `membershipExpiringMessage(role: MemberRole, days: 1 | 3, endsAtIso: string): Message`
  - `membershipExpiredMessage(role: MemberRole): Message`

- [ ] **Step 1: Write failing tests** in `packages/shared/test/membership.test.ts`:
  - `formatPaise`: `formatPaise(9900) === '₹99'`, `formatPaise(9950) === '₹99.50'`, `formatPaise(100) === '₹1'`
  - `planLabel`: `planLabel({price_paise: 9900, duration_days: 30}) === '₹99 / 30 days'`; with `duration_days: 1` it gives `'₹99 / 1 day'`
  - schemas:
    - `membershipSettingsSchema` rejects `grace_days.vendor = 31` and `free_until = '2026-13-01'`, and accepts the defaults from Global Constraints
    - `planInputSchema` rejects `price_paise: 99` and 9 perks
    - `confirmPaymentSchema` rejects a signature of 63 characters and an order id without `order_`
  - `membershipBanner`:
    - with `now = 2026-12-10T10:00Z`, a paid membership ending `2026-12-12T10:00Z` gives `'expiring'`
    - ending `2026-12-20` gives `'none'`
    - `source: 'grace'` gives `'grace'`
    - `required: true, active: false` gives `'expired'`
    - `required: false, active: false` gives `'none'`
  - `istDateLabel`: `istDateLabel('2026-12-31T19:00:00Z') === '1 Jan 2027'` (IST is UTC+5:30, so 00:30 on 1 Jan)
  - copy: `membershipExpiringMessage('vendor', 1, …).title` mentions "tomorrow", and the body mentions publishing your menu. `membershipExpiredMessage('buyer').body` mentions placing orders.
- [ ] **Step 2:** Run `pnpm --filter @sabzi/shared test -- membership`. Expect it to FAIL (module not found).
- [ ] **Step 3:** Implement `membership.ts` and the two message builders, following the existing `Message` shape in `notifications.ts`. Copy is short and friendly Indian English, for example:
  - title "Your membership ends tomorrow"
  - body "Renew to keep publishing your menu." for vendors, "Renew to keep ordering." for buyers
- [ ] **Step 4:** Run `pnpm --filter @sabzi/shared test` and `pnpm --filter @sabzi/shared typecheck`. Expect PASS.
- [ ] **Step 5:** Commit `feat(shared): membership types, schemas, formatting and reminder copy`.

### Task 2: Database: membership core and gates

**Files:**
- Create: `supabase/migrations/20261207000100_membership.sql`
- Test: `supabase/tests/27_membership.test.sql`

**Interfaces:**
- Produces:
  - **Settings rows** (`is_public = true`) seeded with the Global Constraints defaults: `payments_enabled`, `membership_required`, `grace_days`, `trial_days`, `free_until`.
  - **Enums:** `public.member_role` (`buyer`, `vendor`) and `public.membership_source` (`payment`, `admin_grant`, `autopay`).
  - **`public.membership_plans`:** `id uuid pk`, `role member_role unique`, `name text`, `price_paise int check (price_paise between 100 and 999900)`, `duration_days int check (between 1 and 366)`, `perks text[] not null default '{}'`, `active bool default true`, `razorpay_plan_id text null`, `created_at`, `updated_at`.
    - Seed rows: vendor `'Pheri Vendor Membership'` and buyer `'Pheri Membership'`, each 9900 paise for 30 days, with 3 placeholder perks.
  - **`public.memberships`:** `id uuid pk`, `user_id uuid → profiles on delete cascade`, `role member_role`, `plan_id uuid null → membership_plans`, `starts_at timestamptz`, `ends_at timestamptz check (ends_at > starts_at)`, `source membership_source`, `payment_id uuid null`, `granted_by uuid null`, `note text null`, `cancelled_at timestamptz null`, `cancel_reason text null`, `created_at`. Index on `(user_id, role, ends_at desc)`.
  - **`private.membership_active(p_user uuid, p_role member_role) returns text`:** returns the source as text (`'paid'`, `'trial'`, `'free_until'`, `'grace'`) or null. Order of checks:
    1. a paid or granted row that isn't cancelled and is current
    2. `free_until` (end of that IST day)
    3. trial (`profiles.created_at + trial_days`)
    4. grace (the latest row that isn't cancelled has `ends_at` within the past `grace_days`)
  - **`public.membership_status() returns jsonb`** (authenticated): has the shape of `MembershipStatus` from Task 1 for the caller's role. `plan` is the active plan for that role. `vendor_verified` is null for buyers. It raises `wrong_role` for an admin-only account.
  - **`public.require_membership(p_role member_role) returns void`:** raises `membership_required` when `membership_required[role]` is true and `private.membership_active(auth.uid(), role)` is null.
  - **Gate triggers:**
    - `orders`: a BEFORE INSERT trigger `orders_membership_gate`. It calls `require_membership('buyer')` only when `auth.uid() = new.buyer_id`, so seed, admin and service-role inserts are unaffected.
    - `daily_menus`: a BEFORE INSERT OR UPDATE OF `published_at` trigger `menus_membership_gate`, active when `auth.uid() = new.vendor_id`. It skips the check when `new.date = ist_today()` and a row for `(vendor_id, date)` with `published_at is not null` already exists. This is the "edit today's live menu" exception, and it must also hold for the INSERT … ON CONFLICT path that `publish_menu` uses.
  - **Row-level security:**
    - plans: `select` for authenticated where `active`
    - memberships: `select` where `user_id = auth.uid()`
    - no insert, update or delete policies for clients
    - revoke from `anon`

- [ ] **Step 1: Write the failing pgTAP test** `27_membership.test.sql`, using the helper block from `26_order_flow_fixes.test.sql` (`tests.login`, Priya the buyer, Ramesh the vendor). Cases:
  - defaults: `membership_status()` as Priya gives `required = false`, `active = false`, `source = 'none'`; `place_order` succeeds (reuse the fixture style from `26_*`).
  - gate on: after `update app_settings set value = '{"buyer":true,"vendor":true}' where key = 'membership_required'`:
    - `place_order` as Priya throws `membership_required`
    - `publish_menu(ist_today()+1, …)` as Ramesh throws `membership_required`
  - each source:
    - an active `payment` row → `source = 'paid'`, order allowed
    - a cancelled row → blocked
    - `free_until = ist_today()::text` → `source = 'free_until'`
    - `trial_days.buyer = 400` → `source = 'trial'`
    - a vendor row that ended 1 day ago with grace 2 → `source = 'grace'`, publish allowed
    - one that ended 3 days ago → blocked
    - a buyer row that ended 1 hour ago (grace 0) → blocked
  - edit-today exception: Ramesh's menu for `ist_today()` already published, membership gone, gate on → `publish_menu(ist_today(), …)` succeeds, `publish_menu(ist_today()+1, …)` throws.
  - row-level security:
    - Priya selects from `memberships` → only her rows
    - `insert into memberships` as Priya → throws (42501)
    - anon `select` from `membership_plans` → 0 rows or permission denied
    - an inactive plan is invisible to Priya
- [ ] **Step 2:** Run `npx supabase db reset && npx supabase test db`. Expect 27 to FAIL. Start Docker first if needed: `dockerd > /tmp/dockerd.log 2>&1 &`.
- [ ] **Step 3:** Write the migration. All functions are `security definer set search_path = ''`. Revoke from `public, anon` and grant to `authenticated`.
- [ ] **Step 4:** Run `npx supabase db reset && npx supabase test db`. Expect all files PASS, with the earlier files unchanged.
- [ ] **Step 5:** Commit `feat(db): membership plans, status and order/menu gates (off by default)`.

### Task 3: Database: payments

**Files:**
- Create: `supabase/migrations/20261207000200_membership_payments.sql`
- Test: `supabase/tests/28_membership_payments.test.sql`

**Interfaces:**
- Consumes: Task 2's tables and `private.membership_active`.
- Produces:
  - **`public.payment_status` enum:** `created`, `paid`, `failed`, `refunded`, `mismatch`, `expired`.
  - **`public.payments`:** `id uuid pk`, `user_id uuid null → profiles on delete set null`, `role member_role`, `plan_id uuid`, `amount_paise int`, `duration_days int`, `currency text default 'INR'`, `razorpay_order_id text unique null`, `razorpay_payment_id text unique null`, `status payment_status default 'created'`, `failure_reason text`, `refunded_paise int default 0`, `paid_at`, `created_at`.
    - Row-level security: `select` own rows only.
  - **`public.payment_events`:** `event_id text pk`, `type text`, `received_at`, `payload jsonb`. No client access at all.
  - **`public.begin_membership_payment() returns jsonb`** (authenticated): returns `{payment_id, amount_paise, currency, role}`. Raises, in this order:
    - `wrong_role`
    - `payments_disabled`
    - `plan_unavailable`
    - `vendor_not_verified`
    - `membership_cap` (the current `ends_at` is already more than 2 periods ahead, so another period would pass the 3-period cap)
    - `rate_limited` (5 or more payments in the last hour)

    It inserts a `created` row with `amount_paise` and `duration_days` copied from the plan.
  - **Service-role-only functions** (revoked from `authenticated` and `anon`):
    - `public.attach_razorpay_order(p_payment_id uuid, p_order_id text) returns void`
    - `public.activate_payment(p_order_id text, p_payment_id text, p_amount_paise int) returns text`. Returns `'activated' | 'already' | 'mismatch' | 'unknown_order'`. It locks the row `for update`. On activation it sets `paid` and `paid_at`, then inserts a `memberships` row with `source 'payment'`, `starts_at = greatest(now(), latest current ends_at for user+role)` and `ends_at = starts_at + duration_days` (taken from the payment row).
    - `public.mark_payment_failed(p_order_id text, p_reason text) returns void`. It never downgrades a `paid` row.
    - `public.mark_payment_refunded(p_payment_id text, p_refunded_paise int) returns void`. It adds to `refunded_paise`. When the total reaches `amount_paise`, it sets `refunded` and cancels the linked membership with reason `'refunded'`.
    - `public.record_payment_event(p_event_id text, p_type text, p_payload jsonb) returns boolean`. Returns false on a duplicate.
  - **`public.my_payments() returns jsonb`** (authenticated): the caller's `paid` and `refunded` payments, newest first, each with its membership's `starts_at` and `ends_at`, for the receipt.
  - **`private.expire_payments()`:** `created` rows older than 24 h become `expired`. Scheduled by cron `'membership-payments-expire'` at `'17 * * * *'`, guarded like the existing `cron.schedule` blocks.

- [ ] **Step 1: Write failing pgTAP** `28_membership_payments.test.sql`:
  - `begin_membership_payment` as Priya:
    - throws `payments_disabled` by default
    - once enabled, returns `amount_paise = 9900`
    - the 6th call within an hour throws `rate_limited`
  - as Ramesh with the vendor's `status` set to `pending` → `vendor_not_verified`
  - a membership ending 61 days ahead → `membership_cap`
  - as `service_role`:
    - `activate_payment(order, pay, 9900)` returns `activated`, and Priya now has one membership of 30 days
    - **calling it again returns `already` and there is still exactly one membership** (Review Focus 1)
  - stacking: activating a second payment while 10 days remain → the new row's `starts_at` equals the old `ends_at`
  - **price change: begin at 9900, `update membership_plans set price_paise = 19900, duration_days = 60`, then activate with 9900 → `activated`, and the length is 30 days** (Review Focus 4)
  - activate with 100 → `mismatch`, status `mismatch`, no membership
  - unknown order → `unknown_order`
  - `mark_payment_failed` on a paid row → it stays `paid`
  - `mark_payment_refunded`:
    - 5000 → still `paid` with `refunded_paise = 5000`
    - then 4900 → `refunded`, and the membership is cancelled
  - `record_payment_event`: same id twice → `true`, then `false`
  - permissions:
    - as Priya, `activate_payment` and `record_payment_event` → permission denied
    - `select * from payment_events` → permission denied
    - `my_payments()` returns only her rows
  - `private.expire_payments()` turns a `created` row backdated 25 h into `expired`
- [ ] **Step 2:** Run `npx supabase db reset && npx supabase test db`. Expect 28 to FAIL.
- [ ] **Step 3:** Write the migration.
- [ ] **Step 4:** Run `npx supabase db reset && npx supabase test db`. Expect PASS.
- [ ] **Step 5:** Commit `feat(db): membership payments with idempotent activation and refunds`.

### Task 4: Database: admin RPCs and generated types

**Files:**
- Create: `supabase/migrations/20261207000300_membership_admin.sql`
- Modify: `packages/shared/src/db.types.ts` (regenerate)
- Test: `supabase/tests/29_membership_admin.test.sql`

**Interfaces:**
- Produces. Every function here starts with `perform public.require_admin(true)`, which means owner only with a 2-step session.
  - `admin_set_membership_settings(p jsonb) returns void`: validates the same limits as `membershipSettingsSchema` (raises `invalid_settings`) and writes the 5 keys.
  - `admin_set_plan(p_role member_role, p_name text, p_price_paise int, p_duration_days int, p_perks text[], p_active bool) returns void`: updates the row for that role.
  - `admin_members(p_role member_role default null, p_status text default null, p_search text default null, p_limit int default 50, p_offset int default 0) returns jsonb`: rows `{user_id, name, role, status, ends_at, source}`. `p_status` is one of `active|grace|trial|free|expired|never`. Search is by name, never by phone.
  - `admin_user_membership(p_user_id uuid) returns jsonb`: `{status, memberships[], payments[]}`.
  - `admin_grant_membership(p_user_id uuid, p_days int, p_note text) returns uuid`: days 1–366 and a note is required (`note_required`). It stacks like a payment, with `source 'admin_grant'` and `granted_by = auth.uid()`.
  - `admin_cancel_membership(p_membership_id uuid, p_reason text) returns void`: a reason is required.
  - `admin_payments(p_status payment_status default null, p_limit int default 50, p_offset int default 0) returns jsonb`.
  - `admin_membership_summary() returns jsonb`: `{active_buyers, active_vendors, revenue_month_paise}`. Revenue is `sum(amount_paise - refunded_paise)` for payments paid in the current IST month.

- [ ] **Step 1: Write failing pgTAP** `29_membership_admin.test.sql`:
  - each RPC as field staff → throws, and as a buyer → throws
  - as the owner (aal2):
    - `admin_set_membership_settings` with `grace_days.vendor = 99` → `invalid_settings`, and valid values are stored
    - `admin_grant_membership(priya, 30, '')` → `note_required`
    - `(priya, 30, 'pilot')` → `membership_status()` as Priya shows `active` and `source = 'paid'`
    - `admin_cancel_membership` → Priya is no longer active
    - `admin_members(p_status => 'active')` includes Ramesh after a grant
    - the rows contain no `phone` key
    - `admin_membership_summary().revenue_month_paise` equals 9900 after one activated payment
- [ ] **Step 2:** Run `npx supabase db reset && npx supabase test db`. Expect 29 to FAIL.
- [ ] **Step 3:** Write the migration.
- [ ] **Step 4:** Run `npx supabase db reset && npx supabase test db`. Expect PASS. Then run `npx supabase gen types typescript --local > packages/shared/src/db.types.ts && pnpm verify`. Expect PASS.
- [ ] **Step 5:** Commit `feat(db): admin membership RPCs; regenerate types`.

### Task 5: Edge functions: Razorpay helper, create-order, confirm

**Files:**
- Create:
  - `supabase/functions/_shared/razorpay.ts`
  - `supabase/functions/payments-create-order/{handler.ts,index.ts}`
  - `supabase/functions/payments-confirm/{handler.ts,index.ts}`
- Modify: `supabase/config.toml` (both with `verify_jwt = true`), `.env.example` (variable names only: `RAZORPAY_KEY_ID=`, `RAZORPAY_KEY_SECRET=`, `RAZORPAY_WEBHOOK_SECRET=`, `NEXT_PUBLIC_RAZORPAY_KEY_ID=`)
- Test: `supabase/functions/tests/payments_test.ts`

**Interfaces:**
- Consumes:
  - SQL from Task 3: `begin_membership_payment` (called with the **user's** JWT), `attach_razorpay_order` and `activate_payment` (called with the service role).
  - `confirmPaymentSchema` from `@sabzi/shared/membership.ts`.
  - `withCors`, `json` and `safeEqual` from `_shared/http.ts`.
- Produces:
  - `hmacHex(secret: string, content: string): Promise<string>` (SHA-256, lowercase hex)
  - `verifyCheckoutSignature(orderId, paymentId, signature, keySecret): Promise<boolean>`: checks `hmacHex(keySecret, \`${orderId}|${paymentId}\`)` with `safeEqual`
  - `verifyWebhookSignature(rawBody, signature, webhookSecret): Promise<boolean>`
  - `type RazorpayApi = { createOrder(a: {amount: number; currency: 'INR'; receipt: string; notes: Record<string,string>}): Promise<{id: string}>; fetchPayment(id: string): Promise<{id: string; order_id: string; amount: number; status: string}> }`
  - `razorpayApi(env: Env, f: typeof fetch = fetch): RazorpayApi`: Basic auth `KEY_ID:KEY_SECRET` against `https://api.razorpay.com/v1`
  - `handleCreateOrder(req, deps: { env; begin(authHeader: string): Promise<{payment_id; amount_paise; currency; role} | {error: string}>; attach(paymentId, orderId): Promise<void>; api: RazorpayApi })`
    - 200 → `{key_id, order_id, amount_paise, currency}`
    - 400 → `{error}` for the SQL error codes
    - 401 → no Authorization header
    - 503 → `payments_not_configured` when a Razorpay env var is missing
  - `handleConfirm(req, deps: { env; userId(authHeader): Promise<string|null>; api: RazorpayApi; activate(orderId, paymentId, amount): Promise<string> })`
    - 200 → `{result: 'activated'|'already'}`
    - 400 → `invalid_body` (Zod) or `bad_signature`
    - 409 → `not_captured` (Razorpay status isn't `captured`), `order_mismatch` (`payment.order_id` differs) or `mismatch` (from activate)

- [ ] **Step 1: Write failing Deno tests** `payments_test.ts`, with the Razorpay API and the SQL mocked as in `storage_sweep_test.ts`:
  - `hmacHex('secret','a|b')` equals the precomputed hex
  - `verifyCheckoutSignature` true for a correct signature and false when one character is changed
  - create-order:
    - no Authorization → 401
    - begin returns `{error:'payments_disabled'}` → 400 with that error, and `createOrder` is not called
    - success → `createOrder` is called with `amount: 9900` and `receipt: payment_id`, `attach` is called with the order id, and the response has `key_id`
    - **the request body `{amount: 1}` is ignored**: the amount is still 9900
  - confirm:
    - bad signature → 400 and `activate` is not called
    - `fetchPayment` status `authorized` → 409 `not_captured`
    - order id differs → 409 `order_mismatch`
    - all good → `activate('order_…','pay_…',9900)` is called and returns 200 `activated`
  - an unknown CORS origin gets no `Access-Control-Allow-Origin`
- [ ] **Step 2:** Run `cd supabase/functions && deno test --allow-env tests/payments_test.ts`. Expect FAIL.
- [ ] **Step 3:** Implement the helper and both functions. In `index.ts`:
  - create a caller client with the request's Authorization header for `begin_membership_payment` and `auth.getUser`
  - create a service-role client for `attach` and `activate`
  - wrap with `withCors`
- [ ] **Step 4:** Run `deno test --allow-env tests/` and `deno lint`. Expect PASS.
- [ ] **Step 5:** Commit `feat(payments): Razorpay create-order and confirm edge functions`.

### Task 6: Edge function: Razorpay webhook

**Files:**
- Create: `supabase/functions/razorpay-webhook/{handler.ts,index.ts}`
- Modify: `supabase/config.toml` (`verify_jwt = false`)
- Test: `supabase/functions/tests/razorpay_webhook_test.ts`

**Interfaces:**
- Consumes: `verifyWebhookSignature`; the Task 3 SQL `record_payment_event`, `activate_payment`, `mark_payment_failed` and `mark_payment_refunded`.
- Produces: `handleRazorpayWebhook(req, deps: { env; record(eventId, type, payload): Promise<boolean>; activate; failed(orderId, reason); refunded(paymentId, paise); log })`.
  - It reads the **raw** body text before parsing and checks the `X-Razorpay-Signature` header.
  - Bad or missing signature → 401. A missing `x-razorpay-event-id` → 400.
  - A duplicate event → 200 `{duplicate: true}` without dispatching.
  - Dispatch:
    - `payment.captured` and `order.paid` → `activate(payment.order_id, payment.id, payment.amount)`
    - `payment.failed` → `failed(order_id, error_description)`
    - `refund.processed` → `refunded(refund.payment_id, refund.amount)`
    - any other event → 200 ignored
  - Answers 200 after processing. Log lines carry only the event type and ids.

- [ ] **Step 1: Write failing Deno tests:**
  - correct signature with `payment.captured` → `activate` is called once
  - the same event id again → `record` returns false and `activate` isn't called a second time
  - signature over a different body → 401
  - missing header → 401
  - `refund.processed` → `refunded('pay_…', 4900)`
  - `payment.failed` → `failed` is called
  - an unknown event → 200, nothing called
- [ ] **Step 2:** Run `deno test --allow-env tests/razorpay_webhook_test.ts`. Expect FAIL.
- [ ] **Step 3:** Implement it.
- [ ] **Step 4:** Run `deno test --allow-env tests/ && deno lint`. Expect PASS.
- [ ] **Step 5:** Commit `feat(payments): signed, idempotent Razorpay webhook`.

### Task 7: Expiry reminders

**Files:**
- Create: `supabase/migrations/20261207000400_membership_reminders.sql`
- Modify:
  - `supabase/functions/notify/handler.ts` (the new kinds)
  - `supabase/functions/tests/notify_test.ts`
- Test: `supabase/tests/30_membership_reminders.test.sql`

**Interfaces:**
- Consumes: the Task 1 copy builders, and the existing `notify` pipeline (pg_net call with `notify_url` / `notify_secret`).
- Produces:
  - **Enum values:** `notif_type` adds `membership_expiring` and `membership_expired`.
  - **New table `public.membership_reminders`:** `(membership_id uuid, kind text, primary key (membership_id, kind))`. Kind is one of `d3`, `d1` and `expired`. There's no client access.
  - **`private.enqueue_membership_reminders()`:** runs from cron `'membership-reminders'` at `'30 4 * * *'` (10:00 IST). It only looks at memberships with `source in ('payment','admin_grant')` that aren't cancelled. A reminder is not sent when a later membership already covers the period.
    - `ends_at` within 72 h → `d3`
    - within 24 h → `d1`
    - ended in the last 24 h → `expired`

    Each one is inserted into `membership_reminders` with `on conflict do nothing`. Only new rows trigger the `notify` call with `kind 'membership'` and `ref = membership id`.
  - **`notify_context` branch:** redefine `public.notify_context` by copying the **latest** definition (currently in `20261201000100_vendor_catalogue.sql`; check with `grep -il "function public.notify_context" supabase/migrations/* | tail -1`) and adding a `p_kind = 'membership'` branch. The branch returns `{membership: {id, role, ends_at}, reminder: kind, recipients: [{user_id, push_token, prefs, deleted}]}`.
  - **`notify/handler.ts`:**
    - `'membership'` maps to `membership_expiring` or `membership_expired`
    - recipients always pass (transactional, like `vendor_item_review`)
    - the message uses the Task 1 builders

- [ ] **Step 1: Write failing tests.**
  - pgTAP 30:
    - a membership ending in 2 days produces one `d3` row
    - running the enqueue again adds no new row
    - ending in 20 h → `d1`
    - a trial user (no row) → nothing
    - a membership followed by a stacked one → no reminder for the first
  - Deno: `buildMessage('membership_expiring', ctx)` gives the Task 1 title.
- [ ] **Step 2:** Run both test suites. Expect FAIL.
- [ ] **Step 3:** Implement it.
- [ ] **Step 4:** Run `npx supabase db reset && npx supabase test db` and `deno test --allow-env tests/`. Expect PASS.
- [ ] **Step 5:** Commit `feat(notify): membership expiry reminders`.

### Task 8: Admin panel: settings, members, payments, dashboard

**Files:**
- Create:
  - `apps/admin/lib/membership.ts` (RPC wrappers and the form → payload mapping)
  - `apps/admin/components/membership.tsx` (`MembershipCard` for user detail pages, and `PlanCard`)
  - `apps/admin/app/(panel)/members/page.tsx`
  - `apps/admin/app/(panel)/payments/page.tsx`
- Modify:
  - `apps/admin/app/(panel)/settings/page.tsx` (a new "Membership" section)
  - `apps/admin/lib/nav.ts` (add `{href:'/members', label:'Members', icon:'members', ownerOnly:true}` and `{href:'/payments', label:'Payments', icon:'payments', ownerOnly:true}` after Orders, and extend `NavIcon`)
  - the icon map wherever `NavIcon` is rendered
  - `apps/admin/app/(panel)/buyers/[id]/page.tsx` and the vendor detail page (render `MembershipCard`)
  - the dashboard page (3 tiles from `admin_membership_summary`)
- Test: `apps/admin/test/membership.test.tsx`

**Interfaces:**
- Consumes: the Task 4 RPCs; `membershipSettingsSchema`, `planInputSchema`, `formatPaise` and `planLabel` from `@sabzi/shared`.
- Produces:
  - `toSettingsPayload(form: SettingsForm): MembershipSettings` (rupee and day strings → validated object)
  - `toPlanPayload(form): PlanInput` (`'99'` rupees → `9900` paise)
  - `needsFreeUntilWarning(before: MembershipSettings, after: MembershipSettings): boolean`: true when a role's `membership_required` goes from false to true while `free_until` is null

- [ ] **Step 1: Write failing Vitest tests:**
  - `toPlanPayload({price:'99', days:'30', …}).price_paise === 9900`
  - `toPlanPayload({price:'0.5'})` throws a validation error
  - `needsFreeUntilWarning` covers 4 cases
  - Members page:
    - renders rows from a mocked `admin_members`
    - **Give days** opens a dialog that requires a note, and Save calls `admin_grant_membership` with `(user, 30, 'pilot')`
  - Payments page: the Problems filter calls `admin_payments` with `'failed'` and then `'mismatch'`
  - `canAccess('field_staff', '/members') === false`
- [ ] **Step 2:** Run `pnpm --filter admin test -- membership`. Expect FAIL.
- [ ] **Step 3:** Implement using the existing `components/ui` primitives (Card, Field, Input, Confirm, Skeleton) and `useData`.
  - The settings section shows the 5 controls and two plan cards (price in ₹, days, perks one per line, Active).
  - Turning a gate on while `free_until` is empty shows `Confirm` with "Existing users will be blocked straight away. Set a Free until date first?"
- [ ] **Step 4:** Run `pnpm --filter admin test && pnpm --filter admin typecheck && pnpm --filter admin lint`. Expect PASS.
- [ ] **Step 5:** Commit `feat(admin): membership settings, members, payments and dashboard tiles`.

### Task 9: Web: /pay page, vendor portal membership, policy pages, CSP

**Files:**
- Create:
  - `apps/admin/lib/razorpay.ts`
  - `apps/admin/app/pay/page.tsx`
  - `apps/admin/app/vendor/(portal)/membership/page.tsx`
  - `apps/admin/app/(site)/refund-policy/page.tsx`
- Modify:
  - `apps/admin/lib/securityHeaders.ts`: add `https://checkout.razorpay.com` to `script-src`; add `https://api.razorpay.com` and `https://checkout.razorpay.com` to `frame-src` and `connect-src`; change Permissions-Policy `payment=()` to `payment=(self "https://checkout.razorpay.com" "https://api.razorpay.com")`
  - `apps/admin/lib/vendor/nav.ts` (a Membership item)
  - the portal Today's menu publish handler in `apps/admin/lib/vendor/menu.ts` or `api.ts` (open the gate dialog on `membership_required`)
  - `apps/admin/app/terms/page.tsx` (a Membership section)
  - the `(site)/for-vendors` page (price from public plans, with a fallback)
  - the site footer links (Refund policy)
- Test: `apps/admin/test/pay.test.tsx` and `apps/admin/test/security-headers.test.ts` (extend it)

**Interfaces:**
- Consumes: `payments-create-order` and `payments-confirm` through `sb().functions.invoke`; `razorpayIds`.
- Produces:
  - `loadCheckout(): Promise<void>`: injects the script once
  - `openCheckout(o: {key: string; orderId: string; name: string; description: string; prefillContact?: string}): Promise<{status:'success'; ids: ConfirmPayment} | {status:'cancelled'} | {status:'failed'; reason: string}>`
  - `returnUrl(r): string`: returns `pheri://membership/return?status=…&order_id=…&payment_id=…&signature=…`. Only the fixed `pheri://membership/return` target is ever used, so there's no open redirect.
  - **`/pay?order=<order_id>` page:**
    - validates `order` with `razorpayIds.order_id`, otherwise shows "This payment link isn't valid"
    - uses the key from `process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID` (never from the URL), otherwise shows "Payments aren't set up yet"
    - opens checkout automatically and also shows a "Pay now" button
    - on any result it sets `window.location` to `returnUrl(result)`
    - needs no login

- [ ] **Step 1: Write failing tests:**
  - `returnUrl({status:'success', ids})` starts with `pheri://membership/return?status=success&order_id=order_`
  - `/pay` with `order=javascript:alert(1)` renders the invalid message and does not load the script
  - `/pay` with no env key renders "Payments aren't set up yet"
  - CSP contains `script-src` … `https://checkout.razorpay.com`; Permissions-Policy no longer has `payment=()`
  - portal membership page:
    - with `payments_enabled: false` it shows the contact text
    - success calls `payments-confirm` with the three ids, then shows "You're a member until <IST date>"
- [ ] **Step 2:** Run `pnpm --filter admin test -- pay security-headers`. Expect FAIL.
- [ ] **Step 3:** Implement it. The portal page shows the status, plan, perks, Pay, history and receipts, using `membership_status` and `my_payments`. `/refund-policy` copy:
  - "Memberships are not refundable once paid."
  - "If you were charged twice or by mistake, contact us within 7 days and we'll refund the extra charge to your original payment method within 5–7 working days."
  - a link to /contact
- [ ] **Step 4:** Run `pnpm --filter admin test && pnpm --filter admin typecheck && pnpm --filter admin lint && pnpm --filter admin build`. Expect PASS.
- [ ] **Step 5:** Commit `feat(web): hosted Razorpay checkout page, portal membership, refund policy`.

### Task 10: Mobile: membership feature (sheet, screen, checkout)

**Files:**
- Create:
  - `apps/mobile/src/features/membership/api.ts`
  - `apps/mobile/src/features/membership/checkout.ts`
  - `apps/mobile/src/features/membership/logic.ts`
  - `apps/mobile/src/features/membership/MembershipSheet.tsx`
  - `apps/mobile/src/features/membership/MembershipView.tsx`
  - `apps/mobile/app/account/membership.tsx`
  - `apps/mobile/app/account/receipt.tsx`
- Modify: `apps/mobile/src/i18n/en.ts` (a `membership` section)
- Test: `apps/mobile/__tests__/membership.test.tsx`

**Interfaces:**
- Consumes: `membership_status`, `my_payments`, `payments-create-order` and `payments-confirm`; `MembershipStatus`, `planLabel`, `formatPaise` and `istDateLabel` from shared.
- Produces:
  - `membershipKeys = { status: ['membership','status'], payments: ['membership','payments'] }`
  - `useMembershipStatus()` (React Query; refetches on app focus)
  - `createMembershipOrder(): Promise<{key_id; order_id; amount_paise}>`
  - `confirmMembershipPayment(ids: ConfirmPayment): Promise<'activated'|'already'>`
  - `payInBrowser(orderId: string, base = process.env.EXPO_PUBLIC_BASE_URL ?? 'https://pheri.anchorlit.in'): Promise<CheckoutResult>`. It uses `WebBrowser.openAuthSessionAsync(\`${base}/pay?order=${orderId}\`, 'pheri://membership/return')` and parses the result with `razorpayIds`. A dismissed browser gives `cancelled`.
  - `type PayState = 'idle'|'creating'|'paying'|'confirming'|'success'|'failed'|'cancelled'|'offline'|'error'`
  - `payReducer(s: PayState, e: PayEvent): PayState`, with events `start | created | result(CheckoutResult) | confirmed | confirmFailed | statusActive | reset`
    - `statusActive` from `cancelled`, `failed` or `confirming` → `success`
  - `<MembershipSheet visible role onClose onMember />`: calls `onMember()` after success
    - States: skeleton while status loads, offline, error with retry, `payments_enabled=false` ("Contact us to become a member" plus the Help link), vendor not verified ("You can become a member once we verify you"), and plan card (name, `planLabel`, perks, **Pay ₹99**, refund line)
    - While confirming it polls `membership_status` every 3 s for up to 30 s
  - `/account/membership` screen: status (Member until `istDateLabel`, In grace, Trial, Free until, Not a member), Renew / Become a member, payment history → `/account/receipt?id=`

- [ ] **Step 1: Write failing Jest tests:**
  - reducer:
    - `idle →start→ creating →created→ paying →result(success)→ confirming →confirmed→ success`
    - `paying →result(cancelled)→ cancelled →statusActive→ success` (Review Focus 2)
    - `confirming →confirmFailed→ failed`
  - `payInBrowser`:
    - a mocked `openAuthSessionAsync` returning `{type:'success', url:'pheri://membership/return?status=success&order_id=order_ABCDEFGHIJKLMN&payment_id=pay_ABCDEFGHIJKLMN&signature=<64 hex>'}` → success with ids
    - a bad signature format → `failed`
    - `{type:'dismiss'}` → `cancelled`
  - sheet renders:
    - payments off → the contact text, and no Pay button
    - vendor not verified → the verify text
    - a plan → `Pay ₹99` and `₹99 / 30 days`
    - offline → the offline banner
  - vendor variant: the Pay button height is at least 56
  - membership screen: an active paid member shows "Member until 7 Jan 2027" from a mocked status
- [ ] **Step 2:** Run `pnpm --filter mobile test -- membership`. Expect FAIL.
- [ ] **Step 3:** Implement it, using the existing `ui` components (Sheet, Button, Text, Skeleton, ErrorState, OfflineBanner) and tokens. All copy goes in `en.membership`.
- [ ] **Step 4:** Run `pnpm --filter mobile test && pnpm --filter mobile typecheck && pnpm --filter mobile lint`. Expect PASS.
- [ ] **Step 5:** Commit `feat(mobile): membership sheet, screen, receipts and browser checkout`.

### Task 11: Mobile: gates, banner, profile rows, offline queue

**Files:**
- Modify:
  - `apps/mobile/src/features/shop/CheckoutView.tsx`
  - `apps/mobile/src/features/vendor/MenuEditor.tsx` (or wherever Publish calls `runOrQueue`)
  - `apps/mobile/src/lib/offline/executor.ts` (add `'membership_required'` to `PERMANENT`)
  - the queue item label map (show `en.membership.queueBlocked` "Membership needed")
  - `apps/mobile/src/features/vendor/TodayView.tsx` (a `MembershipBanner`)
  - `apps/mobile/src/features/account/ProfileScreen.tsx` and `apps/mobile/app/(vendor)/me.tsx` (a "Membership" row → `/account/membership`)
- Create: `apps/mobile/src/features/membership/MembershipBanner.tsx`
- Test: `apps/mobile/__tests__/membership-gates.test.tsx` and `apps/mobile/__tests__/offline-queue.test.ts` (extend it)

**Interfaces:**
- Consumes: `useMembershipStatus`, `MembershipSheet` and `membershipBanner` (Tasks 1 and 10).
- Produces:
  - **Checkout:**
    - When `status.required && !status.active`, a caption line `en.membership.neededToOrder` shows above the button.
    - **Place order** opens the sheet instead of calling `placeOrder`.
    - A `membership_required` error from `placeOrder` also opens the sheet.
    - `onMember` resubmits with the same cart and the same idempotency key.
  - **Vendor publish:** the same pattern. `onMember` publishes again.
  - **Banner:** `<MembershipBanner status />` renders nothing for `'none'`. For `expiring`, `grace` and `expired` it shows the copy with a Renew button that opens the sheet.

- [ ] **Step 1: Write failing tests:**
  - checkout with status `required: true, active: false` → tapping `place-order` shows the sheet and doesn't call `placeOrder`
  - with `required: false` → `placeOrder` is called (unchanged)
  - `placeOrder` rejects with `membership_required` → the sheet opens
  - after `onMember`, `placeOrder` is called once with the same client id
  - vendor publish with the gate on → the sheet opens
  - executor: an RPC error `membership_required` → `PermanentError`; the queue item ends `failed` after one attempt with the label "Membership needed" (Review Focus 3)
  - banner renders for `grace` with "Renew by", and renders null for `none`
- [ ] **Step 2:** Run `pnpm --filter mobile test -- membership-gates offline-queue`. Expect FAIL.
- [ ] **Step 3:** Implement it.
- [ ] **Step 4:** Run `pnpm verify`. Expect PASS.
- [ ] **Step 5:** Commit `feat(mobile): membership gates on ordering and publishing, banner, profile link`.

### Task 12: Records, security gate, PR

**Files:**
- Modify:
  - `CLAUDE.md` §6: under the "Don't build anything outside version 1" line, add "Membership payments through Razorpay are in scope since 2026-12-05 (`docs/superpowers/specs/2026-12-05-membership-payments-design.md`)."
  - `docs/DECISIONS.md`: pass first; the confirm path as a server-side check; placeholder prices; the hosted `/pay` page instead of the native SDK; gates as triggers
  - `docs/QUESTIONS.md`: real prices and perks; GST registration and invoices; fresh terms acceptance; the Play payments policy review
  - `docs/HANDOFF.md` owner to-do (Razorpay account and test keys; Supabase function secrets; the webhook URL `https://<ref>.supabase.co/functions/v1/razorpay-webhook` with events `payment.captured`, `payment.failed`, `order.paid`, `refund.processed` and the same secret; `NEXT_PUBLIC_RAZORPAY_KEY_ID` on the web host; KYC for live mode; Subscriptions for autopay later)
  - `docs/PROGRESS.md` row
  - `docs/superpowers/specs/2026-12-05-membership-payments-design.md` §3 and §7 (the hosted `/pay` page)

- [ ] **Step 1:** Run `pnpm verify`, `npx supabase db reset && npx supabase test db`, and `cd supabase/functions && deno test --allow-env tests/`. Expect everything to PASS. Paste the counts into PROGRESS.
- [ ] **Step 2:** Run the `security-check` skill with 2.6 Payments in scope. Fix any NO-GO findings and keep the result block.
- [ ] **Step 3:** Commit the docs, then run `git push -u origin ccr-54c3bf58-djgfa6`.
- [ ] **Step 4:** Open a PR with `gh api repos/DurgeshBhusnale/Sabzi/pulls -f title="Membership and Razorpay payments (off by default)" -f head=ccr-54c3bf58-djgfa6 -f base=main -F body=@/tmp/claude-0/s/781252676193/scratchpad/pr.md`. The body covers what was built, the spec, the tests, the security block and the owner to-do, and ends with the attribution lines.

### Task 13: Live test-mode run (needs the owner's test keys)

**Owner does, outside chat:**
- puts `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` in Supabase → Edge Functions → Secrets
- registers the webhook in the Razorpay test dashboard
- tells us the public key id (`rzp_test_…`). It's public, so chat is fine.

- [ ] **Step 1:** Get network access for `api.razorpay.com`, `checkout.razorpay.com` and `lumberjack.razorpay.com` through `get_environment` → `update_environment`. The owner approves.
- [ ] **Step 2:** Deploy the migrations and the three functions to the owner's Supabase project, after the owner confirms which project. As admin, turn on `payments_enabled` and the gates with no `free_until`, on that test project only.
- [ ] **Step 3:** Run the admin app locally with `NEXT_PUBLIC_RAZORPAY_KEY_ID` set to the test key and pointed at the project. Then use a Playwright script in the scratchpad:
  - sign in as the seed vendor on `/vendor`
  - Membership → Pay → in the Razorpay iframe choose UPI `success@razorpay` → expect "You're a member until …"
  - check in SQL that one `memberships` row and one `paid` payment exist, and that `payment_events` has the webhook event
  - pay again with `failure@razorpay` → expect the failed state and a `failed` payment row
  - publish a menu → succeeds
- [ ] **Step 4:** Turn the switches back off. Record the results in `docs/PROGRESS.md`. Ask the owner to check the app flow on a phone (any build: the browser checkout needs no new native build).
