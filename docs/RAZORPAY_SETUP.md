# Razorpay setup: from a new account to live payments

The code is done (PR #45). This guide covers everything outside the code, in order.
Steps marked **(Claude can do)** are ones Claude can run for you once you name the Supabase project.

**Never** paste the Key Secret or the webhook secret into a chat, a commit or a screenshot. The **Key ID** (`rzp_test_…`) is public and safe to share.

---

## Part A — Razorpay account (10 minutes)

1. Go to **dashboard.razorpay.com** and **Sign up** with your email and mobile number. Verify both with the codes they send.
2. When it asks about your business, fill in what you can. You can skip KYC for now: **Test mode works without KYC**.
3. At the top of the dashboard, make sure the switch says **Test Mode**. Everything in Parts A–F happens in test mode. No real money moves.

## Part B — Test API keys (2 minutes)

1. Dashboard → **Account & Settings** → **API Keys** → **Generate Test Key**.
2. You get two values:
   - **Key ID**, like `rzp_test_AbCdEf123456`. This one is public.
   - **Key Secret**, which is shown **once** only. Click **Download** and keep the file somewhere safe, like a password manager.
3. Make up a **webhook secret**: any long random string, for example 32+ letters and digits from a password generator. Save it next to the key secret.

## Part C — Merge the code and update the database (Claude can do)

1. Review and merge **PR #45** on GitHub.
2. Push the 4 new migrations to your Supabase project:
   ```bash
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push
   ```
   This adds the membership tables. Everything starts **off**, so users notice nothing.

## Part D — Put the secrets in Supabase (you do this; 3 minutes)

1. Supabase dashboard → your project → **Edge Functions** → **Secrets** (sometimes under *Manage secrets*).
2. Add these three:

   | Name | Value |
   |---|---|
   | `RAZORPAY_KEY_ID` | the Key ID from Part B |
   | `RAZORPAY_KEY_SECRET` | the Key Secret from Part B |
   | `RAZORPAY_WEBHOOK_SECRET` | the random string from Part B, step 3 |

3. Check that `ALLOWED_ORIGINS` exists and includes your website, for example `https://pheri.anchorlit.in`. Without it, the vendor web portal can't start a payment.

## Part E — Deploy the payment functions (Claude can do)

```bash
npx supabase functions deploy payments-create-order payments-confirm notify --project-ref <ref>
npx supabase functions deploy razorpay-webhook --no-verify-jwt --project-ref <ref>
```
The webhook needs `--no-verify-jwt` because Razorpay calls it, not a logged-in user. It checks Razorpay's signature instead.

## Part F — Connect the webhook in Razorpay (3 minutes)

1. Razorpay dashboard (still **Test Mode**) → **Account & Settings** → **Webhooks** → **Add New Webhook**.
2. Fill in:
   - **Webhook URL:** `https://<your-project-ref>.supabase.co/functions/v1/razorpay-webhook`
   - **Secret:** the same `RAZORPAY_WEBHOOK_SECRET` as in Part D
   - **Alert email:** your email
   - **Active events:** tick `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`
3. Save.
4. **Account & Settings → Payment Capture**: set it to **Automatic**. New accounts usually already are.

## Part G — Website setting (5 minutes)

On the host that runs `apps/admin` (for example Vercel), go to Project → Settings → Environment Variables:

1. Add `NEXT_PUBLIC_RAZORPAY_KEY_ID` = your **test Key ID**. It must be the same key as in Part D.
2. **Redeploy** the site. `NEXT_PUBLIC_` values are read at build time.
3. Check it: open `https://<your-site>/pay?order=order_ABCDEFGHIJKLMN`. You should see a payment page or a "link isn't valid" message, not "Payments aren't set up yet".

## Part H — New app build

The membership screens are new code, so testers need a new build:

1. Make sure `EXPO_PUBLIC_BASE_URL` in EAS points at the same website as Part G. The app opens `<that site>/pay` to take payment.
2. `eas build --profile preview --platform android`, then install the APK on a test phone.

## Part I — Switch it on in Admin (5 minutes)

Admin panel → **Settings → Membership** (owner account):

1. **Plans:** set the name, price (₹, incl. GST), days and perks for the **Buyer plan** and the **Vendor plan**. Tick *On sale*. Save each.
2. Turn **Online payment** on. Save.
3. Leave **Membership required** off for now. People can then buy, but nobody is blocked yet.

## Part J — Test everything (30 minutes)

Use the test phone and test accounts. Razorpay test mode accepts these **UPI IDs**:

- `success@razorpay` succeeds.
- `failure@razorpay` fails.

Test cards are listed on Razorpay's "Test card details" docs page.

| # | Do this | You should see |
|---|---|---|
| 1 | Buyer app → Profile → **Membership** → **Become a member** → **Pay** → UPI `success@razorpay` | Back in the app: **"Member until <date>"**. Admin → **Payments** shows it as Paid. |
| 2 | Pay again with `failure@razorpay` | "Payment didn't go through…"; no new membership |
| 3 | Start paying, then close the payment page with the back button | "Payment not completed"; nothing charged |
| 4 | Pay with `success@razorpay`, but close the page the moment it says success | The app still turns into Member within a few seconds (via the webhook) |
| 5 | Razorpay → **Webhooks** → your webhook → recent deliveries | Every event answered **200** |
| 6 | Admin → **Settings → Membership** → turn **Membership required → Buyer** on. Use a buyer who isn't a member and tap **Place order**. | The membership sheet opens. After paying, the same order is placed. |
| 7 | Same for a vendor: **Required → Vendor** on, then **Publish** with a non-member vendor | The sheet opens; after paying, the menu publishes |
| 8 | Vendor web portal → **Membership** → **Pay** | It works the same in the browser |
| 9 | Razorpay → **Transactions → Payments** → open a test payment → **Refund** (full) | Admin → Payments shows Refunded, and that membership is cancelled |
| 10 | Admin → a buyer's page → **Give days** (with a note) | The membership is extended, and it shows in that buyer's history |

When the tests pass, turn **Membership required** back off until launch, unless you want it on in the pilot.

## Part K — Go live (real money)

1. **Decide prices** and answer the membership questions in `docs/QUESTIONS.md` (GST, Play policy).
2. **Website ready for KYC.** Razorpay checks that your site has:
   - Terms (`/terms`, done)
   - Refund policy (`/refund-policy`, done)
   - Contact page (`/contact`)
   - Privacy policy (`/privacy`)
   - Prices for what you sell. Add the membership price to the site.
3. **Razorpay KYC:** Dashboard → **Activate account**. Typical documents:
   - PAN
   - bank account (cancelled cheque or statement)
   - business proof (GST certificate, or Udyam or shop licence; a sole proprietor can often use PAN + bank)
   - address proof

   Approval usually takes a few working days.
4. After approval, switch the dashboard to **Live Mode** and generate **Live API keys** (`rzp_live_…`).
5. In **Live Mode → Webhooks**, add the **same webhook again**: same URL, same 4 events. Use a new webhook secret if you like. Test and live webhooks are separate.
6. Replace the values everywhere:
   - Supabase secrets: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (live values)
   - Website: `NEXT_PUBLIC_RAZORPAY_KEY_ID` = live Key ID, then **redeploy**

   The two Key IDs must always match.
7. Make one real ₹1–₹10 payment yourself (set a plan to that price for a few minutes), check that it works, then refund it from Razorpay.
8. Set the real prices. Turn on **Membership required** for buyers and/or vendors when you're ready to announce it.
9. **Google Play:** before publishing the app with payments, check the Play payments policy. Memberships unlock buying vegetables, which is normally exempt from Play Billing. If Play objects, vendors can pay on the web portal instead.

## Part L — Later: auto-renew (optional)

When you want monthly auto-renewal instead of a pass:

1. Ask Razorpay to enable **Subscriptions**.
2. Ask Claude to add it. The database already has room for it (`source 'autopay'`, `razorpay_plan_id`), so existing members aren't affected.

---

### Quick reference

| What | Where |
|---|---|
| Key ID + Key Secret | Supabase → Edge Functions → Secrets |
| Webhook secret | Supabase secrets **and** Razorpay → Webhooks (same value) |
| Key ID for the website | Hosting env var `NEXT_PUBLIC_RAZORPAY_KEY_ID` (redeploy after changing) |
| Webhook URL | `https://<ref>.supabase.co/functions/v1/razorpay-webhook` |
| Webhook events | `payment.captured`, `payment.failed`, `order.paid`, `refund.processed` |
| On/off, prices, required | Admin → Settings → Membership |
| Who paid | Admin → Payments, Admin → Members |
| Refunds | Razorpay dashboard only. A full refund cancels the membership automatically. |
