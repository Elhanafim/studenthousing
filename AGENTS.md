<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

<!-- handoff:learnings:begin -->
## Session Learnings (auto-updated by handoff)

### Implicit Rules
- Stack: Next.js 16.4.6 App Router (read node_modules/next/dist/docs before framework changes, per AGENTS.md), React 19.3, Prisma 7.10.1 with prisma-client-js generator and @prisma/adapter-pg over pg Pool, NextAuth v5 beta credentials provider with JWT sessions, Postgres (Neon in production), deployed to Vercel (two projects: studenthousing, student-housing-morocco)
- No prisma/migrations dir: local schema via prisma db push; prisma/seed.ts creates only demo host, no listings — test data must be inserted manually
- Env vars: DATABASE_URL, AUTH_SECRET, NEXTAUTH_URL, APP_URL, RESEND_API_KEY (unset prints emails to console), EMAIL_FROM, CLOUDINARY_CLOUD_NAME/UPLOAD_PRESET/API_KEY/API_SECRET, ADMIN_EMAIL/ADMIN_PASSWORD; local next start also needs AUTH_TRUST_HOST=true
- Data-exposure convention: query public data with narrow select constants (src/lib/listingSelect.ts, DETAIL_SELECT), never include for client-bound data; strip location fields (lat, lng, mapsLink, address) server-side, map shows approximate cell via publicCoords in src/lib/geo.ts
- Server-only reads live in src/lib/queries (import server-only), not in use-server action files where every export is POST-callable
- UI copy is French; PRs merged with merge commits; work branches named claude/*; CI: CodeQL, npm audit, dependency review, Vercel previews
- authorize throws plain Error, so failed sign-in redirects to NextAuth error=Configuration (pre-existing behavior)

### Key Decisions
- Decision: no rewrite of the three pages — Reason: main already used narrow selects; cosmetic churn adds risk without benefit, so proved safety at runtime instead
- Decision: verify via real fetch of HTML and RSC payload, not code reading alone — Reason: done-criteria were payload-based; client component props serialize into flight data, and grep over the payload catches leaks that typing might miss
- Decision: seed distinct marker values per field (emails, phones, $2a$/$2b$ hashes, SAFETY/PROF/UNIV/ADDRESS markers, exact coords) plus positive controls (title, host name, bio) — Reason: rules out false pass from an empty or broken page and pinpoints which field leaks
- Decision: negative control on April main 25ad71d built from git archive in scratchpad — Reason: proves the check can catch the leak and that the user's observation came from old code
- Decision: global Prisma omit of User.password in src/lib/prisma.ts with singleton typed from the factory function — Reason: a future broad include cannot carry the hash; typing makes tsc reject any unrequested password read, which located the only consumer (auth.ts)
- Decision: auth.ts authorize selects only id, email, name, role, password — Reason: the one legitimate hash reader; narrow select instead of a per-query omit override keeps other fields out too
- Decision: leave seed scripts untouched — Reason: prisma/seed.ts and scripts/seed-admin.ts build their own clients and select password explicitly
- Decision: merge PR #17 with merge commit pinned to sha 69054d6 — Reason: repo convention is merge commits; sha pin prevents merging an unseen later push

<!-- handoff:learnings:end -->
