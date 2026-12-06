# Security Checklist (run for every new feature)

This is the standing security gate for Pheri / Sabzi. Run it before a feature branch is merged or deployed: you, Claude, or the `/security-check` skill (`.claude/skills/security-check/SKILL.md`).

How to use it:

1. Look at what the feature touches (the diff, the spec, the new tables, functions and screens).
2. Go through the **trigger** column in §2. A section applies if the feature does what its trigger says. Skip sections that don't apply, but list them as "N/A" in the result.
3. For each applicable section, run every check. Each check says what to look for and where it lives in this codebase.
4. Fix what fails, add a test for it (pgTAP for the database, Vitest/Jest/Deno for code), and re-run.
5. Write the result block from §4 into the PR description. **Any Critical or High failure means NO-GO.**
6. If a fix can't be done now, add it to `docs/audit/SECURITY_FIX_LIST.md` with severity and effort.

Severity guide: **Critical** means someone can take over accounts, read other users' private data or change money/orders that aren't theirs. **High** means the same, but it needs an unusual condition or a logged-in attacker. **Medium** means abuse, spam, cost or a partial leak. **Low** means defence in depth.

---

## 1. How this app is put together (trust boundaries)

- **Mobile app** (Expo) and **admin + vendor web** (Next.js, client-only) are untrusted. Anything they send can be forged. They hold only the public anon key.
- **Postgres** is the security boundary. Every table has RLS. Business rules live in `security definer` RPCs that check `auth.uid()`, `require_role()`, `vendor_active_id()` or `require_admin()`.
- **Edge functions** (`supabase/functions`) are the only place the service-role key exists. Each one is public on the internet unless it checks a JWT or a shared secret.
- **Supabase Auth** issues JWTs (phone OTP, email OTP, Google). Admins also need TOTP (`aal2`), checked in SQL by `admin_mfa_ok()`.
- **Storage** buckets: public (`vendor-photos`, `stock-photos`, `item-images`) and private (`pmc-docs`, `report-photos`). Paths are `<user_id>/<file>`.

---

## 2. Checks by category

| # | Category | Trigger: does the feature… |
|---|---|---|
| 2.1 | Access control, IDOR, RLS | add or change a table, view, RPC or storage policy |
| 2.2 | Privilege escalation, mass assignment | let users write rows, or touch roles/admin |
| 2.3 | Authentication, OTP, sessions | touch sign-in, sign-up, sign-out, tokens, account linking |
| 2.4 | OAuth / SSO | add a provider or change redirects |
| 2.5 | Money: prices, quantities, totals | involve prices, carts, orders, totals |
| 2.6 | Payments | take any online payment (memberships via Razorpay since 2026-12-05) |
| 2.7 | Coupons, rewards, referrals | give discounts, points, credits or referral bonuses |
| 2.8 | Input handling and injection | accept user text, build SQL or filters, render user content |
| 2.9 | XSS and web headers | add web pages or render user content on the web |
| 2.10 | File upload | accept files or images |
| 2.11 | Rate limits, spam, DoS | add anything a user or logged-out caller can call repeatedly |
| 2.12 | Edge functions, CORS, webhooks, SSRF | add or change an edge function, hook or outbound HTTP call |
| 2.13 | Secrets and environment variables | add a key, token or env var |
| 2.14 | Realtime / WebSockets | subscribe to Realtime channels or add a table to the publication |
| 2.15 | AI features and prompt injection | call an LLM or agent |
| 2.16 | Notifications and messaging | send pushes, SMS or email |
| 2.17 | Privacy and personal data | store or show phone, email, address, location |
| 2.18 | Dependencies | add or upgrade a package |
| 2.19 | Security misconfiguration | change `config.toml`, `app.json`, `next.config.ts`, CI or dashboards |
| 2.20 | Predictable tokens and IDs | create codes, links, invites or tokens |
| 2.21 | Analytics and error reporting | add a `track()` event, a Sentry report, or a new third-party telemetry SDK |

### 2.1 Access control, IDOR, RLS
- [ ] Every new table has `enable row level security` and explicit policies. There's no `using (true)` on anything private.
- [ ] Every new table does `revoke all … from anon` and grants `authenticated` only what it needs. Supabase grants ALL by default.
- [ ] Every `security definer` function that takes an id (`p_order_id`, `p_vendor_id`, …) filters by `auth.uid()` or calls `require_role` / `vendor_active_id` / `require_admin`. Run the scan in §3.1.
- [ ] Every new function does `revoke execute … from public, anon` and grants exactly the roles it needs (SEC-08 pattern).
- [ ] Views run as their owner and **bypass RLS**. A new view either filters by `auth.uid()` itself or has its grants revoked from `anon` and `authenticated`.
- [ ] Admin-only actions call `require_admin()` (or `require_admin(true)` for owner-only) on the server. Hiding a menu item is not enough.
- [ ] Storage policies pin paths to `(storage.foldername(name))[1] = auth.uid()::text`.
- [ ] pgTAP test: user A can't read or change user B's rows, and anon gets nothing.

### 2.2 Privilege escalation, mass assignment
- [ ] Writes from clients use **column-level grants** (`grant update (col1, col2)`), never whole-table update, on tables with sensitive columns (`role`, `status`, `admin_level`, `verified`, prices, totals, `*_id` owner columns).
- [ ] `role`, `admin_level`, vendor `status`, `approved` and `verified` flags can only change through an RPC with a role check (see `profiles_role_guard`, `set_role`).
- [ ] RPCs that take a JSON blob copy only known keys, never `jsonb_populate_record` straight into a table.
- [ ] Insert policies' `with check` pins the owner column to `auth.uid()`.

### 2.3 Authentication, OTP, sessions
- [ ] No OTP, token or password in an API response, log line or analytics event.
- [ ] OTP send and verify are rate-limited (Supabase `[auth.rate_limit]` plus the `otp_attempts` lockout). If you add a new code flow, add a lockout too.
- [ ] Error messages don't reveal whether an account exists ("Wrong email or password", never "email not found").
- [ ] Mobile tokens stay in `expo-secure-store` (`apps/mobile/src/lib/secureStorage.ts`). Never AsyncStorage.
- [ ] Sign-out calls `supabase.auth.signOut()` (global scope) and `runSignOutCleanup()` so the next user sees nothing.
- [ ] Nothing decides "who am I" or "am I admin" from data the client sends. Always use `auth.uid()` or the JWT on the server.
- [ ] New login methods respect "one phone = one account = one role".

### 2.4 OAuth / SSO
- [ ] `flowType: 'pkce'` on every Supabase client that does OAuth (mobile and web).
- [ ] Redirect URLs are exact, and also listed under Supabase → Auth → URL Configuration. No wildcards, no localhost in production.
- [ ] Post-login redirects (`?next=`) only accept same-site relative paths.

### 2.5 Money: prices, quantities, totals
- [ ] Prices and totals are **computed in Postgres** from the vendor's menu (`shop_menu`), never taken from the client. See `place_order`.
- [ ] Quantities are validated server-side (`order_qty_ok`): > 0, upper bound, correct step. No negatives, no `NaN`/`Infinity`.
- [ ] Table `check` constraints back up the RPC (`qty > 0`, `price between 1 and 999`, `total >= 0`).
- [ ] State changes (`placed → confirmed → delivered`) check the current status and owner, with `for update` against races.
- [ ] Idempotency: retried requests with the same `client_id` don't create duplicates.

### 2.6 Payments (memberships via Razorpay since 2026-12-05)
- [ ] Payment is confirmed only by a **server-side webhook with a verified signature** from the gateway (Razorpay, Stripe), never by the app saying "paid". A faster client "confirm" path is fine only if the server re-checks the signature **and** fetches the payment from the gateway (`payments-confirm`).
- [ ] The amount charged is computed on the server and compared with what the gateway reports.
- [ ] Webhooks are idempotent (dedupe on the gateway event id) and replay-safe (timestamp window). Razorpay signs no timestamp, so there: dedupe on `X-Razorpay-Event-Id` plus idempotent SQL (`activate_payment` per order).
- [ ] Hosted checkout pages accept only a well-formed gateway order id and return to one fixed app link (no open redirect); the CSP allows only the gateway's script and frame hosts.
- [ ] Gateway secret keys live only in edge function secrets.
- [ ] Refunds and payouts require admin and are logged in `admin_actions`.

### 2.7 Coupons, rewards, referrals (not in v1)
- [ ] Codes are random (≥ 10 chars from a CSPRNG), single-use or per-user-limited, enforced with a unique constraint.
- [ ] Discounts are applied on the server, capped, and can't push a total below 0.
- [ ] Redemption is atomic (`for update` / unique index), so parallel requests can't redeem twice.
- [ ] Referral rewards need a real action (first delivered order), not just sign-up, to stop fake-account farming.

### 2.8 Input handling and injection
- [ ] All input is validated with Zod in `packages/shared` on the client **and** in edge functions, and with checks in SQL.
- [ ] No string-built SQL. `execute format()` in plpgsql uses `%I` / `%L`, never `%s` with user input.
- [ ] No user input interpolated into PostgREST filters (`.or(\`name.ilike.${q}\`)`). Use `.ilike('name', \`%${q}%\`)` with escaping, or an RPC.
- [ ] Text has length limits (DB `check` plus Zod).
- [ ] Regexes on user input are simple and anchored, with no nested quantifiers like `(a+)+` (ReDoS).
- [ ] No deep-merge of user JSON into objects (prototype pollution). Parse with Zod, which drops unknown keys.
- [ ] No server-side templates built from user input (template injection).

### 2.9 XSS and web headers
- [ ] No `dangerouslySetInnerHTML`, `innerHTML` or `eval` with user content.
- [ ] User-supplied URLs used in `href` / `Linking.openURL` are checked to be `https:` or `tel:`, never `javascript:`.
- [ ] `apps/admin/next.config.ts` security headers (CSP, `frame-ancestors 'none'`, `nosniff`) still pass. Update the CSP `connect-src` / `img-src` if you add a new external host.

### 2.10 File upload
- [ ] The bucket has `file_size_limit` and `allowed_mime_types`. No SVG or HTML.
- [ ] The insert policy pins the folder to `auth.uid()` and caps files per user (`private.storage_folder_has_room`).
- [ ] New public buckets are added to the `storage-sweep` magic-byte check (`supabase/functions/storage-sweep`).
- [ ] Private files (documents, report photos) use a private bucket with signed URLs.

### 2.11 Rate limits, spam, DoS
- [ ] Anything `anon` can call has a limit (see `record_qr_scan`). Anything a signed-in user can create in bulk (reports, orders, reviews, follows) has a per-user cap in SQL.
- [ ] Lists and RPCs have a `limit` or a date window. No unbounded `jsonb_agg` over a growing table.
- [ ] Notifications respect the product caps (1 arrival alert per stop per 2h, 1 deal alert per vendor per day).

### 2.12 Edge functions, CORS, webhooks, SSRF
- [ ] Each function either has `verify_jwt = true` and checks the caller's role (`admin-invite`), or checks a shared secret with `safeEqual` (`notify`), or verifies a webhook signature (`send-sms-hook`). Public-by-design functions say so in a comment.
- [ ] Secrets fail closed: missing env means reject, not allow.
- [ ] CORS uses `corsFor(req)` from `_shared/http.ts` (allow-list from `ALLOWED_ORIGINS`). Never `*`.
- [ ] Webhooks check the signature in constant time and reject replays (`webhook_seen_once`).
- [ ] Outbound `fetch` only goes to fixed hosts (MSG91, Expo push). Never fetch a URL the user supplied (SSRF).
- [ ] Error responses return stable codes, never raw provider or GoTrue messages.

### 2.13 Secrets and environment variables
- [ ] No secrets in git: `.env`, keystores, `google-services.json`, service-role key. Run the grep in §3.3.
- [ ] Only public values use `EXPO_PUBLIC_` / `NEXT_PUBLIC_` (Supabase URL, anon key, PostHog public key, base URL).
- [ ] New secrets are documented in `.env.example` (name only) and in `docs/HANDOFF.md` (where to set them).

### 2.14 Realtime / WebSockets
- [ ] A table added to `supabase_realtime` has an RLS select policy that limits rows to the right users. Realtime respects RLS for `postgres_changes`.
- [ ] Broadcast/presence channels with private data use private channels with Realtime authorization.

### 2.15 AI features and prompt injection (not in v1)
- [ ] The LLM key lives only in an edge function. The app never calls the model directly.
- [ ] User content and fetched content are passed as data, clearly delimited, never as instructions. Tool calls the model makes are re-checked against the user's own permissions on the server.
- [ ] Model output is treated as untrusted: validated with Zod before it is used, escaped before it is rendered, never executed.
- [ ] Per-user rate limits and spend caps.
- [ ] No personal data (phone, address) sent to the model unless needed, and it's mentioned in the privacy policy.

### 2.16 Notifications and messaging
- [ ] Recipients are chosen on the server (`notify_context`), never from a list the client sends.
- [ ] Message text containing user content (vendor names, notes) is length-limited.
- [ ] SMS/email sends are rate-limited per number/address and per IP.

### 2.17 Privacy and personal data
- [ ] Phone numbers: never readable by another user (CLAUDE.md §6). Admin lists show masked numbers; full numbers only on the record page.
- [ ] Location is read only on "I've arrived", never in the background.
- [ ] Account delete removes or anonymises the new data too (see `account_delete_storage`).
- [ ] No personal data in PostHog events or logs (mask like `••••1234`).

### 2.18 Dependencies
- [ ] A new dependency has a reason in the PR and is maintained (recent release, reasonable downloads).
- [ ] `pnpm audit --prod --audit-level=high` is clean, or each finding is explained (CI runs it).
- [ ] Prefer what Expo/Supabase already ship.

### 2.19 Security misconfiguration
- [ ] `supabase/config.toml` changes are also made on hosted, and listed in the PR as an owner action.
- [ ] `app.json`: `allowBackup: false`, no cleartext traffic, no debug flags in release.
- [ ] Admin MFA stays enforced (`admin_require_mfa = true`).
- [ ] `seed.sql` is never run on hosted, and no default credentials exist there.

### 2.20 Predictable tokens and IDs
- [ ] Anything that grants access (invite links, share tokens, codes) uses `gen_random_uuid()` or `gen_random_bytes()`, never `random()` or sequential ids.
- [ ] Public short codes (order numbers, vendor codes) never grant access on their own.

### 2.21 Analytics and error reporting
- [ ] New events are in the catalogue (`packages/shared/src/analytics.ts`) and `docs/ANALYTICS.md`; properties are ids, counts, flags and short codes. Nothing a person typed (except the capped search query), no phone, name, email, address, note or exact location.
- [ ] Events go through `track()` (which runs `sanitizeEventProps`); never call the PostHog SDK directly.
- [ ] People are identified only by their account uuid; analytics is reset on sign-out.
- [ ] Sentry reports go through the scrubbers (`beforeSend` / `scrubSensitiveText`); `extra` holds safe context only; no request bodies, headers or cookies; `sendDefaultPii` stays false; no screenshots or session replay.
- [ ] Only the public PostHog key and Sentry DSN are in client env (`EXPO_PUBLIC_` / `NEXT_PUBLIC_`); `SENTRY_AUTH_TOKEN` is build-time only (EAS secret / hosting env).
- [ ] A new telemetry host is added to the web CSP only when its key is set.

---

## 3. Handy commands

### 3.1 Find `security definer` functions without an auth check
```bash
python - <<'EOF'
import re,glob,os
fns={}
for f in sorted(glob.glob('supabase/migrations/*.sql')):
    s=open(f,encoding='utf8').read()
    for m in re.finditer(r'create or replace function (public\.\w+)\((.*?)\)\s*returns(.*?)\$\$(.*?)\$\$',s,re.S|re.I):
        fns[m.group(1)]=(os.path.basename(f),m.group(3),m.group(4))
for n,(f,ret,body) in sorted(fns.items()):
    if 'security definer' in ret.lower() and not re.search(r'auth\.uid\(\)|require_role|require_admin|vendor_active_id|is_admin\(\)|is_owner\(\)',body):
        print(n,'|',f)
EOF
```
Every name it prints must be either internal (execute revoked from `anon`/`authenticated`) or intentionally public (QR cards, menus of verified vendors).

### 3.2 Tables without RLS
```bash
python - <<'EOF'
import re,glob
s=''.join(open(f,encoding='utf8').read() for f in sorted(glob.glob('supabase/migrations/*.sql')))
t=set(re.findall(r'create table (?:if not exists )?(public\.\w+)',s,re.I)); r=set(re.findall(r'alter table (public\.\w+) enable row level security',s,re.I))
print(sorted(t-r) or 'all public tables have RLS')
EOF
```

### 3.3 Secrets in git
```bash
git ls-files | grep -iE "\.env$|\.env\.|google-services|keystore|\.jks|\.p12|credentials"   # only .env.example is OK
git grep -nIE "sk_live|eyJhbGciOi[A-Za-z0-9_-]{40,}|AIza[0-9A-Za-z_-]{30,}|whsec_[A-Za-z0-9+/=]{20,}" -- ':!pnpm-lock.yaml'
```
(The `supabase-demo` anon JWT in `packages/integration` is Supabase's public local key and is fine.)

### 3.4 Dependencies
```bash
pnpm audit --prod --audit-level=high
```

### 3.5 Database tests
```bash
npx supabase db reset && npx supabase test db
```

---

## 4. Result block for the PR

```
### Security check
Feature: <name>
Applicable: 2.1, 2.5, 2.11, …
N/A: 2.6 (no payments), 2.15 (no AI), …
Findings: <ID, severity, one line, fixed / added to SECURITY_FIX_LIST.md>
Tests added: <files>
Owner actions (dashboard/secrets): <list or none>
Verdict: GO / NO-GO
```
