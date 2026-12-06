# Analytics and error tracking

How Pheri measures usage (PostHog) and catches errors (Sentry), what every event means, and which
dashboards to build first. The event list here is generated from `packages/shared/src/analytics.ts`
(the one catalogue the code is typed against); a test fails if the two disagree or an event is never fired.

## 1. What goes where

| Tool | What it answers | Where it runs | Key |
| --- | --- | --- | --- |
| **PostHog** (EU cloud) | What people do: funnels, retention, which screens and features are used | App (posthog-react-native), website + vendor portal (posthog-js) | `EXPO_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_KEY` |
| **Sentry** | What broke: crashes, unexpected errors, slow screens, release health | App (@sentry/react-native), website (@sentry/nextjs), edge functions (`_shared/monitor.ts`) | `EXPO_PUBLIC_SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_DSN` secret |
| **Admin dashboard (A-02)** | Pilot numbers from the database itself | SQL on the tables | — |

The PostHog project key and the app/web Sentry DSNs are public and live in `packages/shared/src/constants.ts`
(`POSTHOG`, `SENTRY`); env vars override them. Both stay **off** in development builds and `next dev`
(set the env var to test locally). Nothing breaks when a request is blocked.

## 2. Privacy rules (DECISIONS 2026-12-05)

- A person is identified only by their **random account id** (Supabase user id), the same id in the app and
  on the vendor portal. Before sign-in they are anonymous, and their pre-sign-in events are merged on sign-in.
- Person properties: `role`, `sign_in_method`, `has_mobile`, `has_email`, `vendor_status`. Never a name,
  phone number, email or address.
- Event properties are ids, counts, flags and short codes. `sanitizeEventProps` (shared) drops any key that
  looks personal (`name`, `phone`, `email`, `address`, `note`, `text`, `lat`/`lng`…) and any value that looks
  like a phone number or email or is longer than 64 characters. Yes/no flags (`has_note`, `has_address`) and
  database ids are always kept: they can't identify anyone. Nothing a person typed is sent, except the
  search `query` (lower-cased, 40 characters max), which is needed to find items people want but can't get.
- No autocapture, no session recording, no heatmaps, no surveys. PostHog project setting "Discard client IP
  data" should be on (see the setup guide).
- Sentry: `sendDefaultPii: false`, no screenshots or view hierarchy, request headers/cookies/bodies removed,
  console breadcrumbs dropped, and phone numbers, emails, JWTs and tokens scrubbed from messages, URLs,
  breadcrumbs and extra data (`scrubSensitiveText` / `scrubSensitiveValue`, shared). The user is `{ id }` only.
- The admin panel (staff) sends no analytics; the vendor portal and public pages do (`site_area` property).

## 3. Properties sent with every event

| Property | App | Web | Meaning |
| --- | --- | --- | --- |
| `environment` | ✓ | ✓ | `production`, `preview` or `development` (EAS Update channel) |
| `app_version` | ✓ | | App version from app.json |
| `role` | ✓ | | `buyer`, `vendor`, `admin` or `none` |
| `society_id` | ✓ (buyers) | | The buyer's current society |
| `vendor_id`, `vendor_status`, `vehicle` | ✓ (vendors) | | The vendor's own account |
| `site_area` | | ✓ | `public` or `vendor_portal` |
| `$screen_name` / `screen_group` | ✓ | | On `$screen` events: the route (`/buyer/vendor/[id]`) and its group (`(buyer)`, `vendor`…) |

PostHog also adds its own: `$os`, `$app_version`, `$device_type`, `$lib` (`posthog-react-native` vs `web`),
and `$pageview` / `$pageleave` on the website. App lifecycle events (`Application Opened`,
`Application Backgrounded`, `Application Installed`, `Application Updated`) come from the SDK.

## 4. Event dictionary

★ = one of the 16 core pilot events (PRD §8 success metrics). Vendor actions fire the same event from the
app and the web portal. Vendor actions done offline fire at tap time with `queued: true`;
`offline_action_synced` / `offline_action_failed` then say whether they reached the server.

### System and app health

| Event | Core | When it fires | Properties |
| --- | --- | --- | --- |
| `app_opened` | ★ | App starts or comes back to the foreground (once the session is known) | `role`, `signed_in` |
| `crash_screen_shown` |  | The "Something went wrong" screen replaced a crashed screen (Sentry has the error) | `error_type` |
| `crash_screen_action` |  | Retry or Go home tapped on the crash screen | `action` |
| `app_status_shown` |  | Force update, optional update or maintenance screen shown | `app_version`, `status` |
| `update_tapped` |  | Update tapped on the optional update banner | `kind` |
| `offline_action_queued` |  | A vendor action was saved to send later (no internet) | `kind` |
| `offline_action_synced` |  | A saved vendor action reached the server, with how late it was | `attempts`, `delay_s`, `kind` |
| `offline_action_failed` |  | A saved vendor action gave up (refused or out of retries) | `attempts`, `kind`, `permanent` |
| `push_registered` |  | Push token saved for this phone | — |
| `push_registration_failed` |  | Could not get or save a push token (no alerts for this person) | — |
| `permission_result` |  | Answer to the Android permission prompt (notifications, location, camera) | `permission`, `result` |
| `permission_skipped` |  | "Not now" on our permission explainer screen | `context`, `permission` |
| `alert_received_in_app` |  | A push arrived while the app was open (in-app banner shown) | `type`, `vendor_id` |

### Onboarding and sign-in

| Event | Core | When it fires | Properties |
| --- | --- | --- | --- |
| `welcome_finished` |  | Left the welcome slides (Get started or I have an account) | `slide`, `slides`, `via` |
| `sign_in_started` |  | Tapped Continue with Google, or Sign in / Create account with email | `method`, `mode` |
| `email_code_sent` |  | Sign-in code emailed (first send or resend) | `mode`, `resend` |
| `sign_in_failed` |  | Google or email sign-in failed, with the step and reason code | `method`, `mode`, `reason_code`, `step` |
| `signed_in` |  | Google or email sign-in succeeded (new or returning user) | `method`, `mode` |
| `signup_completed` | ★ | New user chose buyer or vendor (role is set once) | `role` |
| `profile_completed` |  | Name (and mobile number) saved in profile building | `gave_mobile`, `role` |

### Account and settings

| Event | Core | When it fires | Properties |
| --- | --- | --- | --- |
| `signed_out` |  | Logged out from Settings or Profile | — |
| `account_deleted` |  | Account deleted | — |
| `mobile_number_updated` |  | Mobile number changed from Profile | — |
| `email_add_started` |  | Code sent to add an email to the account | — |
| `email_added` |  | Email added and verified | — |
| `notification_pref_changed` |  | An alert switch in notification settings turned on or off | `on`, `pref` |
| `theme_changed` |  | Light, dark or system theme picked | `theme` |
| `support_contacted` |  | Call, WhatsApp or email support tapped on Help | `channel` |
| `faq_opened` |  | A question opened on Help | `index` |

### Discovery (home, search, store pages)

| Event | Core | When it fires | Properties |
| --- | --- | --- | --- |
| `society_selected` | ★ | Buyer saved or switched to a society (onboarding, address, QR poster) | `context`, `located`, `society_id` |
| `society_not_served` |  | Buyer picked a society that has no vendors yet | `context`, `society_id` |
| `society_not_listed` |  | "My society is not listed" tapped | `context` |
| `society_requested` |  | Buyer asked the team to add a society (waitlist) | `has_address`, `known_society` |
| `address_saved` |  | Flat/tower address saved (new, edit or at checkout) | `context`, `has_tower` |
| `address_made_default` |  | An address made the default | `society_id` |
| `address_removed` |  | An address removed | `society_id` |
| `home_viewed` |  | Home loaded for a society, with how many vendors are live and on deal | `categories`, `deals`, `live`, `vendors` |
| `home_vendor_opened` |  | A vendor opened from Home (live strip, deals rail or vendor rail) | `section`, `vendor_id` |
| `home_category_opened` |  | A category tile tapped on Home | `category_id` |
| `category_viewed` |  | A category page loaded, with result count | `category_id`, `results` |
| `filter_toggled` |  | A filter chip turned on or off (Home or category) | `context`, `filter`, `on` |
| `search_performed` |  | A search settled, with the term and result count | `has_results`, `query`, `results` |
| `search_recent_used` |  | A recent search tapped | — |
| `notifications_inbox_opened` |  | Bell tapped on Home, with unread count | `unread` |
| `vendor_page_viewed` | ★ | Vendor store page loaded (from the app or a QR) | `available`, `following`, `items`, `orders_paused`, `source`, `vendor_id` |
| `item_viewed` |  | Item sheet opened | `vendor_id`, `item_id`, `item_name`, `category_id`, `price`, `unit`, `item_kind`, `on_deal`, `sold_out`, `disabled` |
| `deal_opened` |  | A deal opened from the deals list | `vendor_id`, `via` |
| `vendor_called` |  | Call vendor tapped (and whether a number was available) | `got_number`, `vendor_id` |

### Cart and checkout

| Event | Core | When it fires | Properties |
| --- | --- | --- | --- |
| `cart_item_added` |  | ADD tapped and the item went into the cart | `vendor_id`, `item_id`, `item_name`, `category_id`, `price`, `unit`, `item_kind`, `on_deal`, `sold_out`, `cart_lines` |
| `cart_qty_changed` |  | Quantity stepped up or down (still in the cart) | `vendor_id`, `item_id`, `item_name`, `category_id`, `price`, `unit`, `item_kind`, `on_deal`, `sold_out`, `direction`, `qty` |
| `cart_item_removed` |  | Quantity stepped down to zero | `vendor_id`, `item_id`, `item_name`, `category_id`, `price`, `unit`, `item_kind`, `on_deal`, `sold_out`, `via` |
| `cart_conflict_shown` |  | "Start a new cart?" dialog shown (item from another vendor) | `cart_vendor_id`, `vendor_id` |
| `cart_conflict_resolved` |  | Keep current cart or Start new chosen | `choice`, `vendor_id` |
| `cart_cleared` |  | Clear cart tapped (other society or vendor unavailable) | `lines`, `reason`, `vendor_id` |
| `cart_items_dropped` |  | Items removed from the cart because the vendor no longer offers them | `count`, `vendor_id` |
| `checkout_viewed` |  | Cart/checkout opened with items, with line count and value | `lines`, `total`, `total_bucket`, `vendor_id` |
| `checkout_add_more` |  | Add more items tapped at checkout | `vendor_id` |
| `fulfilment_selected` |  | Pickup at gate or door delivery picked | `fulfilment` |

### Orders (buyer)

| Event | Core | When it fires | Properties |
| --- | --- | --- | --- |
| `order_placed` | ★ | Order placed, with value, lines and how | `fulfilment`, `has_note`, `lines`, `order_id`, `total`, `total_bucket`, `vendor_id`, `visit_today`, `weighed_items` |
| `order_failed` |  | Place order refused, with the reason code | `reason_code`, `vendor_id` |
| `order_cancelled` | ★ | Buyer cancelled an order | `order_id` |
| `price_change_answered` |  | Buyer accepted or refused a vendor price change | `accepted`, `order_id` |
| `order_not_received_reported` |  | Buyer said an order was not received | `order_id` |
| `reorder_started` |  | Reorder tapped | `order_id`, `vendor_id` |
| `reorder_completed` |  | Reorder filled the cart (with skipped item count) | `items`, `skipped`, `vendor_id` |
| `reorder_failed` |  | Reorder could not fill the cart, with the reason | `reason_code`, `vendor_id` |

### Following and alerts

| Event | Core | When it fires | Properties |
| --- | --- | --- | --- |
| `follow_sheet_opened` |  | Follow / alerts sheet opened on a store page | `following`, `vendor_id` |
| `vendor_followed` | ★ | Buyer followed a vendor (or saved new alert choices) | `notifications_blocked`, `notify_arrival`, `notify_deals`, `update`, `vendor_id`, `via` |
| `vendor_unfollowed` | ★ | Buyer unfollowed a vendor | `vendor_id`, `via` |
| `follow_alerts_updated` |  | Alert switches changed for a followed vendor from Following | `notify_arrival`, `notify_deals`, `vendor_id` |

### Ratings and reports

| Event | Core | When it fires | Properties |
| --- | --- | --- | --- |
| `alert_opened` | ★ | Buyer or vendor opened an alert: push tap, in-app banner or inbox | `cold_start`, `type`, `vendor_id`, `via` |
| `review_submitted` | ★ | Buyer rated a vendor (new or edited) | `edit`, `has_text`, `stars`, `tags`, `vendor_id` |
| `vendor_reported` |  | Buyer reported a vendor, with the reason | `has_photo`, `has_text`, `reason`, `vendor_id` |

### Vendor setup

| Event | Core | When it fires | Properties |
| --- | --- | --- | --- |
| `vendor_profile_saved` |  | Vendor business details saved (new or edit) | `allow_calls`, `delivery_available`, `has_photo`, `has_pmc_doc`, `has_pmc_id`, `has_vehicle_no`, `is_new`, `vehicle` |
| `vendor_toggles_saved` |  | Vendor switched home delivery or buyer calls on Account | `allow_calls`, `delivery_available` |
| `usual_items_saved` |  | Vendor saved their usual items list | `count` |

### Vendor day (menu, arrival, stops)

| Event | Core | When it fires | Properties |
| --- | --- | --- | --- |
| `menu_published` | ★ | Vendor published today's menu (sent or saved for later) | `followers`, `had_last_menu`, `items`, `queued`, `republish` |
| `last_menu_copied` |  | "Last menu" tapped in the menu editor | `copied`, `last_menu_items` |
| `stock_photo_added` | ★ | Vendor added today's stock photo | `queued` |
| `stock_photo_failed` |  | Stock photo upload failed | — |
| `arrival_sheet_opened` |  | "I've arrived" sheet opened, with GPS match result | `distance_m`, `got_position`, `location_allowed`, `stops`, `suggestion` |
| `vendor_arrived` | ★ | Vendor tapped "I've arrived" (sent or saved for later) | `followers`, `had_position`, `picked`, `queued`, `stop_id` |
| `arrival_failed` |  | Arrival refused, with the reason code (too far, cooldown…) | `reason_code`, `stop_id` |
| `arrival_undone` |  | Arrival undone within the undo window | — |
| `vendor_leaving_soon` |  | "Leaving in 10 minutes" tapped | `followers`, `pending_orders`, `queued`, `stop_id` |
| `vendor_left` |  | "I've left" tapped, with minutes at the stop | `minutes_at_stop`, `pending_orders`, `queued`, `stop_id` |
| `item_sold_out_toggled` |  | An item marked sold out or back in stock | `item_id`, `sold_out` |
| `day_marked_done` |  | Everything sold: remaining stops skipped | `open_orders_warned`, `remaining_followers`, `remaining_stops` |
| `stop_skipped` |  | A stop skipped for today | `followers`, `stop_id` |
| `stop_unskipped` |  | A skipped stop brought back | `stop_id` |
| `deal_sent` | ★ | Evening deal sent (or saved for later) | `followers`, `items`, `queued` |
| `orders_paused_toggled` |  | "Not taking orders today" turned on or off | `paused` |

### Vendor orders

| Event | Core | When it fires | Properties |
| --- | --- | --- | --- |
| `order_answered` | ★ | Vendor accepted, rejected or repriced an order | `action`, `has_note`, `order_id`, `repriced_lines` |
| `orders_accepted_all` |  | Vendor used Accept all for a visit (each order also sends order_answered) | `failed`, `orders`, `skipped_notes` |
| `order_delivery_marked` |  | Orders marked delivered / not delivered / reset | `changed`, `final_amount_changed`, `orders`, `outcome`, `reason` |
| `review_replied` |  | Vendor replied to a review | `review_id` |
| `review_flagged` |  | Vendor flagged a review for the team | `reason_length`, `review_id` |
| `vendor_report_csv_downloaded` |  | Vendor downloaded the monthly report CSV on the web portal *(web only)* | `month`, `orders` |

### Vendor catalogue

| Event | Core | When it fires | Properties |
| --- | --- | --- | --- |
| `item_price_set` |  | Default or standing price set on My items | `has_price`, `item_id`, `price` |
| `own_product_submitted` |  | Vendor added an own product (goes for approval) | `category_id`, `has_description`, `has_photo`, `item_id`, `price`, `unit` |
| `own_product_updated` |  | Vendor edited an own product | `has_photo`, `item_id` |
| `own_product_paused` |  | Own product paused or resumed | `item_id`, `paused` |
| `my_item_removed` |  | Item removed from My items | `item_id`, `result` |

### Growth and QR

| Event | Core | When it fires | Properties |
| --- | --- | --- | --- |
| `vendor_shared` |  | Share vendor tapped on the store page | `vendor_id` |
| `qr_scanned` | ★ | Vendor sticker or society poster QR opened in the app (web page: web_qr_page_viewed) | `kind`, `signed_in`, `source`, `valid_code` |
| `qr_shared` |  | Vendor shared their QR link | `context` |
| `sticker_requested` |  | Vendor tapped "Ask for a sticker" | — |
| `web_get_app_clicked` |  | "Get the app" tapped on a public QR page (vendor or society) *(web only)* | `page`, `label`, `vendor_code`, `society_id`, `vendors`, `valid_code` |
| `web_open_app_clicked` |  | "Already have the app? Open" tapped on a public QR page *(web only)* | `page`, `vendor_code`, `society_id` |
| `sticker_pdf_downloaded` |  | Vendor downloaded their QR sticker PDF on the web portal *(web only)* | `has_photo`, `verified` |

## 5. Dashboards to build first in PostHog

Create these as insights on one "Pilot" dashboard. Filter every insight to `environment = production`.

1. **Activation funnel (buyer)**: `app_opened` → `signed_in` → `signup_completed` (role = buyer) →
   `society_selected` → `vendor_followed`. Shows where new buyers drop off.
2. **Order funnel**: `vendor_page_viewed` → `cart_item_added` → `checkout_viewed` → `order_placed`, and a
   trend of `order_failed` broken down by `reason_code`.
3. **Vendor daily loop**: daily unique vendors for `menu_published`, `vendor_arrived`, `deal_sent`,
   `day_marked_done`. A vendor who publishes but never arrives is a training problem.
4. **Alert effectiveness**: `vendor_arrived` (sum of `followers`) vs `alert_opened` (via = push), broken down
   by `type`. This is the product's core promise.
5. **Order handling by vendors**: `order_answered` broken down by `action`; time between `order_placed` and
   `order_answered` (funnel with conversion time).
6. **Retention**: PostHog Retention insight, start event `app_opened`, return event `app_opened`, weekly, split
   by `role`.
7. **QR growth**: `qr_scanned` (app) + `$pageview` on `/v/*` and `/s/*` (web) → `web_get_app_clicked` →
   `signup_completed`.
8. **Health**: `offline_action_failed`, `push_registration_failed`, `permission_result` (result = denied),
   `crash_screen_shown`. Spikes here mean something to look at in Sentry.
9. **Search gaps**: `search_performed` where `has_results = false`, broken down by `query`: items people want
   that no vendor lists.

## 6. Sentry: what is reported

- **App**: native and JS crashes, render errors caught by the route error boundaries, React Query errors with
  an unexpected code (not network or known business errors), push registration failures, offline actions that
  gave up, order placement failures with an unknown code. 20% of navigations are traced for performance.
  Release health (crash-free users/sessions) per app version; `expo_update_id` tag for OTA updates.
- **Website / vendor portal**: browser errors, server component and route errors (`onRequestError`),
  root-layout crashes (`app/global-error.tsx`). 10% of page loads traced.
- **Edge functions**: any uncaught error or 5xx answer in `notify`, `send-sms-hook`, `otp-verify`,
  `admin-invite`, `storage-sweep`, tagged with `function`.

Suggested alerts (Sentry → Alerts): "a new issue is created" (email), "issue seen more than 10 times in an
hour", and "crash-free sessions below 99%" for the app project.

## 7. Adding an event

1. Add it to `APP_EVENTS` (or `WEB_ONLY_EVENTS`) in `packages/shared/src/analytics.ts` with its area and when
   it fires.
2. Call `track('your_event', { … })` where it happens (ids, counts, flags, short codes only).
3. Regenerate the table above (or add the row by hand) — `apps/mobile/__tests__/analytics.test.ts` checks the
   doc, the catalogue and the code agree.
