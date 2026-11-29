# Buyer shop revamp: cart, orders, categories, addresses

Date: 2026-11-29 · Owner: Durgesh · Status: approved by owner 2026-11-29 (one address per society; evening deals display-only)

## 1. Why

Pheri's buyer app is built around vendors ("who is coming today"). To see produce you open one vendor's page; to buy you send one-item requests, wait for a price, then confirm. The owner wants Pheri to feel like Blinkit / Swiggy / Toing: open the app, see products, add to cart, place an order. Buyers should not have to learn a new way to shop.

The business stays the same: **vendors own the stock and deliver it themselves** at their scheduled society visit (buyer picks up at the gate, or the vendor or his helper brings it to the flat). Pheri takes no payment; the buyer pays the vendor at handover (cash or UPI).

**Success:** a buyer can go from opening the app to a placed order in under a minute, using only patterns they know from food and grocery apps.

## 2. Goals, non-goals, anti-goals

**Goals**
- Product-first Home with search, category tiles, and one rail per vendor (Toing layout).
- Vendor page as a store: header then a two-column product grid with ADD.
- Item sheet, one-vendor cart, checkout with visit slot and pickup/door choice.
- Orders that the vendor accepts, rejects, or re-prices; an Orders tab with filters.
- Saved addresses (society + tower/wing + flat).
- Item categories and descriptions, managed by admin; vendor custom items carry them too.

**Non-goals (this project)**
- Deal drops (banner → deal page with many products). Leave a Home banner slot only; no deal pages, no admin for deals.
- "Popular" tags or any popularity calculation. **Do not build.**
- Delivery fees, platform fees, online payment, wallets, coupons, refer-and-win, refunds. Both pickup and door delivery are free.
- Ads, subscriptions, Marathi/Hindi.

**Anti-goals (failure even if it works)**
- An order that looks confirmed before the vendor accepted it.
- Showing a buyer's phone number to a vendor or another buyer (privacy rule stands; the vendor sees name, flat and note only).
- Notification spam that makes buyers mute Pheri (arrival alerts must keep working).
- Copying Toing's brand, art or copy. Copy the **layout and flow** only; use Pheri tokens, fonts, components and our own illustrations.

## 3. Reference screens

Screenshots in `docs/design/references/toing/` (layout reference only):

| File | Pheri screen |
|---|---|
| `01-home.jpg` | Home (location header, search, banner, category tiles, a price rail) |
| `02-home-vendor-rails.jpg` | Home lower half: filter chips, one card per vendor with 3 items |
| `03-vendor-page.jpg` | Vendor page: header, search, filter chips, 2-column grid with ADD |
| `04-item-sheet.jpg` | Item sheet: big photo, name, price, ADD, description |
| `05-order-detail.jpg` | Order detail: vendor → address, status line, bill, Reorder |
| `06-deal-page-item-grid.jpg` | Category page and search results grid ("by Vendor", ★, price). Deal pages themselves are out of scope |
| `07-profile-past-orders.jpg` | Profile: header, tiles, recent orders cards |
| `08-settings.jpg` | Settings (grouped sections, toggles, delete account) |
| `09-edit-account.jpg` | Edit account (outlined fields with EDIT) |
| `10-select-location.jpg` | Select your society / saved addresses |

The current design system (`packages/shared/src/tokens.ts`, `apps/mobile/src/ui`) stays the source of colour, type, spacing and radius. Existing rules stay: 48 dp touch targets, every state (loading skeleton, empty, error, offline), strings in `apps/mobile/src/i18n/en.ts`, prices as `₹40 / kg`.

## 4. Buyer experience

### 4.1 Navigation
Bottom tabs: **Home · Categories · Orders · Profile**. The Following tab goes away; the following list moves to Profile. No hamburger menu.

### 4.2 Home (`01`, `02`)
Top to bottom:
1. **Header:** active address (label + society, tower/flat) with ▾ → Select your society (§4.9). Bell → notifications (existing B-15).
2. **Search bar** → Search screen (§4.4).
3. **Live strip**, only when a vendor serving this society is at the gate now: "Ramesh Sabzi is at Gate 1 now · View". Keeps the arrival value of today's Home.
4. **Banner slot**: reserved for future deal drops / ads. In this project show nothing when there is no banner (no placeholder art). Built as a component that takes an optional banner; no admin.
5. **Category tiles** (horizontal): All + each category with its image.
6. **Evening deals rail**, only when some vendor serving this society has an active deal price today: product cards with struck price → deal price, labelled "At the gate this evening", no ADD (§5.7).
7. **Filter chips:** `Home delivery` (vendor delivers to door), `4★ & above`, `Under ₹30` (item price ≤ ₹30 per unit). Chips filter the vendor cards below.
8. **"Vendors for your society"**: one card per verified vendor serving the active society, ordered by next visit. Card: tag line (`Verified` and/or `Delivers home`), name, ★ rating · next visit ("At the gate now" / "Today 6–8 PM" / "Tomorrow 7–9 AM" / "Not coming today"), categories sold; then a horizontal rail of his items (product cards with ⊕); tap header → vendor page.

Pull to refresh. Skeleton while loading. Empty state when no vendor serves the society yet (reuse the existing not-served copy and illustration).

### 4.3 Product card and the ADD control
Used on Home rails, vendor grid, category grid, search.
- Image, name, `by <vendor>` (hidden on the vendor's own page), ★ vendor rating, price `₹40 / kg`. If a deal price is active: struck price + deal price.
- **ADD** button; once added it becomes a stepper `− 500 g +` (or `− 2 +` for count units).
- Badges: `Sold out today` (greyed, see §5.3). No "Popular" badge.

### 4.4 Search and Categories tab (`06`)
- **Search:** text box with recent searches; results are a 2-column product grid across all vendors serving the active society, matching item name or category. Empty result: "No one has <q> near you yet." (copy can be tuned).
- **Categories tab:** grid of category tiles → category page: header, filter chips (as Home), 2-column product grid of that category across vendors.

### 4.5 Vendor page (`03`)
Header photo (stock photo of the day, else vendor photo), name, ★ badge (rating · count), next visit + society, `Verified`, `Delivers home` if on. Row of actions: Follow (existing follow sheet), Call (only if allow_calls, existing `get_vendor_phone`), Share.
Then: search within the vendor's items, category filter chips, **"Today's menu (n)"** 2-column grid with ADD. Below the grid: stops and times, reviews summary (existing B-09 link), Report (existing B-14). Menu "updated at" time stays visible.
Which items show: §5.2.

### 4.6 Item sheet (`04`)
Bottom sheet (or full screen on small phones): large image, name, vendor, ★, price per unit (+ deal), category, description, ADD/stepper. "More from <vendor>" small rail. Close ✕.

### 4.7 Cart
- **One vendor per cart.** Adding an item from another vendor opens a dialog: "Your cart has items from Ramesh Sabzi. Start a new cart with Sunita's Sprouts?" **Keep current cart** / **Start new cart**.
- Floating **cart bar** above the tab bar on Home, Categories, search, vendor page and item sheet when the cart is not empty: "3 items · ₹142 · View cart".
- Cart is stored on the device (persisted), scoped to buyer + active address. Switching to an address the vendor does not serve asks to clear the cart.

### 4.8 Checkout (one screen)
1. Vendor name + items with steppers and line totals; "Add more items" → vendor page.
2. **When:** slot tiles for the vendor's next visits to this society (reuse `request_slots` logic: up to 3 visits, cutoff 10:30 PM the night before a morning visit, else 5 h before). If none: "Ramesh has no visits open for orders right now" and the Place order button is disabled.
3. **How you get it:** `Pick up at <gate name>` (always) and `Deliver to my door` (**only if** `vendors.delivery_available`). Both free; show no fee rows at all.
   - Door delivery needs tower/wing + flat on the active address; if missing, an inline form asks once and saves it to the address.
4. **Note to vendor** (optional, 140 chars): e.g. "Also bring coriander if you have it."
5. **Bill details:** item total, "Delivery: Free", total. Line: "Pay <vendor> in cash or UPI when you get your order." For any kg/g item: "Final amount can change a little with actual weight."
6. **Place order** (56 dp). Result screen: "Order sent to Ramesh. We'll tell you when he accepts." → Orders.

### 4.9 Select your society / addresses (`10`)
Opened from the Home header and Profile → Saved addresses.
- Search societies; `Use my location` (existing GPS suggestion); **+ Add new address**.
- Saved addresses list (max 3, existing limit): label (Home / Parents / Other), society, tower/wing, flat; `Selected` chip; ⋮ menu: Edit, Make default, Remove.
- Add/Edit address: pick society (existing picker) → label, tower/wing, flat number. Society not listed → existing "Request your society" flow.

### 4.10 Orders tab and order detail (`05`, `07`)
- **Filters:** All · Waiting · Confirmed · Delivered · Rejected (Rejected also shows Cancelled and Expired).
- **Order card** (`07` style): vendor image + name + society, status chip, items (`1×  Tomato 1 kg`), visit time, total, actions by state: Waiting → Cancel; Price changed → Review; Delivered → Reorder, Rate (only if the 3-day follow rule allows it; otherwise hidden).
- **Order detail** (`05` style): order number, status line, vendor → address (or gate for pickup), visit slot, status timeline (Placed → Accepted → Delivered, or Rejected/Expired with the vendor's note), vendor note, bill details, buyer note. Footer action: Reorder / Cancel / Accept new price + Cancel / "I didn't get it" (existing 24 h dispute → report).
- Reorder copies items into the cart at current prices (with the replace-cart dialog if needed); items no longer offered are skipped with a toast.

### 4.11 Profile, settings, account (`07`, `08`, `09`)
- **Profile:** header block (name, masked phone), tiles: Saved addresses · Following · Notifications; "Recent orders" (last 2 cards + See all → Orders tab); rows: Settings, Help, Sign out.
- **Settings:** grouped sections like `08`: Notifications (existing global prefs), Appearance (theme), Account deletion. Existing screens restyled, no new behaviour.
- **Edit account:** outlined fields with EDIT for name, email, phone (existing screens S-10…S-12 behaviour).

## 5. Rules

### 5.1 Order lifecycle
| Status | Meaning | Next |
|---|---|---|
| `placed` | Waiting for vendor | vendor accepts → `confirmed`; rejects → `rejected`; raises a price → `price_changed`; buyer cancels → `cancelled`; no answer by slot start → `expired` |
| `price_changed` | Vendor raised one or more line prices | buyer accepts → `confirmed`; buyer cancels → `cancelled`; no answer by slot start → `expired` |
| `confirmed` | Vendor will bring it | vendor marks `delivered` or `not_delivered` (+ reason); buyer may cancel until the cutoff |
| `delivered`, `not_delivered`, `rejected`, `cancelled`, `expired` | Final | — |

- The order is **never** shown as confirmed until the vendor accepts.
- Vendor answers: **Accept** (optional note), **Reject** (note required, quick chips like "Not coming that day"), **Change price**. Price lowering confirms straight away; any price **rise** moves the order to `price_changed`.
- The vendor cannot remove single items. If he cannot bring one item he accepts with a note or rejects with a note.
- Prices are copied into the order at placement (from §5.2), so later menu changes never change a placed order.
- Limits: a buyer can have at most 5 open (`placed` / `price_changed` / `confirmed`, slot not past) orders; max 30 lines per order; quantities within the unit's sensible range (validated by Zod in `packages/shared` and in SQL).
- Weight items are approximate: the vendor may record a final amount at delivery (optional field); otherwise the order total stands.

### 5.2 Which items and prices a buyer sees
- A vendor's items = today's published menu if he published today, else his most recent published menu (shown with "Prices from Mon"), using that menu's prices.
- Deal price applies only on the day it was set and only for today's visits.

### 5.3 Sold out
`is_sold_out` means sold out **today**. Such items cannot be added for today's visits; they can be added when the chosen visit is a later day. The product card shows `Sold out today`.

### 5.4 Quantities
- Unit `kg`: stepper in 250 g steps (min 250 g). `g500`, `g250`, `bunch`, `piece`, `pack`, `box`: whole counts (min 1).
- Line total = price × quantity in units, rounded to the rupee.

### 5.5 Notifications (extends the existing `notify` function and copy builders)
- Vendor: new order (throttled like today's 30 min ping, digest when many), buyer cancelled, buyer accepted new price.
- Buyer: accepted, rejected (with note), price changed, expired, delivered / not delivered.
- **Arrival with your order** *(builder-check call)*: when a vendor taps "I've arrived" at a stop, buyers with a `confirmed` order for that visit get "Ramesh is at Gate 1 with your order", whether or not they follow him. It rides on the same arrival event (no extra 2 h budget), is de-duplicated with the follower alert, and ignores per-vendor mutes because it is order-related (like Toing's order SMS that cannot be turned off).
- Existing arrival, leaving-soon, deal and quiet-hours rules unchanged.

### 5.6 Visits or accounts that go away *(builder-check call)*
Open orders (`placed`, `price_changed`, `confirmed`) for a visit become `rejected` with an automatic vendor note and a buyer push when: the vendor skips that stop / taps "Not coming today"; the vendor is suspended or loses verification; the vendor deletes his account. If the buyer deletes their account, their open orders become `cancelled` (vendor told).

### 5.7 Evening deals *(builder-check call)*
Evening deals are sent after the order cutoff for that day's visits, so in this project deal prices are **display-only**: the Home "Evening deals" rail and struck prices say "At the gate this evening" and have no ADD. Orders always use the regular price. (Revisit with deal drops.)

## 6. Data (new migrations; never edit migrations on `main`)

- `item_categories`: id, name, slug, image_path, sort, active. Seed: Vegetables, Leafy greens, Fruits, Exotic, Sprouts & healthy, Herbs & others.
- `items`: add `category_id` (not null after backfill; the 44 seeded items get categories in the migration) and `description` (≤ 200 chars).
- `price_unit`: add `pack`, `box`.
- `buyer_societies` becomes the address book: add `label`, `tower`, `flat_no` (nullable; required for door delivery). **One address per society** (owner, 2026-11-29); max 3 and one primary stay.
- `orders`: id, short public number, buyer_id, vendor_id, society_id, stop_id, slot_start/slot_end/cutoff_at, fulfilment (`pickup` | `door`), address snapshot (label, tower, flat), buyer_note, vendor_note, status, reject reason, totals, final_amount (optional), timestamps for each transition, `client_id` for idempotency.
- `order_items`: order_id, item_id, name snapshot, unit, qty, unit_price, vendor_price (when changed), line_total.
- RLS: buyer reads/writes own orders through RPCs; vendor reads orders addressed to him (buyer name and address snapshot only, never phone); admin reads all. pgTAP allow/deny tests for every policy and RPC.
- RPCs (all `security definer`, Zod-matching validation, `client_id` idempotent): `shop_home(society_id)`, `shop_vendor(vendor_id, society_id)`, `shop_search(society_id, q, category_id)`, `order_slots` (reuse `request_slots`), `place_order`, `cancel_order`, `respond_to_price`, `my_orders(filter)`, `order_detail`, vendor `vendor_orders(range)`, `answer_order`, `mark_order_delivery`, address `save_address`, `remove_address`, `set_default_address`.
- **Requests are retired, in lane 3** *(builder-check call)*: the base step adds orders alongside requests so `main` keeps building; lane 3 removes the old screens and then drops the `requests` table, its RPCs (`create_request`, `answer_request`, `respond_to_quote`, `mark_delivery`, `my_requests`…), views, triggers and notify kinds are dropped in a new migration; its rows are test data and are not migrated. Testers (2–3 internal phones) must install the new build before the drop reaches the shared Supabase project; the owner ships the app update first. Society requests (`request_society`) are a different feature and stay.
- Regenerate `packages/shared/src/db.types.ts`.

## 7. Vendor and admin changes

**Vendor app**
- **Orders tab** replaces Requests: grouped by visit (society + day), cards with buyer name, pickup/door + flat, items, note, total, and Accept / Reject / Change price. Confirmed list keeps today's "What to carry" summary, Delivered / Not delivered with reasons, mark-all, undo (reuse the delivery code). Today screen's next-action card and reminder card point to orders.
- **Menu editor:** items grouped under category headers.
- **Custom item:** category (required), photo, description, unit (incl. pack/box). Goes live after admin approval (existing flow).

**Admin**
- **Categories page:** list, add, edit (name, image, sort), deactivate.
- **Items page:** category and description fields; custom-item approval shows them.
- **Orders page:** read-only list with filters (date, society, vendor, status) for support.
- Pilot dashboard: replace request metrics with orders placed / accepted / delivered.

## 8. Approaches considered (build order)

| | How | Trade-off |
|---|---|---|
| **A — chosen** | One **base** step first (migrations, RLS, RPCs, pgTAP, shared Zod/types, mobile API client and cart store). Merge it. Then three parallel lanes. | Fastest overall with low merge risk; base must land first (~2–3 h). |
| B | One session builds everything in order | Simple but slow; may not finish in the owner's time window. |
| C | All lanes at once against a written contract | Fastest on paper; lanes break when real tables arrive. |

**Lanes after the base**
1. **Buyer shop:** Home, Categories, Search, vendor page, item sheet, product card, cart bar, cart/checkout, replace-cart dialog.
2. **Buyer account:** Orders tab + detail, address book + Select your society, Profile, Settings, Edit account; tab bar change; Following moved to Profile.
3. **Vendor + admin:** vendor Orders tab, menu editor grouping, custom item fields; admin Categories, Items, Orders, dashboard metrics; old request screens and code removed.

Each lane: own branch, tests per acceptance item, `pnpm verify`, PR, `docs/PROGRESS.md` row.

## 9. Docs to update with this work
- `CLAUDE.md` §6: replace "no cart or checkout" with "cart and order placement allowed; no online payment, fees, wallets or delivery tracking".
- `docs/DECISIONS.md`: owner decisions from 2026-11-29 (cart, one vendor per cart, order accept/reject/price, free pickup/door, orders tab, categories, no popular tags, deal drops parked, requests retired).
- `docs/QUESTIONS.md`: owner answers (support email `tusharbusnaye@gmail.com`; WhatsApp number pending, the given one has 11 digits; pilot societies not chosen yet; 3-day rating rule kept; website contact form goes to email).
- `docs/PRD.md` and `docs/DESIGN_BRIEF.md` are not edited (project rule); this spec supersedes them where they differ.

## 10. Left to the builder
Exact copy wording, spacing within token rules, component names and file layout, skeleton shapes, query keys and cache times, how throttled vendor pings are batched, migration file split.
