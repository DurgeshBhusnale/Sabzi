# Open questions

Claude adds questions here when something is unclear, notes the default it chose, and keeps working. The owner answers inline.

| Date | Question | Default taken | Answer |
| --- | --- | --- | --- |
| 2026-11-05 | Final app name and brand? | "Sabzi" placeholder, kept in one constant `APP_NAME` | **Pheri** (8 Nov; may change later). Applied to `APP_NAME`, app name, app id `in.anchorlit.pheri`, scheme `pheri://`. |
| 2026-11-05 | Public domain for QR links? | `https://sabzi.example/v/<code>` from one constant `PUBLIC_BASE_URL` | Testing phase uses a subdomain (8 Nov). Base URL now comes from `EXPO_PUBLIC_BASE_URL` / `NEXT_PUBLIC_BASE_URL`. **`https://pheri.anchorlit.in`** (8 Nov), now the default `PUBLIC_BASE_URL`. |
| 2026-11-05 | GitHub refuses every write from this cloud session (git push, REST and the GitHub MCP all return 403 "Resource not accessible by integration"). The Claude GitHub App needs write access to `DurgeshBhusnale/Sabzi` (reconnect at https://claude.ai/connect-github or install the app). | Kept building all milestones as local commits on `claude/adoring-johnson-tu32pu`, retrying the push at each milestone. If the session ends before a push succeeds, the work stays in this container only. | Resolved: owner connected GitHub; all milestones merged in #1 (CI green). |
| 2026-11-05 | Supabase Auth's own `/verify` endpoint can still be called directly, bypassing the 5-failure counter in `otp-verify`. | Accepted for the pilot: Supabase rate-limits verifications per IP (`token_verifications`), OTPs expire, and blocked numbers get no new codes. A stricter fix needs a GoTrue change or a proxy in front of Auth. | |
| 2026-11-05 | Edge functions could not boot inside this cloud session (the edge runtime container cannot reach npm through the session proxy). | Edge function logic is covered by Deno unit tests with injected dependencies; CI and a normal laptop run them for real. | |
| 2026-11-08 | Mobile numbers are collected without SMS verification while phone OTP is off. Should two accounts be allowed to enter the same number? | Allowed (no uniqueness), because an unverified number could block its real owner. "One phone = one account" returns when OTP is turned back on (OTP numbers are unique in Supabase Auth). | |
| 2026-11-08 | Google users who later get phone OTP: link the verified phone to the same account or keep them separate? | Not built yet. Plan: sign in with Google, then verify the number with an OTP from the profile (Supabase `updateUser({ phone })`), which marks `profile_phones.verified`. | |
| 2026-11-08 | Should the vendor "Call" button use an unverified number? | Yes, when the vendor turns on "Buyers can call me" — he typed it himself in profile building and can change it in Profile. The field team checks it during verification. | |
| 2026-11-08 | Email OTP login (S-05) is also hidden — Google sign-in covers email users. Keep it off? | Off (`AUTH_METHODS.emailOtp = false`); the screen and API are kept. | Owner asked for email sign-in/sign-up next to Google (8 Nov): turned on, as a 6-digit code (no password). |
| 2026-11-08 | Email sign-in: password or one-time code? | 6-digit code by email for both sign-in and sign-up (no password to forget or reset; matches the S-05 design). Needs custom SMTP in production. Ask if you prefer passwords. | |
| 2026-11-08 | Same person signs in with Google once and with the same email by code another time: one account or two? | One account — Supabase links identities with the same verified email automatically. | |
| 2026-11-08 | Support email and phone are still placeholders (`help@sabzi.example`, `+912000000000`). | Kept until you share real ones (e.g. an `@anchorlit.in` address). | |
| 2026-11-08 | App id changed to `in.anchorlit.pheri` (was `in.sabzi.app`). If the brand changes again after the first Play Store upload, the id cannot change — only the display name. | Chosen now because nothing is published yet. | |

## 2026-11-11 — Pheri v4 redesign

1. The v4 "Not in spec – for review" file has: lock-screen and expanded push notifications, an in-app banner, a restyled A6 QR sticker and A4 society poster, and a "Tell us your vendor's name" form. Which should be built? (Not built; the existing sticker/poster PDFs and the waitlist form stay.)
2. Buyer and vendor design files download only up to B-09 and V-12 (256 KB limit). B-10–B-16 and V-13–V-16 were restyled with the shared v4 components — please check them against the full frames in Claude Design.
3. The website contact details are placeholders (`help@sabzi.example`, `+91 20000 00000` in `packages/shared/src/constants.ts`). Real email and WhatsApp number?
4. Should website messages be stored (new table + admin inbox) rather than sent by email?
5. "Find your society" on the website goes to the Play Store listing. Change once the app is public?


## 2026-11-29 — Owner answers (buyer shop revamp session)

| Question | Answer |
| --- | --- |
| Pilot societies | None chosen yet. Everything in the database is test data used by 2–3 internal testers; the owner will say when the pilot starts. |
| Who signs society committee agreements | Business matter, not needed for development now. |
| Rate without following for 3 days? | No. Keep the 3-day rule. |
| v4 "Not in spec" designs (push mock-ups, sticker, vendor-name form) | Undecided; not built. |
| Support email | `tusharbusnaye@gmail.com` (now `SUPPORT_EMAIL`). |
| Support WhatsApp | The number given (85518740001) has 11 digits; an Indian mobile number has 10. **Open:** please confirm. `SUPPORT_PHONE` is still the placeholder. |
| Website contact form: store messages or email them? | Default: email (no admin inbox). |


## 2026-11-29 — Vendor catalogue and admin pages

**Answered by the owner (2026-11-29):** 1 — remove both sprouts from Pheri's list (done); 2 — yes, admins see the full number (done); 3 — the simpler rule is fine; 4 — block today's visits only (done).

1. **Sprouts on Pheri's list.** You said Pheri's list is vegetables and fruits for now, but the shop revamp added "Moong sprouts" and "Mixed sprouts" as master (daily) items, and Sunita sells them from her daily menu in the test data. Keep them, or retire them so sprouts are only vendors' own products? (Kept for now.)
2. **Buyer phone numbers in admin.** Buyer pages show a masked number only, like the vendor list. Should owners be able to see a buyer's full number for disputes? (Default: no.)
3. **Editing a live product.** A new name, photo or description takes the product off sale until the team approves it again. Zomato instead keeps the old version live until the new one is approved. Is the simpler rule fine for the pilot? (Default: yes.)
4. **"Not taking orders today"** blocks orders for every visit, including tomorrow's, until midnight. Should it block only today's visits? (Default: all, the safer reading of "today".)


## 2026-12-05 — Membership and Razorpay payments

Membership is built but **off**. Nothing changes for users until these are answered and you switch it on in Settings → Membership.

1. **Prices and perks.** Plans are placeholders: ₹99 / 30 days for buyers and vendors, incl. GST. What should each cost, for how long, and what perks should the sheet list?
2. **GST.** Are you GST-registered? If yes, members may need a GST invoice (with your GSTIN) instead of the plain receipt we show. (Default: plain receipt, price includes GST.)
3. **Terms.** The terms page now mentions memberships and a new refund policy page exists. Should existing users accept the terms again when membership goes live? (Default: no; the terms version is unchanged.)
4. **Google Play.** Memberships unlock a physical-goods marketplace (ordering vegetables, a vendor publishing a menu), which Play's payments policy normally exempts from Play Billing. Please confirm with a Play policy review before release. Fallback if Play objects: vendors pay on the web portal only.
5. **For-vendors page.** It doesn't show the membership price yet (the price is a placeholder). Razorpay's KYC review may want prices on the site; add them when they're final.
