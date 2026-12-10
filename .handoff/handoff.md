---
date: 2026-12-10T18:59:10.676Z
project: studenthousing
session: 38a25c06
schema_version: 1
next_steps_count: 4
has_blockers: false
keywords: seed-admin, password reset, admin credentials, password hash leak, rsc payload, listing detail select, pr 16, auth secret
headline: Goal: close two security holes in Bayt-Talib student-housing app (Next.js 16, Prisma 7, next-auth v5 credentials, repo E
---

# Session Handoff Snapshot
> **Generated:** 12/10/2026, 6:59:10 PM

## 🎯 High-Level Objective
* **Goal:** Goal: close two security holes in Bayt-Talib student-housing app (Next.js 16, Prisma 7, next-auth v5 credentials, repo Elhanafim/studenthousing, public). (1) password hashes reaching browser via full User relation loads passed to client components; (2) hard-coded admin email+password fallbacks in scripts/seed-admin.ts. Follow-up: reset mode in seed script so leaked admin password can be rotated (app has no change-password feature). Intent: repo public, old admin password readable in git history since c8fbcc0 → treat as compromised; prevent account takeover.

## 📌 Current State & Next Steps
* **Status:** Done: code fixes merged to main (6f22afa); tsc + eslint clean on scripts/seed-admin.ts; all CI green on merged head. Remaining (user-side, needs prod access): rotate prod admin password via seed:admin:reset; change AUTH_SECRET in prod + redeploy (JWT sessions survive password change); review recent admin actions. Nothing pending in session: no PR subscription, no scheduled check-in, no local server/DB running, local .env deleted.
* **Next Action:** User: rotate prod admin password from latest main with .env pointing at prod DB — read -rs ADMIN_PASSWORD && export ADMIN_PASSWORD, then npm run seed:admin:reset

### Remaining Queue
- [ ] User: change AUTH_SECRET in production and redeploy to sign out any session opened with leaked password; review recent admin actions (listing approvals/deletions, user deletions)
- [ ] Optional: prisma/seed.ts demo host uses fixed public password — if ever run against prod, reset or delete that account
- [ ] Before further work on claude/adoring-davinci-ajqm4w: PR #16 merged, so restart branch from latest main (6f22afa)

## 🛠️ Modified Files Delta
* scripts/seed-admin.ts: removed hard-coded email/password fallbacks; missing-env check exits 1; --reset-password mode (existing ADMIN only, min 12 chars, refuses current password, AUTH_SECRET warning); default mode notes unchanged password; ScriptError class; DB errors set exit code 1; dropped `as any` on PrismaClient
* package.json: added seed:admin:reset script (tsx --env-file=.env scripts/seed-admin.ts --reset-password)
* .env.example: admin section documents seed:admin and seed:admin:reset, both vars required, no defaults

## 🚫 Failed Approaches (DO NOT RETRY)
* Approach: first payload probe with next start + curl → Result: logins failed (Auth.js UntrustedHost), RSC requests 307 to ?_rsc → Lesson: local next start needs AUTH_TRUST_HOST=true; follow RSC redirects with curl -L
* Approach: awk summary of probe output by column → Result: wrong columns, bogus counts → Lesson: status is field 4, bcrypt is field 6; recount from raw output
* Approach: pg_ctl stop as postgres user → Result: permission denied after scratchpad perms reset → Lesson: re-chmod o+x on scratchpad parents, or stop via PID in postmaster.pid
* Approach: npm run seed for demo data → Result: no such npm script (seed lives in prisma.config.ts migrations.seed) → Lesson: run npx tsx --env-file=.env prisma/seed.ts directly
* Approach: treat Dependency review red as PR failure → Result: log showed Dependency graph disabled, same failure on every PR incl. Dependabot → Lesson: repo setting, not code; explain once on PR, never disable check

## 🔑 Crucial Context & Implicit Rules
* Stack: Next.js 16 App Router (proxy.ts not middleware), Prisma 7 with @prisma/adapter-pg + pg Pool, next-auth v5 credentials + JWT sessions, bcryptjs cost 12, Tailwind; read node_modules/next/dist/docs before Next code per AGENTS.md
* Privacy rule in code: client-bound queries use explicit select (DETAIL_SELECT, LISTING_CARD_SELECT, LISTING_MAP_SELECT in src/lib/listingSelect.ts); User row holds password, email, phone, safetyAnswers; Listing row holds exact address, mapsLink, lat/lng — never send to client
* Server-only reads live in src/lib/queries/*.ts (import 'server-only'), not 'use server' files, since every server-action export is POST-callable
* Seed scripts: npm run seed:admin / seed:admin:reset load .env via tsx --env-file; demo seed is npx tsx --env-file=.env prisma/seed.ts (prisma/seed.ts excluded from tsconfig)
* No prisma/migrations dir: local DB via npx prisma db push
* Env vars: DATABASE_URL, AUTH_SECRET, NEXTAUTH_URL, APP_URL, RESEND_API_KEY, EMAIL_FROM, CLOUDINARY_*, ADMIN_EMAIL, ADMIN_PASSWORD; local next start also needs AUTH_TRUST_HOST=true
* CI: security.yml (dependency review on PRs, npm audit + audit signatures), CodeQL, Vercel previews for two projects (studenthousing, student-housing-morocco)
* Git: dev branch claude/adoring-davinci-ajqm4w; main merges via merge commits; repo is public

## Key Decisions
- Decision: no code change to src/app/listings/[id]/page.tsx — Reason: main already used explicit DETAIL_SELECT with host select of only fields ListingDetailClient reads; user's description was stale
- Decision: verify leaks by grepping both HTML and RSC flight payload (RSC: 1 header, follow ?_rsc redirect) per role — Reason: only props crossing to 'use client' components get serialized; HTML alone shows escaped JSON
- Decision: run negative control before trusting 0 hits — Reason: proves probe detects the original bug, not just absence of data
- Decision: seed-admin exits 1 naming missing ADMIN_EMAIL/ADMIN_PASSWORD, empty or whitespace email counts as missing — Reason: no credential literals, fail before DB connection
- Decision: reset mode (--reset-password, npm run seed:admin:reset) touches only existing account with role ADMIN — Reason: mistyped email must not create account or hijack normal user
- Decision: reset refuses password < 12 chars and refuses current password — Reason: admin account; catches .env still holding old leaked password
- Decision: reset prints AUTH_SECRET warning — Reason: next-auth JWT strategy, password change does not revoke sessions (verified: old session kept /admin access until AUTH_SECRET changed)
- Decision: default mode leaves existing password untouched and says so — Reason: preserve prior promote-only behavior, avoid silent overwrite
- Decision: password read from env only, never CLI arg; env var wins over --env-file .env — Reason: keeps secret out of shell history and files (precedence verified)
- Decision: PR body and comments neutral, no credentials or statement that prod uses leaked password — Reason: repo public
- Decision: one re-run of Dependency review only after confirming Dependency graph enabled via SBOM endpoint — Reason: PR rules allow one re-run per job
- Decision: merge commit pinned to head sha 534aebf — Reason: matches PR #1 history style; guarantees tested head merged

## 🙋 User Contribution (human-authored)
Specified both security issues, target files and done-criteria (RSC payload grep for $2a$/$2b$, tsc pass, rotation notice). Chose to add reset mode, open PR, have it watched, re-run Dependency review, and merge PR #16. Dependency graph setting was found enabled after user's re-run request (repo owner action; previously disabled).

## 🙋 User Decisions (made by the human)
- **Add password reset mode to seed-admin script**
  - Rejected: Manual bcrypt hash + SQL update
- **Open pull request for the seed-admin commits**
- **Have the PR watched for CI and review activity**
- **Re-run Dependency review after Dependency graph enabled**
  - Rejected: Leave the check failing
- **Merge PR #16 into main**
  - Rejected: Hold the merge

## Summary
Listing page already narrowed host select on main (commit 5e8140e) → no code change for issue 1; full sweep of src/ found no other full-User loads reaching client or server-action returns. Verified on prod build + local Postgres 16: 48 probes (HTML + RSC, anon/student/host/admin) → 0 bcrypt hashes; negative control (host: true restored temporarily) leaked hash, phone, safetyAnswers, email → check proven. seed-admin fallbacks removed (af3ac64). Reset mode added (534aebf). PR #16 opened, watched, Dependency review failed due to repo setting → user enabled Dependency graph → one re-run passed → all checks green → merged into main as 6f22afa on user's request. Unsubscribed from PR, check-in trigger deleted.

---
*A short hint surfaces on session start; full context loads only if your next prompt matches a keyword above, or via manual `/handoff-resume`. The same record is available as a sibling `.json` file for external tools.*