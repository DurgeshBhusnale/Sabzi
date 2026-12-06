# Decisions

Newest first. Short entries: date, decision, why. Do not reverse a decision without adding a new entry that explains why.

## 2026-11-29 — Vendor web portal (spec `docs/superpowers/specs/2026-11-29-vendor-web-portal-design.md`)
- **Where:** a vendor area at `/vendor` inside `apps/admin` (owner picked option A over a separate app). Same deployment, so `https://pheri.anchorlit.in/vendor`. Layout A: forest sidebar console like the admin panel and partner portals.
- **Sign-in:** Google and the 6-digit email code, the same account as the app; no passwords, no new auth API. Buyer and team accounts get a "not a vendor account" screen. New vendors can sign up on the web (terms, name, mobile, business details, then My items).
- **Every app vendor feature except the gate actions:** "I've arrived", "Leaving soon", "I've left" and the stock photo stay on the phone (owner); the web shows their live status.
- **Orders refresh every 15 s** while the tab is visible (no Realtime on `orders`, whose raw rows carry `buyer_id`, which `vendor_orders` hides). New orders play a short sound and, if allowed, show a browser notification.
- **Bulk actions run order by order** so one order that changed meanwhile (`order_closed`) never blocks the rest; the vendor is told how many were left as they were.
- **Monthly report** (`vendor_month_report`): a month is by visit date (IST); sales are delivered orders at `final_amount`, else `total`; accept rate = accepted ÷ (accepted + rejected); items from delivered orders' lines. CSV is built in the browser, one row per order line.
- **Product photos on the web are uploaded from files** (≤ 1 MB, the bucket's limit); the team reviews them anyway. Prices are typed into number fields (the price wheel is a phone control).
- **Shared order rules** (`groupByVisit`, `whatToCarry`, `pastDays`, reprice helpers…) moved to `packages/shared/src/vendorOrders.ts`; the app re-exports them.
- The web's thin data layer (`apps/admin/lib/vendor/api.ts`) repeats the app's calls rather than sharing a client module (the app's calls depend on React Native); merging them is a later refactor.

## 2026-11-29 — Vendor catalogue: owner answers
- **Sprouts leave Pheri's list.** "Moong sprouts" and "Mixed sprouts" are archived (old menus and orders keep them) and removed from every vendor's list (migration `20261201000200`). Pheri's list is vegetables and fruits; sprouts are vendors' own products.
- **Admins see a buyer's full phone number** on the buyer page, to settle disputes. The buyers list stays masked; vendors still never see buyer numbers. This replaces the masked-only call below.
- **"Not taking orders today" blocks today's visits only.** Checkout leaves out today's visits and the database refuses an order for today; buyers can still order for a later visit (ADD stays on, with a "No orders for today" notice). This replaces the "any visit" call below.

## 2026-11-29 — Vendor catalogue, admin vendor and buyer pages (spec `docs/superpowers/specs/2026-11-29-vendor-catalogue-admin-360-design.md`)
- **Two kinds of item (owner).** *Daily items* are Pheri's list (vegetables and fruits), priced every day on the menu. *Own products* (sprouts, pickles…) are added once by one vendor with a standing price and stay on sale until he pauses or removes them; they never go on the daily menu, sold-out list or evening deals.
- **"Hers only" (owner).** Approving an own product keeps it that vendor's (`is_custom` stays true); other vendors cannot list it. Names are unique on Pheri's list and per vendor among own products. `approve_item` no longer moves items to the master list.
- **Review status** `pending` / `approved` / `rejected` (+ reason, ≤ 200) on `items`; `approved` is kept in sync by a trigger so older reads still work, and a vendor's own insert is always pending. The vendor gets a `vendor_item_review` push either way (transactional, not held by quiet hours). Buyers see approved items only (the old shop showed a pending product the vendor had put on his menu).
- **Edits:** name, photo or description of an approved product send it back for approval and hide it until then (no draft/live copy in the pilot). Price, unit, category and pause need no approval. Any edit of a rejected product resubmits it.
- **Remove:** an own product used by an old menu or order is archived (`archived_at`), otherwise deleted. Removing a daily item only takes it off the vendor's list.
- **Default price** (`vendor_items.price` on a daily item) fills the menu editor's price when the item isn't on today's menu yet; today's price wins; it never publishes anything. `set_usual_items` replaces the old delete-and-insert so default prices and own products survive.
- **"Not taking orders today"** (`vendors.orders_paused_on`): blocks new orders for any visit until midnight IST (a trigger on `orders` raises `orders_paused`); open orders stay; arrivals and the menu still work. Buyers see a notice and ADD is off.
- **Admin hides one item** from one vendor's shop with a reason (`vendor_item_hides`, kept even if the vendor removes and re-adds the item). The vendor sees the reason in My items.
- **Admin edits for the vendor:** add/remove daily items, default and standing prices, pause, and today's menu price. Every such change, item reviews, hides, status changes (trigger), closed reports and hidden reviews are written to `admin_actions`; internal notes live in `admin_notes`. Both are readable by admins only.
- **Admin buyer pages** show a masked phone only (`+91 ••••• •1234`); no new RPC returns a buyer's full number (QUESTIONS 2026-11-29).
- **A vendor with only own products** can finish sign-up and has a store without ever publishing a daily menu (`shop_menu` returns his products with null menu fields).
- **One photo per product** for the pilot (the item sheet shows one big image); several photos later if needed.

## 2026-11-29 — Request flow retired
- All three lanes merged (#36 buyer shop, #37 vendor + admin, #38 buyer account), so the request flow was removed in one final PR: screens, API, shared helpers, notify kinds, analytics events and the database objects. Visit-slot helpers live on in `packages/shared/src/visits.ts`; `request_cutoff` and `request_miss_reason` stay because orders use them. The per-vendor "Request replies" switch is gone (order updates are always sent); the `follows.notify_requests` column stays unused rather than dropping it.

## 2026-11-29 — Buyer shop revamp (owner decisions; spec `docs/superpowers/specs/2026-11-29-buyer-shop-revamp-design.md`)
- **Pheri's buyer app becomes a shop like Toing / Blinkit / Swiggy:** product-first Home (search, category tiles, one rail per vendor), vendor store pages with a 2-column grid, item sheet, cart, checkout, Orders tab. Layout references in `docs/design/references/toing/` (layout only; Pheri tokens and components). Vendors still own the stock and deliver it themselves.
- **One vendor per cart.** Adding another vendor's item shows a "Start a new cart?" dialog (Keep current / Start new), like Swiggy.
- **Orders replace requests (option A).** The buyer orders at the listed price (today's menu, else the vendor's last published menu). The vendor accepts (optional note), rejects (note required) or changes a price. Only a price rise asks the buyer again; a lower price confirms straight away. Nothing shows as confirmed before the vendor accepts. The vendor cannot remove single items.
- **Pickup at the gate and door delivery are both free;** door delivery is offered only when the vendor has `delivery_available`. No fee rows, no online payment.
- **Addresses:** one per society (tower/wing + flat), max 3; door delivery asks for the flat once if missing.
- **Categories** are an admin-managed table (Vegetables, Leafy greens, Fruits, Exotic, Sprouts & healthy, Herbs & others); items get a category and short description; new `pack` and `box` units for packaged products.
- **No "Popular" tags** anywhere (owner). **Deal drops parked;** Home keeps an empty banner slot. **Evening deal prices are display-only** in this revamp (they arrive after that day's order cutoff).
- **Claude's calls (builder check):** buyers with a confirmed order get "Ramesh is at Gate 1 with your order" on arrival even if they don't follow or muted arrivals; skipping a visit, suspension or account deletion rejects/cancels open orders automatically; unanswered orders expire when the visit starts; max 5 open orders, 30 lines; kg in 250 g steps; buyer may cancel a confirmed order until the order cutoff.
- **Requests are retired in the last lane**, after testers install the new build (old request data is test data and is not migrated).
- **Build order:** one base PR (database, notifications, shared types, API, cart), then three parallel lanes (buyer shop; buyer account; vendor + admin + retire requests).

## 2026-11-15 — UX audit fixes (docs/audit/UX_AUDIT.md)
- **Owner-decision items use the audit's safe defaults (§6) until the owner decides:** the Home society switcher stays (My societies added to Profile); the ratings bars stay on the vendor page (2 reviews); 4 buyer tabs; forest headers on list tabs follow the v4 design; the vendor stats strip becomes one line under the next action; the "I've arrived" FAB stays visible but secondary until the menu is live.
- **UX-47 not done (role card auto-advance):** the role is permanent (`set_role` locks it), so one tap must not commit it. The explicit Continue stays.
- **`textMuted` is #666D65, not the audit's #6A7169:** the proposed value is 4.28:1 on the new `sectionBg`, below WCAG AA.

## 2026-11-15 — Audit P2 fixes
- **Re-verification (SEC-10):** a verified vendor who changes the shop name or PMC number/document goes back to `pending` (reason `details_changed`) until an admin approves again. Photo, vehicle and toggles stay live: vendors refresh their photo often, and a name or ID is what buyers trust. The details screen warns before saving.
- **`email_login_available` no longer callable logged out (SEC-08):** it let anyone test whether an email has an account. The only caller was the old "existing emails only" S-05 rule (`allowSignUp: false`), which is not used. `otp_status` stays public because phone sign-in needs it before login.
- **SEC-11 (multi-account ratings) accepted for the closed test:** ratings already need a 3-day follow and one per account. Before the public pilot, decide on CAPTCHA (Auth → Bot protection) or a verified phone to rate.

## 2026-11-08 — Brand Pheri, subdomain, email sign-in (owner decisions)
- **Name Pheri** in `APP_NAME` and the app name; user-facing strings read `APP_NAME`. Internal names (`@sabzi/*` packages, storage keys, repo) stay — renaming them would churn every import for no user benefit.
- **App id `in.anchorlit.pheri` and scheme `pheri://`** now, before any store upload, because the Android package name can never change after publishing. `APP_ID` / `APP_SCHEME` constants feed the Play Store link, App Links file and web "Open" links.
- **Default base URL `https://pheri.anchorlit.in`**, still overridable by env.
- **Email sign-in/sign-up uses a 6-digit code, not a password**: same screen pattern as the designed S-05, nothing to forget or reset, and Supabase links it with a Google identity on the same email. Email templates show the code (`supabase/templates/`); code expiry 10 minutes, one email per 30 s.

## 2026-11-08 — Google sign-in for the testing phase (owner decision)
- **Reverses "phone OTP mandatory"** (2026-11-05 product decisions) for now: SMS OTP in India needs DLT registration, which isn't done. Sign-in is Google via Supabase OAuth with PKCE (`expo-web-browser` auth session → `sabzi://auth/callback?code=…` → `exchangeCodeForSession`). No native Google SDK, so no extra Android config beyond the redirect URL.
- **Phone OTP is switched off, not removed**: a feature flag (`AUTH_METHODS.phoneOtp`) rather than commented-out code, so the screens, edge functions and tests keep compiling and passing and can be turned back on with one change. The local stack keeps the phone provider on so the seeded test users and integration tests still work.
- **Mobile number in profile building**, stored in `profile_phones` with no select grant to app users; owners read their own last 4 digits through `my_account`, admins through admin functions. `user_phone()` prefers a future OTP-verified number. Not unique while unverified (see QUESTIONS).
- **Base URL from env** (`EXPO_PUBLIC_BASE_URL`, `NEXT_PUBLIC_BASE_URL`; `app.config.ts` sets the App Links host) so the testing subdomain and the launch domain need no code change.

## 2026-11-05 — M12 hardening
- **New on-tint text tokens** (`onPrimaryTint`, `onErrorTint`, `onInfoTint`, `onDealAmber`): the design's primary/error/info text on their tints measured 4.3–4.49:1 and the dark-mode deal badge 1.14:1; small pill text needs 4.5:1. Brand colours themselves are unchanged.
- **Lists are not virtualised yet**: every list in v1 is bounded (≤ 50 items, a handful of vendors per society, 7 days of notifications) and rendered inside one scroll view per screen. Switch to `FlatList` if a list grows past ~100 rows.
- **Background location and storage permissions are blocked** in `app.json`; only foreground location, camera and notifications are requested.
- **Icons are generated** from `apps/mobile/assets/brand/mark.svg` (placeholder mark; regenerate when the brand is final).

## 2026-11-05 — M11 analytics
- **PostHog via its HTTP batch API, not the SDK**: no autocapture or session replay (privacy), no extra native modules, ~60 lines. Distinct id is a random per-install id.
- **Retention is measured server-side** from a one-row-per-day `app_opens` table (dashboard numbers come from SQL, per TECH_SPEC §10). Pilot start comes from `app_settings.pilot_start_date`, else the first buyer sign-up.
- **Active vendor** = published a menu on 5+ of the 7 days ending the selected date; **alert usefulness** = arrival notifications opened within 15 minutes / sent, from `notifications.opened_at`.
- **Charts are hand-written SVG** (2 series, primary + info, palette validated for colour-blind separation) to avoid a chart library in the admin bundle.

## 2026-11-05 — M10 QR
- **The web fallback lives in the Next.js app** (public routes `/v/[code]`, `/s/[id]`, `/.well-known/assetlinks.json`) rather than an edge function, so one deployment serves the admin panel, the QR pages and App Links verification.
- **PDFs are made in the admin's browser** with pdf-lib: no server route needs admin credentials, and the vendor photo comes from public storage. Helvetica is used (no ₹ needed on the sticker); QR uses error-correction level H with a 4-module quiet zone for outdoor stickers.
- **Society posters point to `/s/<society_id>`**, which lists that society's vendors and opens the app's `s/[id]` route (saves the society for a buyer).

## 2026-11-05 — M9 admin
- **2-step login is enforced in the database**: `is_admin()` / `is_owner()` require an `aal2` session (switch `private.settings.admin_require_mfa`), so a stolen admin password alone cannot read or change anything, whatever the client does.
- **Map pins are coordinates** (with a "Check pin on the map" link) instead of a draggable map widget: no map SDK, API key or tile costs in the pilot. A map picker can be added later.
- **Team invites go through an edge function** (`admin-invite`) because inviting needs the service-role key, which never reaches the browser.
- **Admin data hooks** are a 30-line `useData` helper instead of React Query, to keep the admin bundle small; pages are client components using the signed-in admin's JWT and RLS.

## 2026-11-05 — M8 offline
- **Own small queue instead of TanStack paused mutations**: vendor actions need visible per-item status (X-04), stale-arrival confirmation and supersede rules, which are clearer in a 150-line tested class persisted to AsyncStorage.
- **Online first, queue on network failure**: an action is tried at once when online; only a network error (not a server "no") puts it in the queue. Server refusals such as `arrival_cooldown` are permanent and shown, never retried.
- **Buyer writes are not queued** (TECH_SPEC §8); they show an error with retry.
- **Weak network = 2G/3G** from NetInfo; there is no reliable bandwidth probe on Android without extra traffic.

## 2026-11-05 — M7 engagement
- **Vendor requests tab shows requests before 4 PM** with the "Requests so far" note (the design file shows this state); the push digest goes out at 4 PM. Answering is allowed any time.
- **Quantities are free text** ("500 g", "1 kg", "2 pieces"); the vendor tab parses and sums grams/kg, pieces and bunches separately and lists anything it can't parse.
- **Deal default is −20 %** when an item is picked, rounded down to a whole rupee, never below ₹1.

## 2026-11-05 — M6 notifications
- **One `notify` edge function for every kind**, called by Postgres triggers through `pg_net` with `{kind, ref}`. Triggers read the function URL and a shared secret from `private.settings` (no grants to app roles); when not configured (local dev) nothing is queued and the vendor's tap never fails.
- **SQL gathers context, TypeScript decides**: `notify_context` returns followers with all flags; recipient rules, quiet hours and copy live in tested TS shared with the app.
- **Quiet hours keep the in-app row** (NOT-4 list) but skip the push for deals, request replies and vendor digests. Arrival, leaving-soon and not-coming are always pushed.
- **Leaving soon goes to all arrival-alert followers at that society** (VEN-7's "opened or not yet seen" covers everyone in practice).
- **Vendor "new requests" is one digest at 16:00 IST** (pg_cron) instead of one push per request, matching V-13 opening at 4 PM.
- **Foreground alerts** use our own banner (§9.2), not the system heads-up.

## 2026-11-05 — M5 buyer flows
- **One RPC per buyer screen** (`buyer_home`, `vendor_page`, `my_following`) returning JSON, so a screen loads in one round trip on 3G and caches as one query.
- **Realtime invalidates, does not patch**: any `stop_events` change refetches buyer queries. Simple and correct; the payload is small.
- **Distance to societies is computed on the phone** from the (small) society list, so B-01 works with location off and needs no PostGIS.
- **The B-03 coach mark is shown on the vendor page next to Follow** (first visit only, stored on the device), because Follow lives there, not on home cards.
- **Pinch zoom in B-06** uses ScrollView zoom (iOS) — Android shows the full photo; a gesture library can be added later if pilots ask.

## 2026-11-05 — M4 vendor flows
- **Stock photo uses the system camera** (`expo-image-picker` `launchCameraAsync`, gallery not offered) instead of a custom `expo-camera` viewfinder; the "Fit your tempo in the frame" guide is shown before opening the camera. Saves a native module and works on low-end phones. Compression steps down size/quality until the JPEG is under 300 KB.
- **Undo for arrival is server-side**: the RPC writes the event at once; `undo_stop_event` deletes it within 10 s; the push sender (M6) waits for the 5 s undo window and skips deleted events. The app never delays the RPC, so a killed app cannot lose an arrival.
- **Menu publish has no undo** (only a "Live for N followers" snackbar); re-publishing replaces the menu, which covers mistakes. "Not going today" has a 5 s undo (unskip).
- **"Mark today as done"** (V-10, all sold out) skips the remaining upcoming stops, which tells those followers the vendor is not coming.
- **Vendor routing**: `(vendor)` layout redirects to V-01 when no vendor row exists, to V-03 once for the verified celebration, and shows X-15 when suspended.

## 2026-11-05 — M3 mobile shell
- **No UI kit and no reanimated**: components use React Native primitives and the built-in `Animated` API (pulse, shimmer); bottom sheets use `Modal`. Fewer native modules for a 2 GB RAM phone and the 30 MB APK target.
- **Icons: lucide-react-native** (TECH_SPEC) instead of Phosphor used in the design file; same outline style, 24 dp, 1.75 stroke. Jest maps lucide to its CJS build.
- **QR codes** are always black on white (`qrColors` token) so every scanner reads them in dark mode.
- **Global notification toggles** (S-13) live in `profiles.notify_prefs`; per-vendor toggles stay on `follows`. The push sender must respect both (M6).
- **Vendor photo on S-07** is collected on V-01 (business details) instead, so S-07 is name only.

## 2026-11-05 — M2 auth
- **Wrong-OTP counting lives in an edge function** (`otp-verify`). Supabase Auth has no hook for failed verifications, so the app verifies through `otp-verify`, which checks/records failures in `otp_attempts` (SQL functions, service role only) and returns the session. The send-SMS hook also refuses blocked numbers, so a blocked number cannot get new codes.
- **Local SMS hook is a Postgres function** (`hook_send_sms`); production points the Auth "Send SMS" HTTP hook at the `send-sms-hook` edge function (MSG91 flow API with a DLT template). Without `MSG91_AUTH_KEY`/`MSG91_TEMPLATE_ID` the function logs a stub line and returns success.
- **Account deletion** scrubs the profile, frees the phone and email in `auth.users`, bans the auth user, removes follows/societies/notifications, cancels open requests and suspends a vendor; reviews stay and show "Former user".
- **Auth screens (S-01…S-16) are built in M3** with the component library; M2 ships the data layer they call.
- **Integration tests** live in `packages/integration` (`pnpm --filter @sabzi/integration test:integration`) and need the local stack, so they run in CI's database job, not in `pnpm verify`.

## 2026-11-05 — M1 database design
- **Buyer-safe read models are owner-rights views** (`v_vendor_public`, `v_review_public`, `v_vendor_requests`) and `security definer` functions (`v_vendor_today`, `vendor_public_stops`, `my_follower_counts`). Base `reviews` and `requests` rows (which carry `buyer_id`) are readable only by their author and admins, so vendors see a buyer's first name and society and nothing else.
- **Column-level grants** stop users changing protected columns (`profiles.role`, `vendors.status`, `vendors.code`…); a trigger also blocks role changes once set (only an owner admin may change one).
- **Extra tables** beyond TECH_SPEC §4.2: `deals` (one row per vendor per IST day enforces the 1-deal limit), `action_log` (idempotency results for queued RPCs), `vendor_page_views` (VEN-11 profile views). `vendors.verified_seen_at` supports the one-time "verified" celebration.
- **`stop_events.created_at` defaults to `clock_timestamp()`** so events written in one transaction still order correctly.
- **Undo**: `undo_stop_event` deletes an arrival up to 10 s after it was written; the push sender waits for the 5 s undo window (M6).
- **RPC errors** are raised with a machine code as the message (`arrival_cooldown`, `deal_limit`, `rating_too_soon`…) and details (like the unlock time) in `detail`; the app maps codes to copy.
- **Test OTP phones** `+91 99999 000xx` with code `123456` for seeded users (config.toml, local only).

## 2026-11-05 — M0 tooling choices
- **One working branch per session.** The cloud session can only push to its assigned branch (`claude/adoring-johnson-tu32pu`), so each milestone is built on that branch, opened as its own PR to `main`, squash-merged, and then `main` is merged back into the branch before the next milestone. Milestone names (`m0-foundation`, …) are used in PR titles instead of branch names.
- **pnpm `node-linker=hoisted`** (`.npmrc`). React Native/Metro and Expo autolinking are most reliable with a flat `node_modules` in a monorepo.
- **TypeScript 6.0** (what Expo SDK 58 templates pin) everywhere; **ESLint 9** because `eslint-plugin-react` (used by `eslint-config-expo` and `eslint-config-next`) does not yet run on ESLint 10.
- **Expo SDK 58**, routes in `apps/mobile/app/` as TECH_SPEC §3 says (expo-router supports `app/` and `src/app/`).
- **Shared package imports use explicit `.ts` extensions** (`allowImportingTsExtensions`) so the same files run unchanged in Deno edge functions, Metro, Next.js and Vitest.
- **Tailwind v4 with a JS config** (`@config`) so the admin maps tokens from `packages/shared` instead of repeating hex values in CSS.
- **Design tokens follow the design system file** where it differs from the brief: `text-muted` #616B63 and `warning` #8A5A12 (adjusted by the designer for AA contrast), plus the full dark palette from the file.
- **Local Supabase in cloud sessions** pulls images from Docker Hub (`SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io`) because the ECR CDN is not reachable from the session network. CI uses the default registry.

## 2026-11-05 — Expo (React Native) instead of Flutter
The PRD left Flutter or React Native open. Chose Expo + TypeScript so app, admin, shared types and edge functions share one language, so the app can be built and tested on Node in cloud sessions without an Android SDK, and because it matches the owner's web skills.

## 2026-11-05 — Supabase as the backend
Postgres with Row Level Security, built-in phone and email OTP, storage and edge functions cover v1 without a custom server.

## 2026-11-05 — Expo Push Service for notifications
Simpler than calling FCM directly; uses FCM underneath on Android.

## 2026-11-05 — Product decisions carried from planning
- One app, two roles; phone OTP mandatory, email optional
- English only in v1; ratings public from day one
- Reservations ("keep it aside") moved to v2; vendor demand sheet in v1 uses only buyer requests
- Pilot areas: Karve Nagar and Sus–Pashan
- No payments, no WhatsApp, no AI features in v1

- **2026-11-09 — Admin: no Tailwind sizing classes named after spacing tokens.** Our spacing tokens (xs, sm, md, …, screen) are mapped into Tailwind's `spacing`, which in v4 also drives `max-w-*`/`min-h-*`, so `max-w-sm` became 12px and squashed the login card on Vercel. Use `max-w-[24rem]`, `max-w-[28rem]`, `min-h-dvh`; `apps/admin/test/tailwind-collisions.test.ts` enforces it.

- **2026-11-09 — Mobile: EAS Update (`expo-updates`) is on.** `eas.json` already gave the preview and production profiles their own channels and `runtimeVersion` was `appVersion`, but `expo-updates` was missing, so `eas build` stopped. Added it with `updates.url` in `app.json`, so JavaScript-only fixes during the pilot can go out with `eas update --channel preview|production` without a new APK. Builds of one app `version` share a runtime; bump `version` for any native change.

## 2026-11-11 — Pheri v4 redesign (owner request)

- **Look:** v4 tokens replace v1: forest `#0F3D2A` primary and header bands, cream `#F6F5EF` ground, mid green `#178046` as accent (links, live dots, "I've arrived"), Newsreader (headings, prices) + Figtree (body) from `@expo-google-fonts`. Token keys kept and extended (`accent`, `forest`, `mint`, `cream`, `sage`, `plum`, `blush`, `star`), so screens moved without rewiring. All text/background pairs still pass WCAG AA (contrast test extended).
- **Icons:** kept Lucide (mobile and admin) instead of adding Phosphor, which the design files use; every Phosphor icon in the frames has a close Lucide match.
- **Images:** the image pack is resized by `scripts/process-design-images.mjs` (≈1.2 MB in the app as WebP, ≈3.4 MB on the website). Produce pictures are matched to items by name (`packages/shared/src/produce.ts`); items without a picture keep the initial-letter tile. The source pack (`design-import/`) is git-ignored.
- **Website:** added to `apps/admin` (owner's choice) at `/`, `/for-societies`, `/for-vendors`, `/contact`. `/societies` and `/vendors` were already admin pages, hence the `for-` paths. `/` no longer redirects to the dashboard; the team signs in at `/login` (linked in the footer).
- **Contact form:** v1 has no server inbox for website messages, so "Send message" opens the visitor's email app with the message filled in, and the page shows email and WhatsApp links. A stored inbox needs a table and an admin page — later.
- **Following tab:** the design shows swipe to unfollow; we use press-and-hold (and a screen-reader action) with a confirm dialog, which needs no gesture library.
- **Vendor bell (V-04):** v1 has no vendor notification list, so the bell opens Requests.
- **"Not in spec – for review" frames** (lock-screen notifications, QR sticker/poster restyle, "Tell us your vendor's name" form): not built, per owner; listed in QUESTIONS.

- **2026-11-15 — UX owner decisions approved.** The owner agreed with every proposal in UX audit §6, replacing the safe defaults: no Home society dropdown (caption, tappable only with 2+ societies; UX-01), no stats strip on vendor Today (UX-30), compact rating summary with the star bars moved to B-09 (UX-13), 4 buyer tabs for the pilot (UX-25), the "I've arrived" FAB hidden until today's menu is live (UX-31), and light top bars on Following and Stops (UX-22). These differ from DESIGN_BRIEF B-03, B-05, V-04 and the v4 frames; the brief itself is unchanged.

- **2026-11-21 — All pushes are priority messages (owner).** Every push is sent at FCM high priority (normal ones were held by Android Doze when the app was closed). The Android "updates" channel (DEFAULT importance) is replaced by a HIGH-importance "alerts" channel, since Android cannot raise an existing channel's importance. Request-flow messages (reply to buyer, new requests to vendor) are transactional and no longer held back by the 21:00–06:00 quiet hours; that rule (NOT-3) still applies to evening deals and rating alerts. This fixes buyers not hearing a vendor's reply sent late in the evening.

- **2026-11-21 — Request flow v2 (owner).** Requests are for one of the vendor's next visits to the buyer's society (up to 3 in the next 2 days), not only "tomorrow". Cutoff: 5 hours before the visit; for a morning visit (before 12:00 IST) 10:30 PM the night before. The vendor answers per item per visit with **Accept request** (an approximate price, pre-filled from his last menu price) or **Deny request**; the buyer then taps **Confirm order** or **Not now**. The vendor's quote is his commitment, so there is no second vendor confirmation (owner agreed). Vendor replies and buyer confirmations are allowed until the visit starts; after that unanswered rows read as expired. Denying after buyers confirmed asks first and marks their orders `vendor_cancelled`. This extends PRD VEN-10 / BUY-7 ("for tomorrow", Will bring / Can't bring); it is not a reservation: no payment, no stock held, price is approximate. The 4 PM-only vendor view and the "Requests visible from 4 PM" banner are gone; vendors are pushed on new requests at most once per 30 minutes.

- **2026-11-22 — Request delivery step (owner).** The vendor records the outcome of every confirmed order: **Delivered** or **Not delivered**, both as buttons, per buyer per visit (all that buyer's items at once), or **Mark all delivered** for a visit. Not delivered needs a reason in one tap (buyer wasn't there / I couldn't get it / other). Marks are allowed from 1 hour before the visit until the end of the next day (IST), can be undone for 5 s and changed in that window; afterwards an unmarked order reads "Delivery not recorded" (never assumed). Marking works from the Confirmed list tab any time (filter by visit), from the "Hand over these orders?" sheet after Leaving soon / I've left, and from a Today reminder. The buyer is pushed only for Not delivered. The buyer can tap "I didn't get it" once, within 24 h of a Delivered mark; it files a report in the existing admin queue.

- **2026-11-21 — Owner review fixes (A–D).** Launch screen: minimum 2 s from app start. Buyer home: a "Coming tomorrow" section lists vendors whose stop runs tomorrow; a vendor who has not arrived 1 h after his window end (`LIMITS.expectedGraceMin`) leaves "Coming today" (to Coming tomorrow if he comes tomorrow, else Not coming today). Bottom safe-area inset is applied by `Screen` (footer, scroll end), sheets and the FAB; tab layouts set `BottomInsetContext` to false because their tab bar already pads it.
- **2026-11-21 — Vendor prices, Last menu, names and notes (owner).** Every vendor price input is one price wheel (₹0–₹999, snaps to whole rupees, tap the price for the keypad); request answers open it in a sheet. "Last menu" copies the latest published menu before today and never publishes. Vendors see the buyer's **full name** on requests and orders (names only, phone numbers stay private). The vendor may add one optional note (≤ 140 chars) per item per visit when he accepts or denies; each answer replaces it; the buyer sees it. The reply push is unchanged.
- **2026-11-21 — Society requests (owner).** Buyers request a society with name + address through `request_society` (no direct table insert; at most 5 open per buyer; asking again updates the same request). A listed society with no vendors is never saved to the buyer's account; tapping it files a request instead. Admins mark requests as added (linked to the society they created) or dismiss them; "added" notifies every buyer in that batch with a `society_added` push (held during 21:00–06:00 like deals; the in-app row is always written). Tapping it opens the society picker.
- **2026-12-05 — Security hardening (owner).** Fixes from `docs/audit/SECURITY_FIX_LIST.md`. Phone items (AUTH-01 CAPTCHA/OTP lockout, AUTH-05 phone verification) are skipped by the owner until an SMS provider exists. QR scans count once per IP + vendor + source per 30 min (max 5000/vendor/day). Reports: 3 open per reporter per vendor, 10 per day, only through RPCs. Uploads: 30 new files per user per bucket per 24 h, 1000 total (admins exempt). Edge-function CORS comes from `ALLOWED_ORIGINS` (localhost only when unset). `storage-sweep` (every 10 min, notify secret) deletes uploads whose bytes aren't JPEG/PNG/WebP (PDF in `pmc-docs`). Admin web: CSP + security headers, PKCE. Dependency overrides for same-major patches; the remaining moderate `glob@10`/`minimatch@9-10` advisories come from Jest and need a major bump, left as is. Standing gate: `docs/SECURITY_CHECKLIST.md` + `security-check` skill, run before every merge.
- **2026-12-06 — Owner bug list (owner).** Delivery marking window: from 30 min before the visit to the end of the next day (IST). A delivered / not-delivered mark can be undone for 24 h; the order goes back to Confirmed and can be marked again until 24 h after the undo (or the normal deadline, if later). Confirmed lists only orders still to hand over; Past lists closed orders at once. Buyers see daily items only from today's published menu (no fallback); own products show regardless. Any buyer note makes the vendor's note required for accept, change price and reject; bulk accept on the web portal skips such orders. Terms acceptance is remembered per device and terms version (not cleared on log out) and stored on the profile. Own-product photos may come from the gallery (system picker, no storage permission); today's stock photo stays camera-only (VEN-4). Email login has separate Sign in / Create account paths; `email_account_exists` (anon) tells them apart — same exposure as Supabase's own OTP sign-in.
- **2026-12-05 — Membership and Razorpay payments (owner).** Spec `docs/superpowers/specs/2026-12-05-membership-payments-design.md`. One plan per role (buyer: needed to place orders; vendor: needed to publish a menu; editing today's already published menu stays allowed). Everything is admin-configurable and **off by default** (`payments_enabled`, `membership_required`, grace, trial, `free_until`, plan price/length/perks). **Pass first, autopay later:** a one-time payment buys N days (Razorpay Orders API); the data model reserves `source 'autopay'` and `razorpay_plan_id` so Razorpay Subscriptions can be added without a migration of existing rows. **Payment is confirmed only on the server:** the app's success callback is checked by `payments-confirm` (HMAC signature + fetching the payment from Razorpay + amount check in SQL), and the signed webhook (`razorpay-webhook`, deduped on the event id) is the reliable path; activation is idempotent per order. **Hosted `/pay` page** with Checkout.js instead of the native Razorpay SDK (no new native dependency, works in Expo, same page for the vendor web portal); it returns to the app only through `pheri://membership/return`. **Gates are database triggers** on `orders` and `daily_menus` (`membership_required`), so no client can skip them; the app's sheet is a convenience. Prices are placeholders (₹99 / 30 days, incl. GST) until the owner sets them. Stacking capped at 3 periods ahead; 5 checkouts per hour per user. No refunds in the app (Razorpay dashboard; a full refund cancels the membership). Admin grants and cancels are logged in `admin_actions`.
- **2026-12-05 — Analytics with the PostHog SDKs, errors with Sentry (owner).** The app uses `posthog-react-native` (disk-backed queue, retries, sessions, app lifecycle events) instead of the hand-rolled HTTP sink; the website and vendor portal use `posthog-js`. EU cloud host by default. People are identified only by their random account id (the same on app and portal), person profiles only for signed-in users, and anonymous pre-sign-in events merge on sign-in; analytics is reset only on sign-out. No autocapture, session replay, heatmaps or surveys; every property goes through the shared `sanitizeEventProps` (no names, phones, emails, addresses, notes, locations; the search query is the only typed text, lower-cased and cut to 40 characters). The admin panel sends nothing. The catalogue grew from 16 to 108 events (`packages/shared/src/analytics.ts`, `docs/ANALYTICS.md`); the 16 originals stay the core pilot events. Offline vendor actions fire at tap time with `queued` and the queue reports sync/failure, so nothing is counted twice. Sentry: `@sentry/react-native` (off in dev and without a DSN; no default PII, screenshots or view hierarchy; scrubbing of phones/emails/tokens; 20% traces), `@sentry/nextjs` (10% traces, global-error page, server `onRequestError`) and a dependency-free envelope reporter in edge functions (`_shared/monitor.ts`, `SENTRY_DSN` secret). Caught errors are reported only when unexpected (code `unknown` and not a network error). Source maps upload only when `SENTRY_AUTH_TOKEN` is in the build environment.
- **2026-12-06 — Sentry DSNs in code (owner set up Sentry).** Org `sattvam` (EU region): projects `pheri-app`, `pheri-web`, `pheri-functions`. The app and web DSNs, org, project slugs and the EU API host (`https://de.sentry.io/`) are defaults in `SENTRY` (`packages/shared/src/constants.ts`) and the build configs, because DSNs are public and an `eas update` bundles on the owner's machine, where EAS build-profile variables may be missing (an update without the DSN would silently turn Sentry off). Env vars still override them. Only the auth token is secret (EAS secret, Vercel env, local `.env.sentry-build-plugin`). The functions DSN stays a Supabase secret, so local `functions serve` never reports. The website tags Vercel preview deployments as `preview` (`NEXT_PUBLIC_VERCEL_ENV`).
- **2026-12-06 — PostHog key in code (owner set up PostHog).** EU Cloud project, "Discard client IP data" on, only Product Analytics and Web Analytics enabled (no session replay, error tracking, surveys or flags). The public project key and host are defaults in `POSTHOG` (`packages/shared/src/constants.ts`) for the same reason as the Sentry DSNs (OTA updates must carry them). Release builds and production web builds send; development builds and `next dev` send nothing unless `EXPO_PUBLIC_POSTHOG_KEY` / `NEXT_PUBLIC_POSTHOG_KEY` is set, so local testing doesn't use the free quota. The website CSP always allows the EU PostHog hosts.
- **2026-12-06 — Fingerprint ignores Sentry `disableAutoUpload`.** The runtime version is a fingerprint of the app config, computed on the PC running `eas build` and again on the builder; they must match. `disableAutoUpload` depends on `SENTRY_AUTH_TOKEN` (EAS secret, not on the PC), so `apps/mobile/fingerprint.config.js` drops it from the hash. It only decides whether source maps are uploaded, never what the app runs, so OTA compatibility is unaffected. Any new config value that depends on a builder-only env var needs the same treatment.
- **2026-12-06 — Vendor app revamp (owner approved spec `docs/superpowers/specs/2026-12-06-vendor-app-revamp-design.md`, approach B).** Tabs are **Home · Orders · Menu · Account**; Stops leaves the tab bar (today's route is on Home, the week under Account → My stops & timings), and the floating "I've arrived" button goes: Home offers it from 30 min before a stop until its window ends, and a forest live bar sits above the tabs while at a gate. Owner answers to the open questions: the morning menu keeps the picture tiles and becomes a list after publishing; **today's takings show on Home with a hide eye** (kept on the phone only, Pheri never holds the money); **pause new orders is "for today" only**; the new-order ringtone is a **short custom Pheri chime**; **every new order sends its own push**, replacing the 30-minute throttle. Prep time, busy mode and ads are out. The optional stock photo is now the **fresh photo** (fresh stock, or the vendor packing orders). Money totals on Home and Insights use Indian grouping (`formatRupees`).
- **2026-12-06 — Vendor Orders segments (revamp 2/4).** New · Pack · Hand over · Past. A confirmed order is in Pack until hand over opens (30 min before the visit), then in Hand over until the marking window closes. The New segment shows all visits by default so no new order waits unseen behind a chip; Pack and Hand over default to the next visit. Accept all skips orders whose buyer left a note (a reply is required) and orders waiting on a new price; it calls `answer_order` once per order (no new bulk RPC), so the server rules and rate limits stay the same. Pack ticks stay on the phone only (AsyncStorage), not in the database. The in-app new-order banner polls the order list every 60 s while the vendor tabs are open.
