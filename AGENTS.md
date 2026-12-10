<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

<!-- handoff:learnings:begin -->
## Session Learnings (auto-updated by handoff)

### Implicit Rules
- Stack: Next.js 16 App Router (proxy.ts not middleware), Prisma 7 with @prisma/adapter-pg + pg Pool, next-auth v5 credentials + JWT sessions, bcryptjs cost 12, Tailwind; read node_modules/next/dist/docs before Next code per AGENTS.md
- Privacy rule in code: client-bound queries use explicit select (DETAIL_SELECT, LISTING_CARD_SELECT, LISTING_MAP_SELECT in src/lib/listingSelect.ts); User row holds password, email, phone, safetyAnswers; Listing row holds exact address, mapsLink, lat/lng — never send to client
- Server-only reads live in src/lib/queries/*.ts (import 'server-only'), not 'use server' files, since every server-action export is POST-callable
- Seed scripts: npm run seed:admin / seed:admin:reset load .env via tsx --env-file; demo seed is npx tsx --env-file=.env prisma/seed.ts (prisma/seed.ts excluded from tsconfig)
- No prisma/migrations dir: local DB via npx prisma db push
- Env vars: DATABASE_URL, AUTH_SECRET, NEXTAUTH_URL, APP_URL, RESEND_API_KEY, EMAIL_FROM, CLOUDINARY_*, ADMIN_EMAIL, ADMIN_PASSWORD; local next start also needs AUTH_TRUST_HOST=true
- CI: security.yml (dependency review on PRs, npm audit + audit signatures), CodeQL, Vercel previews for two projects (studenthousing, student-housing-morocco)
- Git: dev branch claude/adoring-davinci-ajqm4w; main merges via merge commits; repo is public

### Key Decisions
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

<!-- handoff:learnings:end -->
