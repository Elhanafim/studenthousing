# Technical assessment (before the collection engine)

Written for the "nationwide student-accommodation engine" brief. It describes the
project as it stood at commit `c61ecb4` (merge of PR #19), before the work in this
folder. It then lists what the brief needed and the choice made for each gap.

## What existed

| Area | State at `c61ecb4` |
|---|---|
| Framework | Next.js 16.4 App Router, React 19, TypeScript, Tailwind v4 (`@theme` in `src/app/globals.css`) |
| Data | PostgreSQL (Neon) through Prisma 7 with `@prisma/adapter-pg`. 13 models: `User`, `Listing`, `Image`, `Video`, `VisitSlot`, `Review`, `Message`, `Favorite`, `EmailVerificationToken`, `SentEmail`, `ApplicationFile`, `VisitRequest`, `BookingRequest` |
| Migrations | None. The schema was pushed directly, so there was no migration history to deploy from |
| Auth | NextAuth v5 with credentials, roles `STUDENT` / `HOST` / `ADMIN`. `src/proxy.ts` guards `/dashboard`; `/admin` checks the role on the server |
| Listings | Published by hosts on the platform (`/publish`), moderated in `/admin`, searched at `/search`, shown at `/listings/[id]`. City is free text; there were no region, university or neighbourhood tables |
| Media | Cloudinary uploads (signed preset). The CSP allows images only from the app, Cloudinary, Unsplash and the OSM tile server |
| Email | Resend or Gmail SMTP; hourly follow-up emails via a Vercel Schedule with a `CRON_SECRET` bearer check |
| Admin | One page, `/admin`, with tabs (overview, listings, users) |
| Tests | None |

## Strengths kept

- A coherent visual system: shared classes (`card-outline`, `display-*`, `tag`, `btn`), a named palette and one filter bar. New public pages reuse these and add no new design language.
- Server components with Prisma `select` objects (`src/lib/listingSelect.ts`). This kept the pages lean and gave the external listings a pattern to follow.
- A working schedule route pattern and a constant-time `CRON_SECRET` check (`src/lib/schedule-auth.ts`), reused for the collector.
- Moderation already existed for host listings. The same review idea (pending → approved/rejected, with an audit trail) was extended to imported data.

## Gaps against the brief, and what was done

| Brief | Gap | Decision |
|---|---|---|
| 12 regions, cities, universities | No geography tables | `Region`, `City`, `Neighborhood`, `University` added, with a seed of the 12 regions in the brief's priority order and 84 cities. Wikidata (CC0) is used for universities |
| External listings with source traceability | Only host listings | `ExternalListing`, kept apart from `Listing`: each row keeps its source, URL, source id, first/last seen, publication date and how that date was read |
| Residences with explicit gender policy | Nothing | `Residence` plus room types, prices, availability observations and per-source references. `genderPolicy` defaults to `NOT_SPECIFIED`, and `studentClassification` defaults to `NOT_CONFIRMED` unless a source says otherwise |
| Source discovery and legal review | Nothing | A `HousingSource` registry with permission, robots and terms status per source; a pure `evaluateCompliance()` function; a database `CHECK` that forbids `isActive` without `APPROVED`; a hard-coded list of prohibited domains |
| Pipeline, freshness, availability, dedupe, ranking | Nothing | A DB-backed job queue with leases and backoff; adapters; normalization; a 7-bucket freshness label; a multi-check availability state machine; SimHash, price, geo and image signals for duplicates; a capped 100-point rank with stated reasons |
| Scheduler | One hourly email schedule | A `collector-tick` Vercel Schedule every 15 minutes. Each tick plans what is due and runs jobs for at most 240 s, and long jobs resume from a saved cursor. `npm run collector -- worker` gives the same loop on a long-running server |
| Admin | No collection controls | Six admin tabs (overview, sources, imported listings, duplicates, residences, jobs) with real progress read from the job rows |
| Public pages | `/search` only | `/rooms`, `/studios`, `/colocation` (one shared `SearchView`), `/residences` (+ detail and compare), `/cities`, `/universities`, `/collecte` (crawler identity and opt-out) |
| Tests | None | 51 tests under `tests/collector/`, including an end-to-end run against a local fixture site and a throwaway database |
| Migrations | None | `0_init` baselines the existing schema (mark it applied, see DEPLOYMENT.md). `20261210000000_collection_engine` is additive only |

## Risks found and how they are handled

- **The most useful listing sites forbid collection.** Avito, Mubawab, Agenz, Sarouty, MarocAnnonces, HousingAnywhere and Yakeey were checked on 10 December 2026: their terms or robots.txt forbid it, or they block automated requests. They are registered as `BLOCKED` and cannot be activated without a code change backed by a written agreement. The only path to their listings is a partner feed (PARTNER_FEED.md). As a result, **no external listing source is active today**, and the external-listings sections of the public pages stay empty until one is.
- **Open data is incomplete.** OpenStreetMap lists only some university residences, and the public Overpass servers were often down during the first run (COLLECTION_REPORT.md). Weekly re-runs fill the gaps; nothing is invented to cover them.
- **Serverless time limits.** Each tick is bounded, and every job saves a cursor, so a 138-tile OSM run spreads across ticks instead of needing a long process.
- **Personal data.** Contacts are stored only for business advertisers. Private phone numbers and emails are hashed with a pepper for duplicate detection and stripped from stored text and logs.
- **Images.** No external image is shown or copied. The CSP is unchanged.
