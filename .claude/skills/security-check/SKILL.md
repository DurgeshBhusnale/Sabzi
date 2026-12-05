---
name: security-check
description: Security gate for a new feature or branch in this repo. Use before merging or deploying any feature, when a PR adds tables, RPCs, edge functions, uploads, payments, coupons, AI, auth changes or new dependencies, or when the user asks for a security check or audit. Runs docs/SECURITY_CHECKLIST.md against the change and returns GO / NO-GO.
---

# Security check

The checklist is `docs/SECURITY_CHECKLIST.md`. Read all of it before starting. It is the source of truth; this skill is only the procedure.

## Steps

1. **Scope the change.** `git diff main...HEAD --stat` and read the diff. Also read the feature's spec or milestone in `docs/BUILD_PLAN.md`, if there is one. List what it touches: tables, views, RPCs, policies, buckets, edge functions, screens, env vars, dependencies, config.
2. **Pick the sections.** Go through the trigger table in checklist §2. Each section is either applicable (with a one-line reason) or N/A (with a one-line reason).
3. **Run each applicable check** against the code, not from memory. Use the commands in checklist §3. Quote file:line for every finding. Don't claim something is safe without looking at it; mark it "Unverified" if you couldn't check it (for example a dashboard setting).
4. **Fix** Critical and High findings now, on the same branch, with a regression test (pgTAP in `supabase/tests`, Jest in `apps/mobile/__tests__`, Vitest in `apps/admin/test`, Deno in `supabase/functions/tests`). Fix Medium and Low too if they're small; otherwise add them to `docs/audit/SECURITY_FIX_LIST.md` with severity, effort and the fix.
5. **Verify.** `pnpm verify`. If `supabase/` changed: `npx supabase db reset && npx supabase test db`. If functions changed: `deno test --allow-env --allow-read --allow-net` in `supabase/functions`.
6. **Report** with the result block from checklist §4, in the PR description and in your reply. The verdict is **NO-GO** while any Critical or High finding is open, or any applicable check is unverified and could hide a Critical.

## Rules

- Never weaken auth, RLS or MFA to make a feature work.
- Never print secret values. Refer to them by name.
- Don't run destructive or load tests against the hosted project.
- If the feature adds a new category of risk not covered by the checklist (a new integration type, say), add a section to `docs/SECURITY_CHECKLIST.md` in the same PR.
