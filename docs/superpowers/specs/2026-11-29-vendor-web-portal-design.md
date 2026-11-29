# Vendor web portal

Date: 2026-11-29 · Owner: Durgesh · Status: draft for owner approval. Mockups (layout A chosen, report as shown): https://claude.ai/artifact/1hGBoWnRLxfifdqqCKMVNj

## 1. Why

Buyers stay on the mobile app. Vendors keep the app for work at the gate, but as they grow they need a bigger screen to **handle orders faster** (a busy morning has 30–40 orders) and to **see monthly sales reports**. A web portal gives them both, next to the app.

**Success:** a vendor can answer a whole visit's new orders, print what to carry, and mark the visit delivered from a laptop faster than on the phone; at the start of a month he can see last month's sales and how they compare with the month before.

## 2. Goals, non-goals, anti-goals

**Goals**
- Every vendor feature of the mobile app on the web (list in §5), except the two gate actions below.
- Orders built for speed: one table per visit, multi-select, bulk accept / reject / delivered, keyboard shortcuts, live updates with a sound, printable packing list and order slips.
- Monthly sales report with comparison to the previous month and a CSV download.
- The same sign-in as the app: **Google** and a **6-digit email code**. Same account, same data, on both.
- Professional look in Pheri's colours and fonts, layout A (forest sidebar console, like the admin panel and the Swiggy/Zomato partner sites).

**Non-goals (this project)**
- **"I've arrived", "Leaving soon", "I've left" and the stock photo stay phone-only** (owner, 2026-11-29): they happen at the gate, alert every follower, use GPS and the camera. The web shows their live status only.
- Passwords (the app has none; adding them is a separate decision). Phone OTP stays off as in the app.
- Buyer web shop, staff accounts for a vendor's helpers, payments, payouts, invoices, GST.
- Offline queue (the app's offline queue is for the gate; the web needs a connection).

**Anti-goals**
- A vendor seeing anything of another vendor, or any buyer's phone number (the privacy rule stands: name, flat and note only).
- A false arrival alert sent from a laptop.
- The admin panel getting weaker: admin sign-in (email + password + authenticator) and admin pages must not change or become reachable to vendors.

## 3. Approaches (owner picked A)

| | How | Trade-off |
|---|---|---|
| **A — chosen** | A vendor area inside the existing Next.js app `apps/admin` (which already serves the website, the admin panel and the QR pages), with its own sign-in page, layout and guard. | Reuses the Tailwind token setup, UI components, Supabase client, PDF code and Vercel deployment; fastest. Admin and vendor share one codebase and one deploy; one browser holds one Pheri session at a time. |
| B | A separate Next.js app `apps/vendor-web` on its own subdomain, shared UI moved to a package. | Clean split and own release cycle; about a day more set-up and a second app to maintain. Possible later without changing the database or sign-in. |
| — dropped | The Expo app on the web (react-native-web). | Phone screens don't suit wide tables and reports; camera and GPS features don't carry over. |

## 4. Sign-in and accounts

- **Where:** `/vendor/login`. All portal pages live under `/vendor/…` (the admin panel keeps `/vendors/…`, plural, for its vendor list).
- **Methods:** "Continue with Google" (`signInWithOAuth`, redirect back to `/vendor/auth/callback`) and "Use email instead" (`signInWithOtp` with a 6-digit code, then `verifyOtp`), exactly as the app. **No new auth API**: both apps use Supabase Auth; rights come from the account's role and the existing RLS and RPCs.
- **Address:** the same deployment as today, so `https://pheri.anchorlit.in/vendor` (the testing subdomain) and the main domain at launch.
- **Who gets in:** signed in and `role = 'vendor'` → portal. `role = 'buyer'` → "This is a buyer account. Vendors sign in with their vendor account." with Sign out. `role = 'admin'` → "This is a team account" with a link to `/login`. No role yet (new account) → sign-up (below).
- **Sign-up on the web** (same steps as the app): accept terms → name + mobile number (`complete_profile_with_phone`) → `set_role('vendor')` → business details (`vendors` row: shop name, vehicle, PMC ID, delivery, calls, PMC document upload to `pmc-docs`) → Pheri's daily items and own products → "Waiting for verification" status page. Until verified the portal works but shows the same "Buyers will see you after verification" banner as the app.
- **Owner set-up:** add `https://<web domain>/vendor/auth/callback` (and the Vercel preview pattern if wanted) to Supabase → Authentication → URL configuration → Redirect URLs; Google sign-in must be enabled for web (same Google provider as the app).
- **Session:** the existing browser Supabase client (`apps/admin/lib/supabase.ts`, session in local storage). Signing in as a vendor in a browser where an admin is signed in replaces that session (and vice versa); the admin layout already sends non-admins to `/login`.

## 5. Features (all of the app's vendor features)

Sidebar (layout A): **Today · Orders · Today's menu · My items · Stops · Reports · Reviews · QR code · Profile**, with the new-orders count on Orders and the vendor's name, status and rating at the bottom.

| Section | What it does | Uses (existing unless marked new) |
|---|---|---|
| Today | Greeting, next action (set menu / answer orders / done), today's stops with live status (expected, at the gate, leaving soon, left, skipped), unmarked-orders reminder, followers and stats tiles, "Not taking orders" banner. Arrival buttons replaced by "Tap I've arrived on your phone at the gate". | `my_stops_today`, `my_vendor_stats`, `vendor_orders` |
| Orders | Tabs New · Confirmed · Past; visit filter chips; table per visit (order, buyer + note, items, pickup/door + flat, total, status); select many → Accept all / Reject all (one note) / Delivered / Not delivered (one reason); per-row Accept, Reject (note, quick chips), Change price (per-line prices), final amount for weighed items; 5-second undo after marking; "What to carry" per visit; **Print packing list** and **Print order slips**; **Taking orders** switch (today's visits only); live updates with a sound and a browser notification while the tab is open. Keyboard: J/K move, X select, A accept, R reject, D delivered, ? help. | `vendor_orders`, `answer_order`, `mark_order_delivery`, `set_orders_paused`; refreshed every 15 s while the tab is visible and on focus *(builder call: Realtime on `orders` would send raw rows including `buyer_id`, which `vendor_orders` deliberately hides)* |
| Today's menu | Publish today's menu: daily items grouped by category, price per item (number field with ₹1–₹999 check; the wheel is a phone control), default prices fill in, "Last menu" copy, sold out per item, evening deal (−10/−20 %, unsold items, preview, once a day, only before the last stop is done). Stock photo: shown if taken today, otherwise "Take it with the phone app". | `publish_menu`, `set_sold_out`, `send_deal`, `my_deal_today`, menu reads as in the app |
| My items | Same as the app: Daily items (default price, remove, add from Pheri's list) and My products (status chips and reasons, On sale switch, add / edit with photo upload from the computer, remove). Product photos may be uploaded from files on the web (they are reviewed by the team; the camera-only rule applies to the daily stock photo, not product photos). | `my_items`, `set_usual_items`, `add_my_product`, `update_my_product`, `remove_my_item`, `vendor_items` updates |
| Stops | This week's stops by day; skip a visit / undo (with the "N orders will be rejected" warning); mark today done. Stops themselves are planned by the team (as in the app). | `my_stops_week`, `skip_stop`, `unskip_stop` |
| Reports | Month picker (current month and the 11 before): sales (delivered, final amount), orders delivered of accepted, accept rate, average order, each with change vs previous month; sales per day bar chart; sales by society; not-delivered and rejected counts with reasons; top items (quantity, orders, sales, change); **Download CSV** (one row per order line of the month). | **new** RPC `vendor_month_report(p_month date)` returning all figures in one JSON; CSV built in the browser from `vendor_orders(from, to)`. *Builder calls:* a month is by **visit date** (IST); sales = delivered orders at `final_amount`, else `total`; accept rate = accepted ÷ (accepted + rejected); top items from delivered orders' lines; months before the vendor joined show an empty state. |
| Reviews | Ratings summary, list, reply, flag. | existing review RPCs (`reply_review`, `flag_review`) and the vendor's review read |
| QR code | His QR code and the A6 sticker PDF (the admin panel's `buildStickerPdf`). | `vendors.code` |
| Profile | Business details (re-verification warning when name or PMC changes, as in the app), name, email (change with code), phone, notification settings for the phone app, sign out, delete account. | `saveVendorProfile` equivalent, `set_my_phone`, email change flow, `set_notify_pref`, `delete_my_account` |

**Every screen has** a loading skeleton, empty state, error state with retry and an offline banner (browser offline event); copy is short Indian English; prices as `₹40 / kg`; times in IST.

## 6. Build notes

- **Code layout (my call):** `apps/admin/app/vendor/(auth)/login`, `apps/admin/app/vendor/(auth)/auth/callback`, `apps/admin/app/vendor/(signup)/…`, `apps/admin/app/vendor/(portal)/{today,orders,menu,items,stops,reports,reviews,qr,profile}`; `apps/admin/lib/vendor/*` for data hooks and pure logic; `apps/admin/components/vendor/*`. A `VendorProvider` (like `AdminProvider`) loads `my_account` + the vendor row and guards the portal layout.
- **Shared logic:** move the pure order rules the app already has (`groupByVisit`, `whatToCarry`, `pastDays`, reprice helpers, cutoff and slot labels) from `apps/mobile/src/features/vendor-orders/logic.ts` and `menuLogic.ts` into `packages/shared` so app and web use one copy; app strings stay in `apps/mobile/src/i18n`, web strings in `apps/admin/lib/vendor/strings.ts` (web English mirrors the app's wording).
- **Database:** one new migration: `vendor_month_report`; pgTAP for the report (numbers on seed data, a vendor sees only his own, buyers and admins get `wrong_role`). No Realtime change.
- **Printing:** print styles (`@media print`) for the packing list and order slips; the browser's print dialog, no PDF library.
- **New-order alert:** when a refresh finds an order id not seen before, play a short sound file in `apps/admin/public/sounds/`; browser notification only after the vendor allows it (asked from a button, never on load).
- **No new dependencies** expected (Tailwind, supabase-js, pdf-lib, qrcode already in the app). Charts are plain HTML/SVG like the admin dashboard.
- **Tests:** Vitest + Testing Library for each page's states and the order actions (bulk accept, undo, keyboard), report maths and CSV; pgTAP for the migration; shared logic tests move with the code.
- **Docs:** DECISIONS (web portal in `apps/admin`, gate actions phone-only, sign-in methods, product photos from files), PROGRESS, RELEASE_CHECKLIST (redirect URL), HANDOFF.

## 7. Left to the builder

Exact copy, column widths, skeleton shapes, keyboard help layout, which sound, the CSV column order, query refresh times, how pages split into components.
