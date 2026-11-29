# Vendor catalogue, admin vendor and buyer pages

Date: 2026-11-29 · Owner: Durgesh · Status: scope approved by owner 2026-11-29 ("hers only"; must-haves + four nice-to-haves + admin buyer pages). Calls marked *(builder call)* were made during the build; the owner can overrule them.

## 1. Why

Pheri is now a shop with a cart and orders, and vendors sell more than vegetables (a sprouts seller with 4 varieties). The vendor app could only add a custom item during sign-up, and the admin vendor page only showed today's menu. Vendors need a proper catalogue; admins need everything about one vendor, and one buyer, in one place.

## 2. Two kinds of item (owner, 2026-11-29)

| | **Daily item** (master) | **Own product** (custom) |
|---|---|---|
| What | Vegetables and fruits from Pheri's list, made by admins | Anything else a vendor sells: sprouts, pickles, papad |
| Who sees it in the picker | Every vendor | Only the vendor who made it ("hers only") |
| Price | Set every day on Today's menu. Optional **default price** fills the menu editor | One **standing price**, set when added, changed whenever he wants (not daily) |
| On sale when | It is on today's (or the last) published menu | Approved, has a price, not paused, not hidden. No menu needed |
| Vendor controls | Add to / remove from his list, default price | Add, edit, pause / resume, remove |
| Approval | None (admin-made) | Admin approves or rejects with a reason; the vendor gets a push |

- Approving keeps an own product the vendor's own (`is_custom` stays true). Two vendors can both have "Moong sprouts".
- Own products never appear in the menu editor, sold-out list or evening deals. Pausing is how a vendor stops selling one for a while.
- Editing an approved product's **name, photo or description** sends it back for approval and hides it from buyers until approved *(builder call: no draft/live versions in the pilot)*. Price, unit, category and pause need no approval.
- Removing an own product that is on an old menu or order archives it (kept for order history); otherwise it is deleted.

## 3. Must-have

1. **Bug fix:** buyers see only approved items; a pending own product never reaches the shop or an order.
2. **Review status** pending / approved / rejected with a reason; admin Approve / Reject (reason required) on Items and on the vendor page; push `vendor_item_review` to the vendor either way (transactional, not held by quiet hours).
3. **Vendor "My items"** (`/vendor/items`, from Me and the menu editor): two segments, *Daily items* (grouped by category, default price, remove, "Add from Pheri's list") and *My products* (cards with photo, price, status chip Live / Paused / Waiting for approval / Not approved + reason / Hidden by Pheri team + reason; Pause switch, Edit, Remove, "Add a product").
4. **Default price** for daily items: the menu editor fills a price from today's menu, else the last menu's price stays as the "was" hint and the default price fills the price *(builder call)*.
5. **Admin vendor page** with tabs: Overview · Items · Orders · Ratings · Reports · Notes & history.
6. **Vendor Past orders**: third segment on the Orders tab, last 30 days, grouped by day with delivered count and total.
7. **Admin buyers**: `/buyers` list (search by name) and `/buyers/[id]` (profile with masked phone, addresses, following, orders, reports filed, reviews written, notes & history).

## 4. Nice-to-have (owner picked)

1. **Not taking orders today** switch for the vendor (Orders tab, also shown on Today). Blocks new orders for any visit until midnight IST; open orders are unaffected; buyers see "Not taking orders today" and ADD is off *(builder call: any visit, not only today's)*.
2. **Admin edits for the vendor**: add/remove daily items, set default and standing prices, pause/resume products, change today's menu price.
3. **Internal admin notes** (admins only) and **action history** (verification and status changes, warnings, item reviews and hides, admin edits, notes) on each vendor, and on each buyer.
4. **Admin hides one item** from a vendor's shop with a reason, without suspending him; unhide any time. The vendor sees it as "Hidden by the Pheri team".

## 5. Not in scope

Everything under "Later" in the audit: stock quantities, variants, item analytics, bulk upload, CSV export, earnings. Also: multiple photos per item (one photo stays), a "promote own product to Pheri's list" action, buyer suspension.

## 6. Privacy

Admin buyer pages show a masked phone (`+91 ••••• •1234`) like the vendor list; no full buyer number is exposed by any new RPC *(builder call, question for the owner in QUESTIONS.md)*. Notes and history are readable only by admins.
