---
date: 2026-12-10T19:07:26.928Z
project: studenthousing
session: 240c3c44
schema_version: 1
next_steps_count: 5
has_blockers: false
keywords: password omit, rsc payload leak, prisma omit, listing detail, listingselect, auth.ts, prisma.ts, pr 17
headline: Goal: stop private User fields (bcrypt hash, email, phone, age, gender, safetyAnswers) reaching browser via RSC payload 
---

# Session Handoff Snapshot
> **Generated:** 12/10/2026, 7:07:26 PM

## 🎯 High-Level Objective
* **Goal:** Goal: stop private User fields (bcrypt hash, email, phone, age, gender, safetyAnswers) reaching browser via RSC payload of /, /search, /listings/[id]. Intent: student-housing site publicly exposed host credentials and personal data; password-hash leak is the critical part, and it must never come back through a broad Prisma include.

## 📌 Current State & Next Steps
* **Status:** Done: audit of three pages (already safe on main), runtime proof with positive + negative controls, password omit merged to main (2e1caff). Remaining: nothing required. Optional hardening only (see nextSteps). Local leftovers in container: node_modules, .next build output, Postgres 16 cluster stopped but test DB studenthousing_test still on disk; .env removed.
* **Next Action:** No required work: PR #17 merged into main (2e1caff), PR unsubscribed, check-in trigger deleted

### Remaining Queue
- [ ] Optional: keep querying users with narrow selects — the omit covers only password; a broad host include still returns email, phone, safetyAnswers
- [ ] Optional: avoid $queryRaw on User (bypasses omit; none in src today); consider React taint via experimental.taint as a further layer
- [ ] Optional: make authorize throw CredentialsSignin so a wrong password shows a credentials error instead of error=Configuration
- [ ] If more work happens on branch claude/focused-rubin-crvews, restart it from latest main since PR #17 is merged

## 🛠️ Modified Files Delta
* src/lib/prisma.ts: PrismaClient now built by createPrismaClient factory with global omit of user.password; globalForPrisma typed as optional ReturnType of factory; export uses nullish coalescing; pool/adapter unchanged
* src/lib/auth.ts: authorize user lookup gains explicit select of id, email, name, role, password plus comment explaining it is the only hash reader

## 🚫 Failed Approaches (DO NOT RETRY)
* Approach: single git fetch of main plus the not-yet-pushed session branch → Result: fetch aborted on the missing remote ref, origin/main stayed stale at 25ad71d, made main look behind the branch → Lesson: fetch refs separately and confirm default-branch sha via GitHub API before drawing conclusions
* Approach: tsx probe script with top-level await saved as .ts → Result: esbuild CJS transform rejected top-level await → Lesson: name ad-hoc tsx probes .mts in this repo (package has no type module)

## 🔑 Crucial Context & Implicit Rules
* Stack: Next.js 16.4.6 App Router (read node_modules/next/dist/docs before framework changes, per AGENTS.md), React 19.3, Prisma 7.10.1 with prisma-client-js generator and @prisma/adapter-pg over pg Pool, NextAuth v5 beta credentials provider with JWT sessions, Postgres (Neon in production), deployed to Vercel (two projects: studenthousing, student-housing-morocco)
* No prisma/migrations dir: local schema via prisma db push; prisma/seed.ts creates only demo host, no listings — test data must be inserted manually
* Env vars: DATABASE_URL, AUTH_SECRET, NEXTAUTH_URL, APP_URL, RESEND_API_KEY (unset prints emails to console), EMAIL_FROM, CLOUDINARY_CLOUD_NAME/UPLOAD_PRESET/API_KEY/API_SECRET, ADMIN_EMAIL/ADMIN_PASSWORD; local next start also needs AUTH_TRUST_HOST=true
* Data-exposure convention: query public data with narrow select constants (src/lib/listingSelect.ts, DETAIL_SELECT), never include for client-bound data; strip location fields (lat, lng, mapsLink, address) server-side, map shows approximate cell via publicCoords in src/lib/geo.ts
* Server-only reads live in src/lib/queries (import server-only), not in use-server action files where every export is POST-callable
* UI copy is French; PRs merged with merge commits; work branches named claude/*; CI: CodeQL, npm audit, dependency review, Vercel previews
* authorize throws plain Error, so failed sign-in redirects to NextAuth error=Configuration (pre-existing behavior)

## Key Decisions
- Decision: no rewrite of the three pages — Reason: main already used narrow selects; cosmetic churn adds risk without benefit, so proved safety at runtime instead
- Decision: verify via real fetch of HTML and RSC payload, not code reading alone — Reason: done-criteria were payload-based; client component props serialize into flight data, and grep over the payload catches leaks that typing might miss
- Decision: seed distinct marker values per field (emails, phones, $2a$/$2b$ hashes, SAFETY/PROF/UNIV/ADDRESS markers, exact coords) plus positive controls (title, host name, bio) — Reason: rules out false pass from an empty or broken page and pinpoints which field leaks
- Decision: negative control on April main 25ad71d built from git archive in scratchpad — Reason: proves the check can catch the leak and that the user's observation came from old code
- Decision: global Prisma omit of User.password in src/lib/prisma.ts with singleton typed from the factory function — Reason: a future broad include cannot carry the hash; typing makes tsc reject any unrequested password read, which located the only consumer (auth.ts)
- Decision: auth.ts authorize selects only id, email, name, role, password — Reason: the one legitimate hash reader; narrow select instead of a per-query omit override keeps other fields out too
- Decision: leave seed scripts untouched — Reason: prisma/seed.ts and scripts/seed-admin.ts build their own clients and select password explicitly
- Decision: merge PR #17 with merge commit pinned to sha 69054d6 — Reason: repo convention is merge commits; sha pin prevents merging an unseen later push

## 🙋 User Contribution (human-authored)
Reported the leak: named the three pages and client components, stated a $2b$ hash was seen in /listings/[id] HTML on a local run, and wrote the done-criteria (payload grep for hashes and host email, tsc, build). Then requested the password omit, the PR, PR watching, and the merge of PR #17.

## 🙋 User Decisions (made by the human)
- **Add global Prisma omit of User.password as a second layer**
  - Rejected: Leave code as is, since the three pages were already narrowed
- **Have Claude merge PR #17 after all checks passed**
  - Rejected: Merging it themselves

## Summary
User reported include-host-true on three pages plus a $2b$ hash seen in local HTML. Investigation: that code only on April main 25ad71d; current main (9f798bb) already narrowed via DETAIL_SELECT (src/app/listings/[id]/page.tsx) and LISTING_CARD_SELECT/LISTING_MAP_SELECT/toCardRow (src/lib/listingSelect.ts), landed via PR #2 commit 5e8140e. Proved runtime: local Postgres seeded with marked users/listing, production build, fetched HTML + RSC (RSC:1 header) signed out, as student, as host; zero private markers, positive controls present; tsc + build pass. Negative control: April main build leaked hash/email/phone/safety/address/exact coords on / and /listings. User then chose defense in depth: global Prisma omit of User.password (src/lib/prisma.ts), sign-in selects password explicitly (src/lib/auth.ts). Verified tsc, eslint, build, runtime probe, sign-in right/wrong password, leak checks. PR #17 opened, all 6 checks green, merged into main as 2e1caff (merge commit, pinned head 69054d6). Unsubscribed from PR, check-in trigger deleted.

---
*A short hint surfaces on session start; full context loads only if your next prompt matches a keyword above, or via manual `/handoff-resume`. The same record is available as a sibling `.json` file for external tools.*