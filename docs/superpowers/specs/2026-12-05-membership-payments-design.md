# Membership and Razorpay payments

Date: 2026-12-05 · Owner: Durgesh · Status: approved by owner 2026-12-05 (pass first, autopay later)

This spec **overrides** `CLAUDE.md` §6 ("no online payments, fees or wallets, no subscriptions") and PRD §1 / non-goals **for membership payments only**. Everything else in that list (wallets, coupons, payment for vegetables, udhaar) stays out.

## 1. Why

The owner wants Pheri to earn money from a paid membership on both sides, the way Swiggy One, Zomato Gold and Blinkit memberships work: a membership for a real-world service (getting vegetables from your society's vendors, or selling to societies), paid with Razorpay.

The owner wants it built now and **switched off** until they decide to launch. Admin controls whether membership is required, whether online payment is offered, and the price.

**Success:** with the switches on and Razorpay test keys in place, a buyer who is not a member tries to place an order, pays in the app, and the order goes through. A vendor does the same before publishing a menu. With the switches off, the app works exactly as it does today.

## 2. Goals, non-goals, anti-goals

**Goals**
- One membership plan for buyers and one for vendors. Admin sets price, length (days) and the list of perks.
- **Buyer gate:** buyers browse freely but need an active membership to **place an order**.
- **Vendor gate:** vendors browse and set up freely but need an active membership to **publish a menu**.
- Razorpay payment for a **fixed-length pass** (for example ₹99 for 30 days). Built and tested in Razorpay test mode.
- Admin switches, admin grant/extend/cancel, members list, payments list, dashboard numbers.
- Expiry reminders, payment history, a receipt screen.
- A data model that adds **autopay** later (Razorpay Subscriptions) without changing the gates or screens (§10).

**Non-goals (this project)**
- Autopay or recurring mandates. They come in a later project (§10).
- Deciding what members get beyond the two gates. The perks text is editable by admin; real perks come later.
- GST invoices with GSTIN. We show a plain receipt only.
- Payment for vegetables, wallets, coupons, referral credit, or refunds made from inside our app.
- Several plans per role, discounts or promo codes.

**Anti-goals (a failure even if it works)**
- A membership that turns on because the **app** said "paid". Only our server decides, after checking with Razorpay (§6).
- A charge for an amount that came from the phone instead of the server.
- Turning a switch on and locking out existing users with no warning. "Free until" (§4) exists for this.
- The offline queue retrying a blocked publish forever.
- Any change in behaviour while `membership_required` is off for that role.
- A Razorpay secret in the app, the admin client, logs or git.

## 3. Approaches

| | Approach | Trade-off |
|---|---|---|
| **A (picked)** | **Pass:** a one-time Razorpay payment buys N days. The user renews by paying again. | Works with every UPI app, cards and netbanking. Simple to test. The user has to remember to renew, so reminders matter. |
| B | **Autopay** (Razorpay Subscriptions): a mandate is set up and charged each period. | Keeps more members. About twice the work: mandate set-up, failed charges, halted and cancelled states, and a new Razorpay plan for each price change. Razorpay has to turn on Subscriptions for the account. |
| C | **Pay on the website only.** The app just checks membership status. | No in-app payment at all. Worse for buyers, who mostly never visit a website. |

The owner preferred autopay but agreed to start with A, on the condition that B can be added later without rework (§10). C stays as an emergency fallback: if Google Play objects, admin turns off `payments_enabled`, and vendors pay on the `/vendor` portal or through a payment link the admin sends.

**Checkout method, my call (changed while planning, 2026-12-05):**
- **App:** our own hosted page `/pay` (Razorpay Checkout.js), opened in a browser tab with `expo-web-browser`, which is already a dependency. It returns to the app through `pheri://membership/return`.
- **Why not the native `react-native-razorpay` SDK:** it can't be built or checked in the cloud environment, React Native 0.88's new architecture makes it a compatibility risk, and the browser tab still opens UPI apps on Android.
- **Vendor web portal:** the same Checkout.js helper.
- **Later:** the native SDK can be swapped in behind the same create-order and confirm functions.

## 4. Rules

| Rule | Decision |
|---|---|
| Who needs membership | Buyers to **place an order**. Vendors to **publish a menu**. Nothing else is gated: vendors stay visible, and arrival, stops and replying to orders all keep working. |
| Enforced when | `membership_required.buyer` / `.vendor` is true (each defaults to **false**). |
| Online payment offered when | `payments_enabled` is true (default **false**). When it is off, the membership screen says "Contact us to become a member" and admin grants membership by hand. |
| Active member | Any of: a membership row with `starts_at ≤ now < ends_at` that isn't cancelled; `now < profiles.created_at + trial_days[role]`; `now < free_until`; or, for vendors only, inside the grace period. |
| Grace period | Buyers 0 days, vendors 2 days after `ends_at` (`grace_days`). |
| Free trial | `trial_days` per role, default 0. Counted from account creation. It is worked out when needed, not stored as a row. |
| Switching it on | Admin sets `free_until` (a date, IST end of day, applies to everyone) before turning `membership_required` on. |
| Buyer expiry | Orders already placed carry on as normal. New orders are blocked. |
| Vendor expiry | A menu already published today stays live and **can still be edited** until midnight IST. A new day's menu is blocked. Existing orders can still be answered and marked. |
| Vendor must be verified | A vendor can pay only when `vendors.status = 'verified'`, so we never charge someone we then reject. |
| Buying while active | Allowed. The new pass starts at the current `ends_at`, so days stack. Cap: `ends_at` no more than 3 periods ahead. |
| Price change | Applies to new purchases only. Each payment stores the amount it was charged. |
| Refunds | No self-service refunds. Admin refunds from the Razorpay dashboard. A **full** refund cancels the membership it bought (via webhook). A partial refund is only recorded. |
| Account deletion | No refund. Payment rows are kept for accounting, with the user link removed (`on delete set null`). |
| Money | Integer **paise** in the database. Price includes GST. INR only. Displayed as `₹99 / 30 days`. Times stored in UTC and shown in IST. |

## 5. Data model (new migration)

- **`app_settings` rows** (public, so the app can read them):
  - `payments_enabled` `false`
  - `membership_required` `{"buyer": false, "vendor": false}`
  - `grace_days` `{"buyer": 0, "vendor": 2}`
  - `trial_days` `{"buyer": 0, "vendor": 0}`
  - `free_until` `null`
- **`membership_plans`**: `id`, `role` (`buyer`/`vendor`), `name`, `price_paise` (> 0), `duration_days` (1–366), `perks` (text array, at most 8 lines of up to 80 characters), `active`, `razorpay_plan_id` (null now, for autopay later), timestamps.
  - At most one active plan per role (partial unique index).
  - Seeded as **placeholders**, my call: vendor ₹99 / 30 days (the figure the PRD backlog uses), buyer ₹99 / 30 days. The owner changes them in admin.
- **`memberships`**: `id`, `user_id`, `role`, `plan_id`, `starts_at`, `ends_at`, `source` (`payment` | `admin_grant` | `autopay`, the last for later), `payment_id` (null unless the source is a payment), `granted_by` (admin id), `note`, `cancelled_at`, `cancel_reason`, `created_at`.
- **`payments`**: `id`, `user_id` (nullable), `role`, `plan_id`, `amount_paise`, `currency`, `razorpay_order_id` (unique), `razorpay_payment_id` (unique, nullable), `status` (`created` | `paid` | `failed` | `refunded` | `mismatch` | `expired`), `failure_reason`, `paid_at`, `created_at`.
- **`payment_events`**: `event_id` (primary key, from the `x-razorpay-event-id` header), `type`, `received_at`, `payload`. Used to drop duplicate webhooks.
- **Functions:**
  - `membership_status(p_user uuid default auth.uid())` returns active, source (`paid` / `trial` / `free_until` / `grace` / `none`), `ends_at`, `in_grace`, `required`, plus the plan and `payments_enabled`, for the app.
  - `require_membership(role)` raises `membership_required` when the gate is on and the user isn't active.
  - `activate_payment(...)` and `mark_payment_*` are **service role only** and run in one transaction.
  - `admin_grant_membership(user, days, note)`, `admin_cancel_membership(id, reason)`, `admin_members(...)`, `admin_payments(...)`, `admin_set_plan(...)`.
- **Gates:**
  - `place_order` calls `require_membership('buyer')`.
  - `publish_menu` calls `require_membership('vendor')`, unless today's (IST) menu already exists, in which case edits are allowed.
- **Row Level Security:**
  - Users read only their own `memberships` and `payments`.
  - Anyone signed in reads **active** plans.
  - Clients write to none of these tables directly.
  - `payment_events`: no client access.
  - Admin access goes through admin RPCs only, with the same 2-step login rule as the other admin RPCs.

## 6. Payment flow and security

```
App / portal           Edge functions (secret key here)        Razorpay
 Pay ──────────▶ payments-create-order ──── create order ─────▶
                   (price from DB, never from client)
      ◀── key_id, order_id, amount ──
 Checkout (SDK / Checkout.js) ─────────── user pays ──────────▶
      ◀── payment_id, signature ──
 payments-confirm ─▶ check signature + GET /payments/{id} ────▶   (fast path)
                    activate_payment()
                 razorpay-webhook ◀── payment.captured / order.paid / payment.failed / refund.processed
                    check X-Razorpay-Signature, dedupe on event id, activate_payment()  (reliable path)
```

- **`payments-create-order`** (user JWT):
  - Zod-validates an empty or `{}` body.
  - Checks, in order: role is buyer or vendor; `payments_enabled`; an active plan exists; the vendor is verified; the 3-period cap; and no more than 5 orders created per user per hour.
  - Creates the Razorpay order with `amount = plan.price_paise`, `receipt = payments.id` and `notes.user_id`, and inserts a `created` payment row.
- **`payments-confirm`** (user JWT): the client sends the three Razorpay ids.
  - The server checks `HMAC_SHA256(order_id|payment_id, key_secret)` in constant time.
  - It then **fetches the payment from Razorpay's API** and requires `status = captured`, the same order id, and `amount` equal to the stored amount.
  - Only then does it call `activate_payment`. The app's word is never enough. This is the server-side check `SECURITY_CHECKLIST` 2.6 asks for.
- **`razorpay-webhook`** (no JWT):
  - Checks `X-Razorpay-Signature = HMAC_SHA256(raw body, webhook_secret)` in constant time.
  - Inserts into `payment_events` first, and a duplicate event id returns 200 and does nothing.
  - Compares the amount with the stored row. A different amount marks the payment `mismatch` and does not activate it.
- **`activate_payment` is idempotent.** It keys on `razorpay_payment_id`, so the confirm path and the webhook can both run safely.
- Rows still `created` after 24 hours are marked `expired` by a daily cron.
- **Secrets** live only in edge function secrets: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`. `.env.example` lists the names only. The key id is public and comes back from create-order.
- **Other rules:** CORS uses the existing `ALLOWED_ORIGINS` allow-list. No request bodies or secrets are logged. The admin CSP gains `checkout.razorpay.com` and `api.razorpay.com` for script, frame and connect.
- **Razorpay account setting:** automatic capture on, so payments are captured without an extra call.

## 7. App (Expo)

- **Become a member** (shared by buyer and vendor, opened as a sheet from a gate or as a screen from Profile):
  - Shows the price and length, the perks list, a **Pay ₹99** button and a short refund line.
  - States: loading skeleton, offline, error, payments off ("Contact us"), vendor not verified yet, paying, confirming ("Confirming your payment…", polls `membership_status` for up to 30 s), success, failed, cancelled by user.
- **Buyer:**
  - Checkout shows a small "Membership needed to order" line before the button when the gate is on and the buyer isn't a member.
  - Tapping **Place order** opens the sheet. After a successful payment the order is placed with the same cart.
  - A server `membership_required` error also opens the sheet.
- **Vendor:**
  - **Publish** opens the sheet when the vendor isn't a member.
  - Banner on Today: expiring in ≤ 3 days, in grace ("Renew by <date> to keep publishing"), or expired.
  - The offline queue treats `membership_required` as a **permanent error**, and the queued item shows "Membership needed".
- **Profile → Membership:** status, valid until (IST), Renew / Extend, payment history, and a receipt per payment (date, amount, Razorpay payment id, period covered).
- **Rules that carry over:** all strings in `en.ts`; tokens only; vendor primary buttons at least 56 dp tall. There's no design file for these screens, so they follow the existing sheet and Profile patterns.
- **Dependency:** none new. Checkout runs on `/pay` in a browser tab, and no new development build is needed.

## 8. Vendor web portal (`/vendor`)

- A **Membership** page with the same content as the app screen, paying with Checkout.js through the same two edge functions.
- The publish action on **Today's menu** shows the same gate.

## 9. Admin

- **Settings → Membership:**
  - the switches from §5 and `free_until`
  - one plan card per role (price in ₹, days, perks)
  - a warning before turning `membership_required` on while `free_until` is empty
- **Members page:** filter by role and status (active / grace / trial / free / expired / never). Row actions: **Give or extend N days** and **Cancel** (each needs a reason).
- **Membership on existing pages:** the buyer and vendor detail pages show membership status and payments.
- **Payments page:** a list with status, amount, user, Razorpay ids and failure reason, plus a "Problems" filter (failed / mismatch).
- **Dashboard tiles:** active members per role, and this month's revenue (paid minus refunded).
- **Website:**
  - a new `/refund-policy` page (cancellation and refunds)
  - a membership section in `/terms`
  - the price visible on `/for-vendors`
  - `/contact` already exists

  Razorpay asks for these pages before it activates live mode.

## 10. Autopay later (how it plugs in)

- **Razorpay plan:** `membership_plans.razorpay_plan_id` holds the Razorpay plan. A price change creates a new one.
- **New edge function:** `payments-create-subscription` returns a `subscription_id`, and checkout opens with it.
- **Webhook:** `subscription.charged` calls the same `activate_payment` with `source = 'autopay'`, which adds a period. `subscription.halted` / `cancelled` just stop further extensions.
- **No change needed** to gates, `membership_status`, screens (beyond an "Auto-renew" option) or admin lists. People on a pass keep their days.

## 11. Notifications

- **New types:** `membership_expiring` (3 days and 1 day before `ends_at`) and `membership_expired`.
- **Schedule:** a daily pg_cron job at 10:00 IST, at most one of each per membership period.
- **Copy:** builders go in `packages/shared/src/notifications.ts` with tests, and the messages are sent through the existing `notify` function.
- **Paid memberships only:** trial, grace and free-until periods trigger no reminders.

## 12. Testing

- **pgTAP:**
  - each gate on and off
  - trial, free_until, grace, stacking and the cap, cancel
  - the edit-today exception
  - row-level security on every new table
  - admin RPCs refused without admin / 2-step login
  - `activate_payment` idempotency and the amount mismatch
- **Deno:**
  - webhook signature (good, bad, missing)
  - duplicate event
  - confirm-path signature plus an API status, order or amount mismatch
  - create-order refusals (switch off, unverified vendor, cap, rate limit)
  - the Razorpay API is mocked
- **Shared (Vitest):** Zod schemas, paise ↔ ₹ formatting, membership-status helper, notification copy.
- **Mobile (Jest):**
  - every sheet state
  - buyer resumes placing the order after paying
  - vendor publish gate
  - queue treats `membership_required` as permanent
- **Admin (Vitest):** settings form validation, members actions.
- **Live test mode, once the owner adds test keys:**
  - edge functions deployed to the owner's Supabase project
  - the webhook registered in the Razorpay test dashboard
  - Playwright pays on `/vendor` with Razorpay's test UPI (`success@razorpay`) and a failing one, and checks the webhook turned the membership on
  - the owner checks the app checkout on a phone (any build; no new native build is needed)
  - this cloud session needs network access to `api.razorpay.com` and `checkout.razorpay.com`
- **Security gate:** run `security-check` with 2.6 Payments now applicable. The result goes in the PR.

## 13. Order of work (one PR each, all switched off)

1. **Database:** settings, tables, functions, gates, row-level security, pgTAP; shared Zod schemas and types.
2. **Edge functions:** create-order, confirm, webhook, expiry cron; Deno tests.
3. **Admin:** settings, members, payments, dashboard, website pages.
4. **App and portal:** membership sheet and screen, gates, banners, Checkout.js; the new dependency.
5. **Reminders:** expiry notifications.
6. **Live test-mode run** with the owner's keys. Record the results in `PROGRESS.md`.

## 14. Records to update in the build PRs

- **`CLAUDE.md` §6:** note that membership payments are in scope because of this spec.
- **`DECISIONS.md`:** pass first, autopay later; the confirm path as a server-side check; placeholder prices; native SDK.
- **`QUESTIONS.md`:**
  - real prices and perks
  - GST registration and invoices
  - whether changed terms need a fresh "I agree"
  - the Google Play payments policy review before going live
- **`HANDOFF.md` owner to-do:**
  - Razorpay account and test keys
  - the webhook URL and secret in the Razorpay dashboard
  - KYC for live mode
  - turning on Subscriptions for autopay
- `PRD.md` and `DESIGN_BRIEF.md` are not edited, as the project rules require.

## 15. Left to the builder

- Screen layouts and copy within the existing patterns.
- The exact cron times.
- Error-code names beyond `membership_required`.
- How the admin lists paginate.
