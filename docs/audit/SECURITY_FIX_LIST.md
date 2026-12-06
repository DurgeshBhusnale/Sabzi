# Security Fix List

Things that need fixing, found in the security review that started 2026-12-05. Fixes landed on branch `fix/security-audit-2026-12` (2026-12-05); see each Status.
Each item: what's wrong, where, the fix, severity (Critical / High / Medium / Low) and effort (S < 1h, M = half a day, L = a day or more).
Status is `Pending` unless noted. Items marked **Unverified** can only be checked in the hosted Supabase or Vercel dashboard.

**Totals:** 0 Critical · 0 High · 4 Medium · 11 Low, plus 5 hosted-dashboard checks.
No Critical or High issue was found in the code. Prices, quantities and order ownership are enforced in Postgres, every table has RLS, and no secrets are committed.

---

## A. Authentication and OTP

| ID | Issue | Severity | Effort | Status |
|---|---|---|---|---|
| AUTH-01 | Phone OTP lockout can be bypassed | Medium | S (dashboard) + S (app) | Skipped (owner: needs SMS provider) |
| AUTH-02 | Email OTP has no per-account lockout | Low | covered by AUTH-01 | Fixed (expiry 300 s; CAPTCHA skipped with AUTH-01) |
| AUTH-03 | Weak admin password policy | Low | S | Fixed (config; mirror on hosted) |
| AUTH-04 | Password change doesn't need a recent sign-in | Low | S | Fixed (config; mirror on hosted) |
| AUTH-05 | Google sign-in users' phone number is never verified or unique | Medium | M | Skipped (owner: needs SMS provider) |

### AUTH-01: Phone OTP lockout can be bypassed
- **Where:** [supabase/functions/otp-verify/handler.ts](../../supabase/functions/otp-verify/handler.ts), [apps/mobile/src/features/auth/api.ts:67](../../apps/mobile/src/features/auth/api.ts#L67)
- **Problem:** The "block for 1 hour after 5 wrong codes" rule lives only in the `otp-verify` edge function. Supabase's own `POST /auth/v1/verify` is public with the anon key (which ships in the app), so an attacker can call it directly and skip the lockout. What's left is Supabase's per-IP limit (30 checks per 5 min) and the code's expiry. Phone OTP is off in production today, so this matters once SMS goes live.
- **Fix:** Turn on CAPTCHA (Cloudflare Turnstile) under Auth → Attack Protection and send the captcha token from the app on sign-in. Keep SMS OTP expiry ≤ 5 min. Leave the edge-function lockout in place for UX.

### AUTH-02: Email OTP has no per-account lockout
- **Where:** [apps/mobile/src/features/auth/api.ts:109](../../apps/mobile/src/features/auth/api.ts#L109), [apps/admin/lib/vendor/api.ts:49](../../apps/admin/lib/vendor/api.ts#L49)
- **Problem:** Email codes are verified straight against Supabase, with only the per-IP limit. Someone rotating IPs can keep guessing within the 10-minute window.
- **Fix:** Same CAPTCHA as AUTH-01. Optionally cut email OTP expiry from 600s to 300s.

### AUTH-03: Weak admin password policy
- **Where:** [supabase/config.toml:176-180](../../supabase/config.toml#L176) and the hosted dashboard
- **Problem:** `minimum_password_length = 6`, `password_requirements = ""`, and there's no per-account lockout on admin login. TOTP is required on the server, so a password alone gets no data, but it's still the first factor.
- **Fix:** Minimum 12 and `lower_upper_letters_digits` in `config.toml` and the dashboard. Turn on leaked-password protection (Pro plan). CAPTCHA from AUTH-01 also covers admin login.

### AUTH-04: Password change doesn't need a recent sign-in
- **Where:** [supabase/config.toml:230](../../supabase/config.toml#L230)
- **Problem:** `secure_password_change = false`. A stolen admin session could change the password without signing in again. Only affects admins (buyers and vendors don't have passwords).
- **Fix:** Set it to `true` locally and on hosted.

### AUTH-05: Google sign-in users' phone number is never verified or unique
- **Where:** [supabase/migrations/20261108000100_google_signin.sql:25-43](../../supabase/migrations/20261108000100_google_signin.sql#L25) (`set_my_phone`, `complete_profile_with_phone`, table `profile_phones`)
- **Problem:** A user who signs in with Google or email types a mobile number, and it's saved with `verified = false`. Nothing ever verifies it, and nothing stops two accounts using the same number. That breaks the "one phone number = one account" rule (CLAUDE.md §7), lets someone put a stranger's number on their account, and admins see and call that number from the Buyer and Vendor pages (`admin_buyer`, `admin_vendor`).
- **Fix:** Verify the number with an SMS OTP (`auth.updateUser({ phone })` and then `verifyOtp` with `type: 'phone_change'`) before saving it, or at least add a unique index on `profile_phones.phone` and show "unverified" next to it in admin. Needs phone SMS to be live (MSG91), so it may stay Partial until then.

---

## B. Sessions, tokens and OAuth

| ID | Issue | Severity | Effort | Status |
|---|---|---|---|---|
| SESS-01 | Admin/vendor web session in `localStorage`, no CSP | Medium | M | Fixed |
| SESS-02 | Web Google sign-in uses the implicit flow | Low | S | Fixed |

### SESS-01: Admin and vendor web session in `localStorage`, no CSP
- **Where:** [apps/admin/lib/supabase.ts:13](../../apps/admin/lib/supabase.ts#L13), [apps/admin/next.config.ts](../../apps/admin/next.config.ts)
- **Problem:** supabase-js stores the access and refresh tokens in `localStorage` by default, so any XSS on the admin site can read them. `next.config.ts` sends no `Content-Security-Policy` or other security headers. No XSS sink was found today (no `dangerouslySetInnerHTML`), so this is defence in depth.
- **Fix:** Add `headers()` in `next.config.ts`: a strict CSP (`default-src 'self'`; `connect-src` the Supabase URL; `frame-ancestors 'none'`), plus `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` and `Permissions-Policy`. A larger, optional change: move to `@supabase/ssr` with httpOnly cookies.

### SESS-02: Web Google sign-in uses the implicit flow
- **Where:** [apps/admin/lib/supabase.ts:13](../../apps/admin/lib/supabase.ts#L13), [apps/admin/lib/vendor/api.ts:41](../../apps/admin/lib/vendor/api.ts#L41)
- **Problem:** The web client doesn't set `flowType`, so vendor Google sign-in on the web returns tokens in the URL fragment (browser history, extensions). The mobile app already uses PKCE.
- **Fix:** Add `flowType: 'pkce'` and handle the `?code=` exchange on the callback page.

---

## C. Edge functions and web configuration

| ID | Issue | Severity | Effort | Status |
|---|---|---|---|---|
| CONF-01 | Edge functions allow CORS from any origin | Low | S | Fixed (set `ALLOWED_ORIGINS` on hosted) |
| CONF-02 | SMS hook signature check isn't constant-time and allows replays | Low | S | Fixed |

### CONF-01: Edge functions allow CORS from any origin
- **Where:** [supabase/functions/_shared/http.ts:1-5](../../supabase/functions/_shared/http.ts#L1)
- **Problem:** Every function sends `Access-Control-Allow-Origin: *`. Auth is a Bearer token, not cookies, so a foreign site can't act as a signed-in user by itself. Still, `admin-invite` should only be callable from the admin site, and the mobile app doesn't need CORS at all.
- **Fix:** Read an allowed-origins list from an env var (the admin domain plus localhost for dev) and echo the request origin only when it matches. Keep `*` off.

### CONF-02: SMS hook signature check isn't constant-time and allows replays
- **Where:** [supabase/functions/_shared/webhook.ts:41-52](../../supabase/functions/_shared/webhook.ts#L41)
- **Problem:** The signature is compared with `===` instead of the existing `safeEqual` helper. A captured hook request can also be replayed within the 5-minute window to send the same SMS again (costs money, annoys the user). Only matters once SMS is live.
- **Fix:** Use `safeEqual` for the comparison. Store seen `webhook-id` values for 5 minutes (a small table or KV) and reject repeats.

---

## D. Abuse, spam and rate limits

| ID | Issue | Severity | Effort | Status |
|---|---|---|---|---|
| ABUSE-01 | Logged-out callers can insert unlimited QR scan rows | Medium | S | Fixed |
| ABUSE-02 | No limit on reports a user can file | Low | S | Fixed |
| ABUSE-03 | No per-vendor cap on uploaded files | Low | M | Fixed (30/day, 1000 total per bucket) |

### ABUSE-01: Logged-out callers can insert unlimited QR scan rows
- **Where:** [supabase/migrations/20261105001200_qr.sql:46-54](../../supabase/migrations/20261105001200_qr.sql#L46)
- **Problem:** `record_qr_scan` is granted to `anon`, which means anyone holding the public anon key. It inserts a row on every call with no limit. A simple loop can bloat `qr_scans` without bound and fake a vendor's QR metrics on the admin dashboard.
- **Fix:** Rate-limit inside the function: skip the insert if the same vendor and source already got a scan from this caller in the last N seconds (hash of the `x-forwarded-for` IP from `request.headers`). Also cap total rows per vendor per day. Optional: count unique visitors instead of raw hits.

### ABUSE-02: No limit on reports a user can file
- **Where:** [supabase/migrations/20261105000200_rls.sql:197](../../supabase/migrations/20261105000200_rls.sql#L197) (`reports_insert`), [20261129000400_orders.sql:226](../../supabase/migrations/20261129000400_orders.sql#L226)
- **Problem:** Any signed-in user can insert unlimited `reports` rows about any vendor straight through the table API. One account can flood the admin queue or harass a vendor.
- **Fix:** Move inserts behind an RPC (or add a `before insert` trigger) that allows, for example, 1 open report per reporter per vendor and 10 per day, and checks the text length. Revoke direct `insert` on `reports` from `authenticated`.

### ABUSE-03: No per-vendor cap on uploaded files
- **Where:** [supabase/migrations/20261105000400_storage_settings.sql:15-24](../../supabase/migrations/20261105000400_storage_settings.sql#L15), [20261130003100_vendor_admin_catalog.sql:8-12](../../supabase/migrations/20261130003100_vendor_admin_catalog.sql#L8)
- **Problem:** Size per file is capped (300 KB to 5 MB), but the number of files a vendor can upload into their own folder isn't. A vendor account could fill storage and run up cost.
- **Fix:** A `before insert` trigger on `storage.objects` that refuses more than N objects per user folder per bucket (for example 50 in `item-images`, 10 in the others). Also clean up orphaned files that no row points at.

---

## E. File uploads

| ID | Issue | Severity | Effort | Status |
|---|---|---|---|---|
| UPLOAD-01 | File type check trusts the client's Content-Type | Low | M | Fixed (`storage-sweep`, every 10 min) |

### UPLOAD-01: File type check trusts the client's Content-Type
- **Where:** bucket `allowed_mime_types` in [20261105000400_storage_settings.sql:3-9](../../supabase/migrations/20261105000400_storage_settings.sql#L3); uploads in [apps/mobile/src/lib/storage.ts:12](../../apps/mobile/src/lib/storage.ts#L12)
- **Problem:** Supabase Storage checks the `Content-Type` the uploader sends, not the file's actual bytes. Someone calling the API directly can upload any file labelled `image/jpeg` into a public bucket (`vendor-photos`, `item-images`), which is then served from your Supabase domain. It's served with that image type, so browsers won't run it as HTML, but the bucket can still host arbitrary files.
- **Fix:** Run a check after upload (storage webhook or edge function) that reads the first bytes (JPEG `FF D8 FF`, PNG `89 50 4E 47`, WebP `RIFF....WEBP`) and deletes anything else. Or route uploads through an edge function that re-encodes the image.

---

## F. Dependencies

| ID | Issue | Severity | Effort | Status |
|---|---|---|---|---|
| DEP-01 | 16 known advisories in build and test tooling | Low | S | Fixed (critical/high); 6 moderate left in Jest tooling |

### DEP-01: 16 known advisories in build and test tooling
- **Where:** `pnpm-lock.yaml` (`pnpm audit --prod`, 2026-12-05: 1 critical, 4 high, 10 moderate, 1 low)
- **Problem:** `cross-spawn@7.0.6` (critical/high, command injection on Windows), `ws@7.5.13` and `ws@8.22.1` (high, memory DoS), plus `glob`, `minimatch`, `terser` and `node-forge` (moderate/low). All of them come in through Expo CLI, Metro and Jest. None ship inside the APK or the admin site, so the risk is to dev machines and CI only.
- **Fix:** Add `pnpm.overrides` in the root `package.json` for `cross-spawn >=7.1.1`, `ws` (`>=7.5.14` on 7.x, `>=8.23.0` on 8.x), `glob >=14.0.6`, `minimatch >=11.0.8`, `terser >=5.51.3` and `node-forge >=1.4.4`. Then run `pnpm install && pnpm verify`. Add `pnpm audit --prod --audit-level=high` to CI.

---

## G. Membership payments (2026-12-05)

| ID | Issue | Severity | Effort | Status |
|---|---|---|---|---|
| PAY-01 | Membership settings and plan price changes are not in `admin_actions` (that table needs a subject user). Only `app_settings.updated_at` shows when; not who. Fix: a small `admin_settings_log` table written by `admin_set_membership_settings` and `admin_set_plan`. Grants and cancels are logged. | Low | S | Pending |

## Z. Check on the hosted dashboards (Unverified)

These can't be seen from the code. Each one is a quick check; fix it if the answer is wrong.

| ID | Check | Severity if wrong | Effort | Status |
|---|---|---|---|---|
| HOST-01 | `select value from private.settings where key='admin_require_mfa'` returns `true`, and Auth → MFA → TOTP is on | High | S | Unverified |
| HOST-02 | Auth → Phone has no test OTP numbers; SMS OTP expiry ≤ 5 min | High | S | Unverified |
| HOST-03 | Auth → URL Configuration: no localhost or wildcard redirect URLs | Medium | S | Unverified |
| HOST-04 | The seed admin `admin@sabzi.example` doesn't exist in production users | High | S | Unverified |
| HOST-05 | Owner actions still open in [TECH_SECURITY_AUDIT.md §0](TECH_SECURITY_AUDIT.md) are done (hardened edge functions deployed, `NOTIFY_SECRET` set in both places, migrations pushed) | High | S | Unverified |
