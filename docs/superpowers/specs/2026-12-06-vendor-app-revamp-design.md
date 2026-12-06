# Vendor app revamp: Home, Orders, Menu, Account

Date: 2026-12-06 · Owner: Durgesh · Status: **approved by the owner 2026-12-06 and built** (PRs #48–#52; prep time, busy mode and ads skipped by the owner). Mockups: https://claude.ai/artifact/54meE5ra8VaSNxTKhREZ2Y (source `docs/design/vendor-revamp/mockups.html`).

This spec follows the same process as the buyer shop revamp (`2026-11-29-buyer-shop-revamp-design.md`): research what similar platforms do, keep the layout and flow ideas, and never copy their brand, art or copy. Pheri tokens, fonts, components and illustrations stay. It does not change `docs/PRD.md` or `docs/DESIGN_BRIEF.md`; where it differs from them, this spec wins once approved.

---

## 1. Why

The buyer app now looks and works like Blinkit / Swiggy / Toing. The vendor app still has the shape it had before carts and orders existed: it was built around "publish menu → tell followers I've arrived". Since the shop revamp the vendor's real day is different:

1. **Morning:** set today's prices (60 seconds, at the mandi).
2. **All day:** answer orders before each visit's cutoff, 30–40 on a busy day.
3. **Before each visit:** load the tempo with what's been ordered.
4. **At the gate:** "I've arrived", hand over orders flat by flat, mark sold out.
5. **Evening:** clear leftovers with a deal; check the day's takings.

The current screens make the vendor hunt for steps 2–5. Orders, the menu, sold out, the evening deal and his item list live in five places, and the screen he opens first spends its space on a greeting and a checklist.

**Success:** a vendor (one hand, outdoors, in sunlight, often low digital literacy) can do any daily job in **two taps or fewer from opening the app**, and can answer a visit's 10 new orders in under a minute.

---

## 2. What the research says

Sources are partner/merchant apps whose users have the same job: answer orders fast, keep stock right, see the day's money. Only *patterns* are taken.

| Platform | Pattern seen | What Pheri takes |
|---|---|---|
| **Swiggy Partner / Swiggy Owner** | New order **rings** with its own ringtone; read the customer's note before confirming; an "Accepting orders" on/off switch that reopens by itself next slot | A loud, separate **New orders** notification channel; buyer note shown before Accept; the **Taking orders** switch moves to the top of Home and Orders |
| **Zomato Restaurant Partner** | **One-tap in-stock / out-of-stock** per item in the menu list; menu, categories and item edits in one Menu area; live orders as the main tab | Sold out becomes a **toggle on each menu row** (no separate Sold-out screen); one **Menu** tab for today's menu, own products and the deal |
| **Uber Eats Orders** | Screen flashes and a sound plays on a new order; **pause new orders** for a set time; order detail one tap away | New-order banner inside the app; Taking-orders switch; tappable order card → **Order detail** |
| **Uber Driver** | **Earnings pill** at the top of home that the driver can hide; big "Go" button; home tells you if now is a good time | **Today's takings card** on Home with an **eye icon to hide amounts** (the helper often holds the phone); one big primary action |
| **Rapido Captain** | Rebuilt the earnings screen because daily payments weren't clear and needed too many taps: support calls about earnings fell 52% | Daily and monthly numbers in plain words, one tap from Home (**Insights**) — reusing `vendor_month_report` |
| **Blinkit / Zepto seller hubs** | Stock status per item (in stock / out of stock / unknown), store-wise demand | Stock status chip on each menu row; per-society sales in Insights |
| **Amazon Seller app** | Sellers complained when the home page buried *today's sales and items sold* under actions | Keep **today's numbers at the top**; actions below them, not instead of them |
| **PhonePe / Paytm for Business** | Built for small shopkeepers of all literacy levels: simple screens, familiar words, the QR front and centre, voice alerts | Big type, icons with words (never icons alone), **My QR** as a top tile in Account; voice alerts parked for the Marathi/Hindi phase |

Sources: [Swiggy partner FAQ](https://partner.swiggy.com/PartnerFAQ) · [Swiggy Owner (App Store)](https://apps.apple.com/in/app/swiggy-owner/id1209732136) · [Zomato Restaurant Partner (App Store)](https://apps.apple.com/in/app/id1515073489) · [Zomato partner release notes](https://www.apkmirror.com/apk/zomato/zomato-restaurant-partner/zomato-restaurant-partner-3-98-0-release/) · [G2 reviews](https://www.g2.com/products/zomato-for-business/reviews) · [Uber Eats Orders help](https://help.uber.com/cs/h/e8c42cb6-37e4-4617-925f-e3ed015abbf7) · [Uber Eats Orders guide](https://merchants.ubereats.com/gb/en/resources/learning-center/uber-eats-orders-app/) · [Uber driver app 2018 (Axios)](https://www.axios.com/2018/04/10/uber-overhauls-its-1523354239) · [Uber new driver app](https://www.uber.com/newsroom/new-driver-app) · [Uber 2024 homescreen](https://www.uber.com/us/en/newsroom/onlyonuber24/) · [Rapido earnings screen rebuild](https://medium.com/rapidobike/rebuilding-rapido-captains-earnings-screen-3461a8152c18) · [Blinkit seller guide (Unicommerce)](https://unicommerce.com/blog/how-to-sell-on-blinkit-seller-onboarding-guide-2026/) · [Amazon Seller forum on home changes](https://sellercentral-europe.amazon.com/seller-forums/discussions/t/2c622c65-7848-4769-a41d-ca2ecea16c5c) · [PhonePe rural UX (Lokmat)](https://www.lokmattimes.com/business/phonepes-bharat-bet-from-metros-to-beyond-a475) · [PhonePe voice notifications (YourStory)](https://yourstory.com/2020/12/fintech-startup-phonepe-launches-vernacular-voice-notifications-business-app/amp).

Caveat: most partner-app details come from store listings, help pages and third-party guides, not from using the apps. Before building, the owner should spend 10 minutes in a Swiggy/Zomato partner demo or ask a restaurant owner to show their phone; screenshots can go in `docs/design/references/partner/` like the Toing ones.

**What we deliberately don't take:** prep times / busy mode (no kitchen), payouts and settlements (Pheri never holds the vegetable money), ads and promotion dashboards, swipe-to-accept (hidden gesture, easy to trigger by mistake in a pocket), tablet-style Kanban columns, chat, streaks/gamification.

---

## 3. Critical audit of today's vendor app

What works and **must survive the revamp**: the 60-second menu (copy last menu, picture tiles, price wheel), the "one next action" logic (`nextAction()` in `TodayView.tsx`), the arrive sheet (GPS suggestion, 2-hour lock, undo, offline queue), 56 dp vendor buttons, the forest live mode, the delivery list with undo, the What-to-carry sum. These came out of the 15 Nov UX audit and are good.

What doesn't work:

| # | Problem | Where | Why it matters |
|---|---|---|---|
| A1 | **"What I sell" is scattered over five screens**: Set menu (`/vendor/menu`), My items (`/vendor/items`), Sold out (`/vendor/soldout`), Evening deal (`/vendor/deal`), Stock photo (`/vendor/photo`). Reached from a checklist row, a quick tile, a Me link and a live-mode list. | Today, Me, Live | The vendor must remember which door leads where. Zomato/Swiggy have one Menu area. |
| A2 | **Stops is a whole tab for a weekly job.** Stops are set by the admin; the vendor only reads them or skips one. | Tab bar | A bottom tab is the most valuable space in the app; the daily Menu isn't a tab at all. |
| A3 | **Today repeats itself.** "Set today's menu" appears in the Next card *and* the checklist; Orders appears in the Next card, a quick tile *and* the tab bar; Next stop appears as a card *and* a section. | `TodayView.tsx` | Same action three times = noise; the eye doesn't know where to land. |
| A4 | **Up to seven banners stack above Today** (network, pending actions, notifications blocked, membership, unmarked orders, not verified, orders paused). | `today.tsx` | On a bad day the real content starts below the fold. |
| A5 | **No money anywhere on the phone.** Me shows followers, alert opens, profile views. Order value is known for every order, but the vendor never sees "today ₹4,280". The web portal has monthly reports; the phone has nothing. | Me | Takings are what a vendor cares about most (Uber/Rapido lead with earnings). Vanity numbers don't help him decide anything. |
| A6 | **Orders don't scale.** Each New card has three 56 dp buttons (Accept, Change price, Reject), so 10 orders = ~10 screens of scrolling. No "accept all", no order detail, cards aren't tappable. | `OrderCard.tsx` | A busy visit (the web portal spec says 30–40 orders) is slow and error-prone on the phone. |
| A7 | **"Taking orders" is buried** inside the Orders tab, under the segments. | `PastOrders.tsx` (`TakingOrdersSwitch`) | It's the vendor's "go online" switch: Swiggy/Uber put it at the top. |
| A8 | **New orders are silent-ish**: they use the shared `alerts` channel (default sound) together with deal and reply alerts. | `NotificationsProvider.tsx` | An order missed until after cutoff expires and the buyer is let down. |
| A9 | **The "I've arrived" FAB floats over every tab** and covers list content (every screen adds a spacer for it). | `_layout.tsx` (`ArriveLayer`) | It's the most important gate action, but a floating button that's always there is also always in the way; it says nothing about *which* stop. |
| A10 | **Me is a mixed drawer**: stats, QR, reviews, business details, items, membership, profile, settings, all at the same weight. Delivery and calls toggles are hidden inside Business details (the onboarding form). | `me.tsx` | Compare the buyer Profile after the revamp: header, tiles, grouped sections. |
| A11 | **The forest hero on Today** spends ~20% of the first screen on "Good morning, Ramesh" and the date. | `TodayView.tsx` | The 15 Nov audit already decided forest is for *live moments*; Today still uses it. |

---

## 4. Approaches

| | How | Trade-off | Verdict |
|---|---|---|---|
| A | **Restyle only**: same tabs and screens, new cards, colours and spacing | Cheapest (~1 lane); fixes A3, A11 only. A1, A2, A5–A7 remain | Not worth doing alone: looks newer, works the same |
| **B — recommended** | **New structure on the same backend**: 4 tabs **Home · Orders · Menu · Account**, merge the five "what I sell" screens into Menu, rebuild Home and Orders, Insights from `vendor_month_report`. Reuse every RPC, hook and pure logic file | Mostly mobile JS (ships by OTA), 3–4 lanes. One native change (order ringtone) needs an EAS build | Fixes A1–A11. Same tab count and patterns as the buyer app, so the code and the team's mental model stay consistent |
| C | B **plus** new backend features: server bulk-answer RPC, per-order packing state synced to the web portal, voice alerts, scheduled "pause until" | Biggest; touches DB, RLS, pgTAP, web portal | Do the pieces later if B shows the need. Nothing in B blocks them |

**Recommendation: B, in four phases (§9).** It's worth it now because the pilot has few vendors: retraining 3–5 vendors costs a phone call each; retraining 50 later costs a field team. Each phase ships on its own and is reversible.

---

## 5. Goals, non-goals, anti-goals

**Goals**
- Every daily job ≤ 2 taps from opening the app (table in §6.1).
- Answer a visit's 10 new orders in under a minute (Accept all).
- Today's takings visible on Home, hideable.
- One Menu tab for today's prices, stock, own products, photo and the evening deal.
- Same building blocks as the buyer revamp (cards, tiles, grouped settings, bottom sheets).

**Non-goals**
- No change to order rules (`2026-11-29` spec §5), menu rules, arrival rules, membership gates or RLS.
- No online payment for vegetables, payouts, invoices, GST.
- No Marathi/Hindi yet (strings stay in `en.ts`; layouts must leave room for longer words).
- No changes to the vendor web portal in this project (names should match it: Orders, Menu, Reports/Insights).

**Anti-goals (failure even if it works)**
- An **arrival alert sent by mistake** because "I've arrived" moved somewhere easier to hit.
- **Accept all** accepting an order whose buyer note needed a reply, or an order the vendor never saw.
- A vendor who **can't find something he used yesterday** with no hint where it went (we ship a one-time "What's new" sheet).
- Showing any buyer's phone number (privacy rule stands).
- Losing the offline queue for gate actions.

---

## 6. The new vendor app

### 6.1 Navigation

Bottom tabs: **Home · Orders · Menu · Account** (icons + words, 56 dp tall bar). Badges: Orders = new orders to answer; Menu = a dot when today's menu isn't published.

| Daily job | Today | After |
|---|---|---|
| Publish today's menu | Today → Set menu (1 tap) | Menu tab (1) or Home step card (1) |
| Mark an item sold out | Today → Sold out tile → toggle (2) | Menu → row toggle (2), or Live bar → Sold out (2) |
| Answer new orders | Orders tab → New (1–2) | Orders tab (1), Accept all (2) |
| Load the tempo | Orders → Confirmed → scroll (2+) | Orders → **Pack** (2) |
| I've arrived | FAB (1) | Home route card **I've arrived** (1); live bar on every tab |
| Hand over orders | Live → Hand over (2) | Live bar → **Hand over** (2) |
| Evening deal | Today → tile (2) | Home card after 4 PM (1) or Menu → Deal (2) |
| See today's takings | not possible | Home (0) |
| Skip a stop | Stops tab → Not going (2) | Home route → stop ⋮ → Not going today (2) |
| Show my QR | Me → My QR (2) | Account → My QR tile (2) |

`/(vendor)/stops` and `/vendor/soldout` stop being destinations (kept as redirects for old notification links). `/vendor/items` becomes part of Menu.

### 6.2 Home (replaces V-04 Today) — "what do I do now, and how am I doing"

Light background (no forest hero). Top to bottom:

1. **Header row:** shop photo (40 dp), shop name + ✓ Verified, date under it. On the right the **Taking orders** pill: green "Taking orders" / grey "Orders paused". Tap → confirm sheet ("Pause new orders for today? Buyers can't order from you until you turn this back on. Orders you've already accepted stay.") → `set_orders_paused`. It resets the next day as today.
2. **Attention slot (max one banner).** Priority: Not verified → Suspended handled by layout → Offline / queued actions → Unmarked orders from earlier visits → Membership expiring → Notifications blocked. If more than one applies: show the top one plus "+2 more" that opens a sheet listing them. Replaces the 7-banner stack (A4).
3. **Next step card** (keeps `nextAction()` and its tests; same order: live → new orders → set menu → done → next stop). One big card, one 56 dp button. Examples:
   - *Set menu:* illustration, "Set today's prices", "52 followers are waiting", **Set menu** → Menu tab.
   - *New orders:* amber card, "6 new orders for Green Park, 6–8 PM", "Reply by 1:00 PM", **Answer orders** → Orders.
   - *Next stop:* "Next: Green Park, Gate 1 at 6:00 PM · 8 orders to hand over", **I've arrived** appears here when within 30 min of the window (same `ArriveSheet`).
   - *Done:* "Done for today. Clear leftovers?", **Send evening deal**.
4. **Today's takings card:** "Today" · big **₹4,280** · "18 orders · 12 delivered · 6 to hand over". Eye icon hides amounts (remembered on the device; shows ₹ •••). Tap → Insights. Value = sum of `coalesce(final_amount,total)` for today's delivered orders (same rule as `vendor_month_report`); "expected" (confirmed, not yet handed over) shown as a second line.
5. **Today's route** (replaces Stops tab "Today" view and the Next stop section): vertical timeline, one row per stop: time, society · gate, chips "8 orders" and "42 followers", state (Done ✓ / At the gate now / Next / Skipped). Current stop row is highlighted. Row ⋮ → **Not going today** (existing `SkipStopDialog` with the orders warning). "See full week" → My stops (Account).
6. **Menu card:** stock photo thumb (or "Add today's photo" camera tile), "Menu live · 12 items · 2 sold out · updated 6:42 AM", **Edit** → Menu tab. Before publishing this card is hidden (the Next step card already says it).
7. **Evening deal card**, only after 4 PM or when all stops are done, and only if no deal sent today: "Leftover tomatoes? Send a deal to 96 followers at your remaining stops" → deal screen.

States: loading skeleton (header, card, route rows); offline (cached data + attention banner); not verified (attention banner + Next step "Set up your menu" still works); no stops yet (route shows "Our team will add your stops after verification" + Call support); first day / zero orders (takings card reads "No orders yet today. Share your QR so more buyers follow you" + Share QR).

### 6.3 Live bar and live mode (V-08/V-09)

- The floating **I've arrived** FAB goes away (A9). "I've arrived" lives on the Home route card and the Next step card for the stop whose window is open or starts within 30 min. Any other stop can still be chosen inside the arrive sheet (existing manual list).
- **While live at a stop**, a slim **live bar** sits above the tab bar on every tab (like a music mini-player or Swiggy's "order on the way" bar): "● At Green Park, Gate 1 · 18 opened · **Hand over (6)**". Tap the bar → live screen.
- **Live screen** (forest, unchanged behaviour): header "At Green Park, Gate 1 since 6:05 PM", opens count; three big blocks in this order: **Hand over orders (6)** (the delivery list inline, not in a sheet), **Sold out?** (menu rows with whole-row toggles), footer **Leaving in 10 min** (secondary) and **I've left** (primary). After I've left with unmarked orders, the existing "Hand over these orders?" prompt stays.

Safety (anti-goal 1): the arrive button only appears for the stop in its window; the sheet still confirms "Send arrival alert to 42 people" and keeps the 5-second Undo.

### 6.4 Orders tab (V-13) — answer fast, pack right, hand over cleanly

**Header:** "Orders" + the same Taking orders pill as Home.

**Visit picker:** horizontal chips, one per upcoming visit with orders: "Today 6–8 PM · Green Park (8)", "Tomorrow 7–9 AM · Sai Residency (3)", plus **All**. Defaults to the next visit with work.

**Status segments** (4, with counts): **New (6) · Pack (12) · Hand over (8) · Past**.
- **New** = `placed` + `price_changed`.
- **Pack** = `confirmed` for visits that haven't started.
- **Hand over** = `confirmed` for visits that can be marked now (`canMarkOrder`).
- **Past** = existing PastOrders (30 days) with undo.

**New — compact order card:** buyer first name + "Flat B-304 · Door" or "Pickup at Gate 1", item count and total on the right, first 3 lines ("Tomato 1 kg · Onion 2 kg · Coriander 1 bunch +2 more"), a 📝 "Note" chip if the buyer wrote one, "Reply by 1:00 PM". Buttons: **Accept** (primary, 56 dp, ~70% width) and **⋯** (56 dp) → sheet with **Change price** / **Can't take this order** (reject). Tap the card body → **Order detail**. Cards with `price_changed` show "Waiting for Priya to accept the new price" and no Accept.

**Accept all** (sticky footer when the visit has ≥ 2 new orders): "Accept all 6 · ₹1,240". Opens a confirm sheet listing what will happen: "5 orders will be accepted. 1 order has a note that needs your reply — answer it yourself." Notes-needing-reply (`replyRequired`) and `price_changed` orders are **excluded**. Then it calls `answer_order` per order (as the web portal does), shows progress "Accepting 3 of 5…", and reports any that failed with Retry. (Server bulk RPC is approach C, not needed now.)

**Order detail** (new screen, shared by all segments): order number, status chip, buyer first name, hand-over (door + flat / pickup + gate), visit slot, buyer note in a tinted box, lines with qty and price, total, "Pay Ramesh in cash or UPI on delivery" reminder, status timeline (Placed 9:12 AM → Accepted 9:40 AM → …), and the actions for its state (Accept / Change price / Can't take it; Delivered / Not delivered; Undo within the existing window).

**Pack:** top card **What to carry** for the chosen visit (existing `whatToCarry`), now as a **checklist**: each line has a 56 dp tick box ("Tomato · 6 kg · 5 orders ☐"). Ticks are stored on the device per visit (helper loads the tempo, ticks lines). Below: "Packing by order" list, each order with its lines, so the helper can bag per flat; bags are labelled by the order number shown big on each card.

**Hand over:** orders grouped **Pickup at gate** first, then **Door delivery sorted by tower/wing then flat** (B-101, B-304, C-202…) so the helper walks one round. Each row: flat, name, item count, total, **Delivered** (primary) / **Not delivered** (secondary → existing reasons). **Mark all delivered** at the bottom with the existing confirm and undo.

**In-app new order alert:** when a new order arrives while the app is open, a top banner slides in "New order from Priya · ₹240 · Green Park 6 PM — View" and the Orders badge updates (existing 60 s refetch; can move to realtime later).

States: loading skeleton; empty per segment ("No new orders. We'll ring you when one comes in." / "Nothing to pack yet" / "Nothing to hand over right now. Hand-over opens 30 minutes before the visit."); offline (cached + banner, actions queue only where the offline queue already supports them); error with Retry.

### 6.5 Menu tab (V-05, V-06, V-07, V-10, V-11, own products) — everything I sell, one place

**Header:** "Menu" + status chip "Live · 12 items · 6:42 AM" or "Not published today". Segments: **Today's menu · My products**.

**Today's menu (published):**
- Stock photo strip at top: today's photo (Change) or a camera tile "Add today's photo · buyers trust a fresh photo".
- Search box + category chips (from `item_categories`).
- **List rows, not tiles** (A1): 56 dp item picture, name, price "₹40 / kg" (tap → existing price sheet / `PriceStepper`), deal price struck if set, and an **In stock** switch on the right (the whole right third is the hit area; off = Sold out today). This replaces the Sold-out screen.
- Changes to prices or adding/removing items create a draft; a sticky footer appears: **Update menu (3 changes)**. Sold-out switches save immediately (existing `useSoldOut` mutation), as today.
- "Add items to today's menu" row at the bottom → the picker below.
- **Evening deal** card at the top after 4 PM → existing deal composer (`/vendor/deal`, restyled only).

**Today's menu (not published yet):** the existing picture-tile picker stays for the morning — big pictures are fastest for picking, and it's the 60-second flow vendors already know: **Same as last menu** (XL), category-grouped tiles, price sheet, **Publish menu (12 items)**. After publishing, the tab shows the list view above. *(Owner question Q1: tiles vs list for the morning.)*

**My products:** daily items list (add/remove from usual list, default price) and own products (status chips: Waiting for approval / Live / Paused / Not approved + reason), **+ Add my own product** → existing `CustomItemSheet`. This is today's `/vendor/items` content moved here.

States: loading skeleton; no usual items (EmptyState → My products); offline (publish saved, "Will go live when online", existing queue); membership gate on first publish (existing `useMembershipGate`, unchanged).

### 6.6 Account tab (replaces V-14 Me)

Same structure as the buyer Profile after its revamp:

1. **Header card:** shop photo, shop name, ✓ Verified (or status chip), ★ 4.3 (128 ratings), "Tempo · Delivers home", **Edit shop** → business details.
2. **Tiles (3):** **My QR** · **Reviews** (with "2 new" dot) · **Insights**.
3. **Membership card** (only if membership is on; existing `MyMembershipBanner` / status line).
4. **Shop** section: Business details · **Home delivery** switch · **Buyers can call me** switch (moved out of the onboarding form so they're one tap; same `vendors` fields, same re-check rule for name/PMC only) · **My stops & timings** (the Stops week view, read-only, + "Ask team to change stops" call) · Usual items → Menu › My products.
5. **App** section: Notifications · Appearance · Help & support (call / WhatsApp when the number is confirmed).
6. **Account** section: Profile (phone, email) · Sign out · Delete account.

### 6.7 Insights (new screen, from Account and the Home takings card)

Reuses `vendor_month_report(p_month)` (no new SQL).
- Toggle **This month / Last month**.
- Big figure: **₹38,450** sales · "▲ 12% vs November" · 214 orders.
- Day bars (HTML-style bars, one per day; today highlighted).
- **By society** (sales, orders) and **Top items** (qty, sales, change).
- **Followers** block moved from Me: followers by stop (bar list), alert opens today, profile views this week — kept, but below the money.
- States: loading, no orders this month ("Your sales show here once buyers order"), error/offline with cached data.

### 6.8 "What's new" sheet (once)

On first open after the update: 3 short cards — "Your menu now has its own tab", "Answer all orders at once", "Stops are now on Home". Dismiss → never again (stored per device). Addresses anti-goal 3.

---

## 7. Notifications

- New Android channel **`orders`**: "New orders", importance MAX, its own short ring sound (bundled `.wav`), vibration pattern, lock-screen visible. The `notify` edge function sends new-order pushes with `channelId: 'orders'`. Existing throttle (30 min digest) stays; the first order of a visit always rings.
- **This needs a native build** (`eas build`): a custom channel sound is not shipped by `eas update`. Until the build is out, old clients ignore the unknown channel id and Android falls back to the default channel, so it's safe to send it early. *(Check `expo-notifications` behaviour for unknown channel ids in the build lane; if it doesn't fall back, gate the channelId on app version.)*

---

## 8. Data and backend

None required for phases 1–3:
- Takings card: computed on the client from `vendor_orders` (today's delivered/confirmed) — already fetched for the Orders badge.
- Insights: `vendor_month_report` (exists, security definer, vendor-only).
- Taking orders: `set_orders_paused` (exists).
- Accept all: loop over `answer_order` (exists; web portal does the same).
- Delivery/calls switches: existing vendor update path used by Business details; confirm the RPC allows updating only those two fields without triggering re-verification (it should: re-check is for name/PMC only).
- Packing ticks and "hide amounts": device storage (AsyncStorage), not synced.

Phase 4: `notify` edge function sends `channelId: 'orders'` for vendor order pushes; no schema change.

Security checklist still runs per PR (no new tables or RPCs means a short checklist).

---

## 9. Build plan (phases, each its own branch and PR)

| Phase | Scope | Ships by | Size |
|---|---|---|---|
| **1. Shell + Home + Account** | New tab bar (Home · Orders · Menu · Account), Home (§6.2), live bar (§6.3), remove FAB, Account (§6.6), Insights (§6.7), What's new sheet. Menu tab temporarily opens the existing menu/items screens inside it | OTA | Large |
| **2. Orders** | Visit chips, 4 segments, compact cards, ⋯ sheet, Accept all, Order detail, Pack checklist, Hand over sorted by flat, in-app new-order banner | OTA | Large |
| **3. Menu** | Menu tab with list rows + in-stock switches, draft + Update menu, deal card, My products segment; retire `/vendor/soldout` and `/vendor/items` routes (redirects) | OTA | Medium |
| **4. Ring** | `orders` notification channel + sound, `notify` change, release notes | EAS build + function deploy | Small |

Phases 1–3 touch different files after phase 1's shell lands, so 2 and 3 can run in parallel sessions. Every phase: tests per acceptance item, `pnpm verify`, security gate, PROGRESS.md row.

**Reused as-is:** `nextAction`, `ArriveSheet`, `arrival.ts`, `menuLogic.ts`, `MenuEditor` (morning picker), `PriceStepper`, `DeliveryList`, `vendor-orders/logic.ts` (`groupByVisit`, `whatToCarry`, `canMarkOrder`, `replyRequired`…), `SkipStopDialog`, `CustomItemSheet`, `DealComposer`, membership gate, offline queue.

**Acceptance checks (examples, one test or manual check each):**
- Home shows exactly one attention banner and a "+n more" when several apply.
- Takings card sums only delivered orders for today in IST; eye toggle hides every ₹ amount on Home.
- Arrive button shows only for the stop whose window is open or starts within 30 min.
- Live bar visible on all four tabs while live; hidden after I've left.
- Accept all skips notes-needing-reply and price_changed; reports per-order failures.
- Hand over list order: pickup first, then tower/wing, then flat (natural sort).
- In-stock switch on a menu row calls the sold-out mutation and updates the buyer's view.
- Old deep links `/(vendor)/stops`, `/vendor/soldout`, `/vendor/items` land on the new place.
- All vendor touch targets ≥ 56 dp primary / 48 dp other; no hard-coded colours or sizes.

---

## 10. Questions for the owner (decide before phase 1)

1. **Morning menu: tiles or list?** Recommendation: keep picture tiles for the first publish of the day (fast, familiar, picture-first) and use the list after publishing (prices and stock at a glance). Alternative: list everywhere (one pattern, but slower to pick 12 items).
2. **Show money on Home?** Recommendation: yes, with the hide eye. Alternative: only in Insights.
3. **Stops leaves the tab bar** — OK? Recommendation: yes; skipping a stop is rare, and the route on Home covers today.
4. **Order ringtone** — use a custom short "Pheri" ring (needs a sound file; we can make one) or the phone's default notification sound on a high-priority channel?
5. **Pause orders** — just "for today" (current behaviour), or also "for 1 hour"? Recommendation: keep "for today" now; timed pause is approach C.

## 11. Left to the builder

Exact copy (polished Indian English, in `en.ts`), icon choice from lucide, skeleton shapes, animation of the live bar, storage keys, component names and file split, whether the takings figure refetches on focus or on a timer.
