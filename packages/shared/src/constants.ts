/** Product limits — TECH_SPEC, PRD and BUILD_PLAN M0. Change here only. */
/** Brand name (chosen 8 Nov 2026; can still change — change it only here and in app.json `name`). */
export const APP_NAME = 'Pheri';
/** Android/iOS app id — permanent once published on the Play Store. */
export const APP_ID = 'in.anchorlit.pheri';
/** Deep-link scheme (pheri://v/<code>, pheri://auth/callback). Must match app.json `scheme`. */
export const APP_SCHEME = 'pheri';

declare const process: { env: Record<string, string | undefined> } | undefined;

/**
 * Public web base for QR links, App Links and the web fallback pages. During the testing phase this is a
 * subdomain (for example https://pheri.anchorlit.in); set EXPO_PUBLIC_BASE_URL (app) and NEXT_PUBLIC_BASE_URL
 * (web) per environment — no code change when moving to the launch domain.
 */
export const PUBLIC_BASE_URL: string = (
  (typeof process !== 'undefined' ? process.env.EXPO_PUBLIC_BASE_URL || process.env.NEXT_PUBLIC_BASE_URL : undefined) ||
  'https://pheri.anchorlit.in'
).replace(/\/$/, '');
export const PLAY_STORE_URL = `https://play.google.com/store/apps/details?id=${APP_ID}`;
export const SUPPORT_PHONE = '+912000000000';
export const SUPPORT_EMAIL = 'tusharbusnaye@gmail.com';
export const IST_TIMEZONE = 'Asia/Kolkata';

/**
 * Sentry (error tracking), org "sattvam", EU region. DSNs are public by design (they only allow sending
 * error reports), so they live here and every build and OTA update has them; an env var overrides them.
 * The auth token for source-map upload is secret and never in code (EAS secret / hosting env / local file).
 * Edge functions get their DSN as the `SENTRY_DSN` Supabase secret.
 */
export const SENTRY = {
  org: 'sattvam',
  /** API host for the EU region (source-map uploads). */
  url: 'https://de.sentry.io/',
  appProject: 'pheri-app',
  webProject: 'pheri-web',
  appDsn: 'https://95b7996cf145a5ee372db22ecff996c0@o4512552751792128.ingest.de.sentry.io/4512552929853520',
  webDsn: 'https://a6e456ea41997908a1ac1dd753f3516b@o4512552751792128.ingest.de.sentry.io/4512552950890576',
} as const;

/**
 * PostHog (product analytics), EU Cloud, "Discard client IP data" on. The project key is public by design
 * (it can only send events), so it lives here and every build and OTA update has it. Off in development
 * builds and `next dev` unless EXPO_PUBLIC_POSTHOG_KEY / NEXT_PUBLIC_POSTHOG_KEY is set, so local testing
 * doesn't use the free quota. Env vars override both values.
 */
export const POSTHOG = {
  key: 'phc_AFngJQGodHc3be88U8Z8XwSRUrMMSGppozXTxiBqsoP7',
  host: 'https://eu.i.posthog.com',
} as const;

/**
 * Sign-in methods. Phone OTP needs DLT registration for SMS in India, which is not done yet, so the app
 * signs in with Google (Supabase OAuth) or with an email code (sign-in and sign-up), and collects the
 * mobile number in the profile without SMS.
 * The phone OTP code (screens, `otp-verify`, `send-sms-hook`, SQL) is kept; flip `phoneOtp` to bring it back.
 */
export const AUTH_METHODS = { google: true, phoneOtp: false, emailOtp: true } as const;

export const LIMITS = {
  /** One arrival alert per stop (gate) per 2 hours — VEN-6 */
  arrivalCooldownHours: 2,
  /** One evening deal alert per vendor per IST day — VEN-9 */
  dealsPerDay: 1,
  /** A buyer must follow for 3 days before rating — BUY-6 */
  ratingFollowDays: 3,
  /** Rating editable after 7 days — BUY-6 */
  ratingEditDays: 7,
  /** Review text limit — BUY-6 */
  reviewMaxChars: 300,
  priceMin: 1,
  priceMax: 999,
  /** Max saved societies per buyer — BUY-1 */
  maxSocieties: 3,
  /** GPS suggestion radius — VEN-6 */
  arrivalRadiusMeters: 300,
  /** A vendor counts as at the gate for this long after "arrived" without "left" */
  atGateHours: 3,
  /** Buyer home: a vendor who has not arrived this long after his window ends drops out of "Coming today" */
  expectedGraceMin: 60,
  otpResendSeconds: 30,
  /**
   * Email sign-in code length (TECH-01). Must equal the hosted project's Auth → Email → "Email OTP Length"
   * and supabase/config.toml `otp_length`; Supabase's default is 8, which the app cannot accept.
   */
  emailOtpLength: 6,
  otpMaxFailures: 5,
  otpBlockMinutes: 60,
  stockPhotoMaxBytes: 300 * 1024,
  /** Evening deals strip on buyer home after 17:00 IST — B-03 */
  eveningDealsFromHourIst: 17,
  /** Quiet hours for evening deals and rating alerts (not order updates) — NOT-3 */
  quietHoursStartIst: 21,
  quietHoursEndIst: 6,
  /** Ask the vendor before sending an arrival queued for more than 30 minutes */
  staleArrivalMinutes: 30,
  undoSeconds: 5,
  notificationsListDays: 7,
  pushBatchSize: 100,
  menuSearchThreshold: 12,
  vendorCodeLength: 8,
} as const;

export const PRICE_UNITS = ['kg', 'g500', 'g250', 'bunch', 'piece', 'pack', 'box'] as const;
export type PriceUnit = (typeof PRICE_UNITS)[number];

export const UNIT_LABELS: Record<PriceUnit, string> = {
  kg: 'kg',
  g500: '500 g',
  g250: '250 g',
  bunch: 'bunch',
  piece: 'piece',
  pack: 'pack',
  box: 'box',
};

export const REVIEW_TAGS = ['fresh', 'correct_weight', 'fair_price', 'polite', 'clean'] as const;
export type ReviewTag = (typeof REVIEW_TAGS)[number];
export const REVIEW_TAG_LABELS: Record<ReviewTag, string> = {
  fresh: 'Fresh',
  correct_weight: 'Correct weight',
  fair_price: 'Fair price',
  polite: 'Polite',
  clean: 'Clean',
};

export const REPORT_REASONS = ['wrong_weight', 'bad_quality', 'rude', 'fake_listing', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  wrong_weight: 'Wrong weight',
  bad_quality: 'Bad quality',
  rude: 'Rude behaviour',
  fake_listing: 'Fake listing',
  other: 'Other',
};

export const PILOT_AREAS = ['karve_nagar', 'sus_pashan'] as const;
export type PilotArea = (typeof PILOT_AREAS)[number];
export const PILOT_AREA_LABELS: Record<PilotArea, string> = {
  karve_nagar: 'Karve Nagar',
  sus_pashan: 'Sus–Pashan',
};


/** Unambiguous alphabet for vendor QR codes (no 0/O, 1/I/L) */
export const VENDOR_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

// Analytics events live in analytics.ts (APP_EVENTS, ANALYTICS_EVENTS, AnalyticsEvent).
