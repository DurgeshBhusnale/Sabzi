/**
 * Analytics event catalogue: the one list of every product event, with when it fires. The app and the web
 * can only send names from here (typed), tests check each one is really fired, and docs/ANALYTICS.md
 * explains them for whoever builds dashboards in PostHog.
 *
 * Rules (TECH_SPEC §10, DECISIONS 2026-12-05): properties carry ids, counts, flags and short codes only,
 * never a phone number, name, email, address, free text or exact location. `core` marks the 16 pilot
 * events from PRD §8 / TECH_SPEC §10 that the success metrics are built on.
 */

export type EventArea =
  | 'system'
  | 'onboarding'
  | 'account'
  | 'discovery'
  | 'cart'
  | 'orders'
  | 'follow'
  | 'engagement'
  | 'vendor_setup'
  | 'vendor_day'
  | 'vendor_orders'
  | 'vendor_catalogue'
  | 'growth';

export type EventDef = { area: EventArea; when: string; core?: boolean };

export const APP_EVENTS = {
  // ---- system and health
  app_opened: { area: 'system', when: 'App starts or comes back to the foreground (once the session is known)', core: true },
  crash_screen_shown: { area: 'system', when: 'The "Something went wrong" screen replaced a crashed screen (Sentry has the error)' },
  crash_screen_action: { area: 'system', when: 'Retry or Go home tapped on the crash screen' },
  app_status_shown: { area: 'system', when: 'Force update, optional update or maintenance screen shown' },
  update_tapped: { area: 'system', when: 'Update tapped on the optional update banner' },
  offline_action_queued: { area: 'system', when: 'A vendor action was saved to send later (no internet)' },
  offline_action_synced: { area: 'system', when: 'A saved vendor action reached the server, with how late it was' },
  offline_action_failed: { area: 'system', when: 'A saved vendor action gave up (refused or out of retries)' },
  push_registered: { area: 'system', when: 'Push token saved for this phone' },
  push_registration_failed: { area: 'system', when: 'Could not get or save a push token (no alerts for this person)' },
  permission_result: { area: 'system', when: 'Answer to the Android permission prompt (notifications, location, camera)' },
  permission_skipped: { area: 'system', when: '"Not now" on our permission explainer screen' },
  alert_received_in_app: { area: 'system', when: 'A push arrived while the app was open (in-app banner shown)' },
  alert_opened: { area: 'engagement', when: 'Buyer or vendor opened an alert: push tap, in-app banner or inbox', core: true },

  // ---- onboarding and sign-in
  welcome_finished: { area: 'onboarding', when: 'Left the welcome slides (Get started or I have an account)' },
  sign_in_started: { area: 'onboarding', when: 'Tapped Continue with Google, or Sign in / Create account with email' },
  email_code_sent: { area: 'onboarding', when: 'Sign-in code emailed (first send or resend)' },
  sign_in_failed: { area: 'onboarding', when: 'Google or email sign-in failed, with the step and reason code' },
  signed_in: { area: 'onboarding', when: 'Google or email sign-in succeeded (new or returning user)' },
  signup_completed: { area: 'onboarding', when: 'New user chose buyer or vendor (role is set once)', core: true },
  profile_completed: { area: 'onboarding', when: 'Name (and mobile number) saved in profile building' },

  // ---- account
  signed_out: { area: 'account', when: 'Logged out from Settings or Profile' },
  account_deleted: { area: 'account', when: 'Account deleted' },
  mobile_number_updated: { area: 'account', when: 'Mobile number changed from Profile' },
  email_add_started: { area: 'account', when: 'Code sent to add an email to the account' },
  email_added: { area: 'account', when: 'Email added and verified' },
  notification_pref_changed: { area: 'account', when: 'An alert switch in notification settings turned on or off' },
  theme_changed: { area: 'account', when: 'Light, dark or system theme picked' },
  support_contacted: { area: 'account', when: 'Call, WhatsApp or email support tapped on Help' },
  faq_opened: { area: 'account', when: 'A question opened on Help' },

  // ---- buyer: society and addresses
  society_selected: { area: 'discovery', when: 'Buyer saved or switched to a society (onboarding, address, QR poster)', core: true },
  society_not_served: { area: 'discovery', when: 'Buyer picked a society that has no vendors yet' },
  society_not_listed: { area: 'discovery', when: '"My society is not listed" tapped' },
  society_requested: { area: 'discovery', when: 'Buyer asked the team to add a society (waitlist)' },
  address_saved: { area: 'discovery', when: 'Flat/tower address saved (new, edit or at checkout)' },
  address_made_default: { area: 'discovery', when: 'An address made the default' },
  address_removed: { area: 'discovery', when: 'An address removed' },

  // ---- buyer: browsing
  home_viewed: { area: 'discovery', when: 'Home loaded for a society, with how many vendors are live and on deal' },
  home_vendor_opened: { area: 'discovery', when: 'A vendor opened from Home (live strip, deals rail or vendor rail)' },
  home_category_opened: { area: 'discovery', when: 'A category tile tapped on Home' },
  category_viewed: { area: 'discovery', when: 'A category page loaded, with result count' },
  filter_toggled: { area: 'discovery', when: 'A filter chip turned on or off (Home or category)' },
  search_performed: { area: 'discovery', when: 'A search settled, with the term and result count' },
  search_recent_used: { area: 'discovery', when: 'A recent search tapped' },
  notifications_inbox_opened: { area: 'discovery', when: 'Bell tapped on Home, with unread count' },
  vendor_page_viewed: { area: 'discovery', when: 'Vendor store page loaded (from the app or a QR)', core: true },
  item_viewed: { area: 'discovery', when: 'Item sheet opened' },
  deal_opened: { area: 'discovery', when: 'A deal opened from the deals list' },
  vendor_called: { area: 'discovery', when: 'Call vendor tapped (and whether a number was available)' },
  vendor_shared: { area: 'growth', when: 'Share vendor tapped on the store page' },

  // ---- buyer: cart and checkout
  cart_item_added: { area: 'cart', when: 'ADD tapped and the item went into the cart' },
  cart_qty_changed: { area: 'cart', when: 'Quantity stepped up or down (still in the cart)' },
  cart_item_removed: { area: 'cart', when: 'Quantity stepped down to zero' },
  cart_conflict_shown: { area: 'cart', when: '"Start a new cart?" dialog shown (item from another vendor)' },
  cart_conflict_resolved: { area: 'cart', when: 'Keep current cart or Start new chosen' },
  cart_cleared: { area: 'cart', when: 'Clear cart tapped (other society or vendor unavailable)' },
  cart_items_dropped: { area: 'cart', when: 'Items removed from the cart because the vendor no longer offers them' },
  checkout_viewed: { area: 'cart', when: 'Cart/checkout opened with items, with line count and value' },
  checkout_add_more: { area: 'cart', when: 'Add more items tapped at checkout' },
  fulfilment_selected: { area: 'cart', when: 'Pickup at gate or door delivery picked' },
  order_placed: { area: 'orders', when: 'Order placed, with value, lines and how', core: true },
  order_failed: { area: 'orders', when: 'Place order refused, with the reason code' },
  order_cancelled: { area: 'orders', when: 'Buyer cancelled an order', core: true },
  price_change_answered: { area: 'orders', when: 'Buyer accepted or refused a vendor price change' },
  order_not_received_reported: { area: 'orders', when: 'Buyer said an order was not received' },
  reorder_started: { area: 'orders', when: 'Reorder tapped' },
  reorder_completed: { area: 'orders', when: 'Reorder filled the cart (with skipped item count)' },
  reorder_failed: { area: 'orders', when: 'Reorder could not fill the cart, with the reason' },

  // ---- buyer: follow, reviews, reports
  follow_sheet_opened: { area: 'follow', when: 'Follow / alerts sheet opened on a store page' },
  vendor_followed: { area: 'follow', when: 'Buyer followed a vendor (or saved new alert choices)', core: true },
  vendor_unfollowed: { area: 'follow', when: 'Buyer unfollowed a vendor', core: true },
  follow_alerts_updated: { area: 'follow', when: 'Alert switches changed for a followed vendor from Following' },
  review_submitted: { area: 'engagement', when: 'Buyer rated a vendor (new or edited)', core: true },
  vendor_reported: { area: 'engagement', when: 'Buyer reported a vendor, with the reason' },

  // ---- vendor: setup and catalogue
  vendor_profile_saved: { area: 'vendor_setup', when: 'Vendor business details saved (new or edit)' },
  vendor_toggles_saved: { area: 'vendor_setup', when: 'Vendor switched home delivery or buyer calls on Account' },
  usual_items_saved: { area: 'vendor_setup', when: 'Vendor saved their usual items list' },
  item_price_set: { area: 'vendor_catalogue', when: 'Default or standing price set on My items' },
  own_product_submitted: { area: 'vendor_catalogue', when: 'Vendor added an own product (goes for approval)' },
  own_product_updated: { area: 'vendor_catalogue', when: 'Vendor edited an own product' },
  own_product_paused: { area: 'vendor_catalogue', when: 'Own product paused or resumed' },
  my_item_removed: { area: 'vendor_catalogue', when: 'Item removed from My items' },

  // ---- vendor: the day
  menu_published: { area: 'vendor_day', when: "Vendor published today's menu (sent or saved for later)", core: true },
  last_menu_copied: { area: 'vendor_day', when: '"Last menu" tapped in the menu editor' },
  stock_photo_added: { area: 'vendor_day', when: "Vendor added today's stock photo", core: true },
  stock_photo_failed: { area: 'vendor_day', when: 'Stock photo upload failed' },
  arrival_sheet_opened: { area: 'vendor_day', when: '"I\'ve arrived" sheet opened, with GPS match result' },
  vendor_arrived: { area: 'vendor_day', when: 'Vendor tapped "I\'ve arrived" (sent or saved for later)', core: true },
  arrival_failed: { area: 'vendor_day', when: 'Arrival refused, with the reason code (too far, cooldown…)' },
  arrival_undone: { area: 'vendor_day', when: 'Arrival undone within the undo window' },
  vendor_leaving_soon: { area: 'vendor_day', when: '"Leaving in 10 minutes" tapped' },
  vendor_left: { area: 'vendor_day', when: '"I\'ve left" tapped, with minutes at the stop' },
  item_sold_out_toggled: { area: 'vendor_day', when: 'An item marked sold out or back in stock' },
  day_marked_done: { area: 'vendor_day', when: 'Everything sold: remaining stops skipped' },
  stop_skipped: { area: 'vendor_day', when: 'A stop skipped for today' },
  stop_unskipped: { area: 'vendor_day', when: 'A skipped stop brought back' },
  deal_sent: { area: 'vendor_day', when: 'Evening deal sent (or saved for later)', core: true },
  orders_paused_toggled: { area: 'vendor_day', when: '"Not taking orders today" turned on or off' },

  // ---- vendor: orders and reviews
  order_answered: { area: 'vendor_orders', when: 'Vendor accepted, rejected or repriced an order', core: true },
  orders_accepted_all: { area: 'vendor_orders', when: 'Vendor used Accept all for a visit (each order also sends order_answered)' },
  order_delivery_marked: { area: 'vendor_orders', when: 'Orders marked delivered / not delivered / reset' },
  review_replied: { area: 'vendor_orders', when: 'Vendor replied to a review' },
  review_flagged: { area: 'vendor_orders', when: 'Vendor flagged a review for the team' },

  // ---- growth
  qr_scanned: { area: 'growth', when: 'Vendor sticker or society poster QR opened in the app (web page: web_qr_page_viewed)', core: true },
  qr_shared: { area: 'growth', when: 'Vendor shared their QR link' },
  sticker_requested: { area: 'growth', when: 'Vendor tapped "Ask for a sticker"' },
} as const satisfies Record<string, EventDef>;

export type AnalyticsEvent = keyof typeof APP_EVENTS;
export const ANALYTICS_EVENTS = Object.keys(APP_EVENTS) as AnalyticsEvent[];
/** The pilot metric events (PRD §8). */
export const CORE_ANALYTICS_EVENTS = ANALYTICS_EVENTS.filter((e) => (APP_EVENTS[e] as EventDef).core);

/**
 * Web-only events (pheri.anchorlit.in: the public QR pages and the vendor web portal). The portal also sends
 * the app events above under the same names (menu_published, order_answered…), so a vendor's activity adds up
 * across app and web; PostHog's `$lib` (web vs posthog-react-native) and our `site_area` property tell them apart.
 * Page views are PostHog's own `$pageview`.
 */
export const WEB_ONLY_EVENTS = {
  web_get_app_clicked: { area: 'growth', when: '"Get the app" tapped on a public QR page (vendor or society)' },
  web_open_app_clicked: { area: 'growth', when: '"Already have the app? Open" tapped on a public QR page' },
  vendor_report_csv_downloaded: { area: 'vendor_orders', when: 'Vendor downloaded the monthly report CSV on the web portal' },
  sticker_pdf_downloaded: { area: 'growth', when: 'Vendor downloaded their QR sticker PDF on the web portal' },
} as const satisfies Record<string, EventDef>;

export type WebOnlyEvent = keyof typeof WEB_ONLY_EVENTS;
/** Anything the web may send: the shared app events plus the web-only ones. */
export type WebAnalyticsEvent = AnalyticsEvent | WebOnlyEvent;
export const WEB_ONLY_ANALYTICS_EVENTS = Object.keys(WEB_ONLY_EVENTS) as WebOnlyEvent[];

// ---------------------------------------------------------------------------------------------- privacy

export type EventProps = Record<string, string | number | boolean | null | undefined>;

const PERSONAL_KEY = /phone|name|email|address|text|note|token|otp|password|latitude|longitude|(^|_)(lat|lng|lon)(_|$)/i;
const PHONE_LIKE = /(\+?91)?[6-9]\d{9}/;
/** Database ids: random uuids, never personal, even when a segment happens to be all digits. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_LIKE = /[^\s@]+@[^\s@]+\.[^\s@]+/;
/** Keys that look personal by name but only ever hold safe values we choose (a catalogue item's name). */
const SAFE_KEYS = new Set(['screen_name', 'error_code', 'reason_code', 'item_name']);

/**
 * TECH_SPEC §10: drops anything that could identify a person before an event leaves the device: keys named
 * like phone/name/email/address/note/location, strings that look like a phone number or email, and long
 * strings (free text). A yes/no flag can't identify anyone, so `has_note`, `has_address`… are kept, and
 * uuids are ids, not phone numbers. App and web both send through this.
 */
export function sanitizeEventProps(props: EventProps): EventProps {
  const out: EventProps = {};
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined) continue;
    if (typeof v === 'boolean' || v === null) {
      out[k] = v;
      continue;
    }
    if (PERSONAL_KEY.test(k) && !SAFE_KEYS.has(k)) continue;
    if (typeof v === 'string' && !UUID.test(v)) {
      const compact = v.replace(/[\s-]/g, '');
      if (PHONE_LIKE.test(compact) || EMAIL_LIKE.test(v) || v.length > 64) continue;
    }
    out[k] = v;
  }
  return out;
}

// Not inside a longer word or id (a uuid segment like -987654321012 is not a phone number).
const SCRUB_PHONE = /(?<![\w-])(\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?![\w-])/g;
const SCRUB_EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const SCRUB_JWT = /eyJ[\w-]+\.[\w-]+\.[\w-]+/g;
const SCRUB_PARAM = /([?&](?:token|access_token|refresh_token|apikey|api_key|code|otp|email|phone)=)[^&#\s]*/gi;
const SCRUB_BEARER = /(Bearer\s+)[\w.-]+/gi;

/** For error reports (Sentry): hides phone numbers, emails, tokens and secret URL parameters in any text. */
export function scrubSensitiveText(s: string): string {
  return s
    // URL-encoded "+" and "@" (query strings) so encoded phone numbers and emails are caught too.
    .replace(/%2B/gi, '+')
    .replace(/%40/g, '@')
    .replace(SCRUB_JWT, '[jwt]')
    .replace(SCRUB_BEARER, '$1[redacted]')
    .replace(SCRUB_PARAM, '$1[redacted]')
    .replace(SCRUB_EMAIL, '[email]')
    .replace(SCRUB_PHONE, '[phone]');
}

/** Whole keys that hold personal data or secrets, for redacting objects in error reports. */
export const SENSITIVE_KEY = /^(authorization|cookie|apikey|api_key|password|.*token|otp|phone|mobile|email|name|full_name|display_name|address|line1|line2|landmark|note|notes|lat|lng|latitude|longitude)$/i;

export function scrubSensitiveValue(v: unknown, depth = 0): unknown {
  if (typeof v === 'string') return scrubSensitiveText(v);
  if (depth > 4 || v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map((x) => scrubSensitiveValue(x, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) out[k] = SENSITIVE_KEY.test(k) ? '[redacted]' : scrubSensitiveValue(x, depth + 1);
  return out;
}
