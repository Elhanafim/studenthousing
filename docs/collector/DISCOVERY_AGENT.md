# Student Housing Intelligence Agent (discovery agent)

The agent does the repetitive research: it looks for student accommodation
advertisements, collects what each source allows, documents them, detects
duplicates and freshness, and prepares drafts. What happens next depends on one
setting, shown and switched at the top of `/admin/discovered-listings`:

- **Automatic publication** (default since 13 December 2026, at the site owner's
  request): after each collection batch, every draft that passes the automatic
  checks is published — a full listing where the source permits reuse of its
  content, a discovery card (title, facts, link to the original) otherwise.
- **Manual publication**: every advertisement waits for an administrator's click
  on **Publier**.

It extends the collection engine described in [ARCHITECTURE.md](ARCHITECTURE.md)
(job queue, compliance, HTTP layer, normalisation, duplicates, verification);
this file covers what the agent adds.

## Publication rules, and how they are enforced

| Layer | What it does |
|---|---|
| Collection code | `ingestListing` only ever writes `DRAFT_CREATED`; after duplicate detection, `assessPendingDrafts` moves drafts to `PENDING_REVIEW`, `NEEDS_CORRECTION` or `PERMISSION_PENDING`. A source's `autoApprove` flag does not apply to advertisements. |
| Automatic publication | `autoPublishDrafts` (run after the assessment, after a manual capture and after a correction) publishes a draft only if the automatic checks pass: a city, a valid link, not gone at the source, not already public through a duplicate, and a full listing only from a source that permits reuse. It never publishes what an administrator rejected, archived, took off the site or sent back for correction. Each publication is recorded (`PublicationReview`, action `AUTO_PUBLISH`, with the checks) under the administrator who switched the mode on — or, by default, the oldest administrator account. |
| Database | A trigger on `ExternalListing` refuses `draftStatus = 'PUBLISHED'` unless `sitePublishedById` is a user whose role is `ADMIN`, with a publication date and a mode. With no administrator account, nothing is published. The trigger also keeps the older `reviewStatus` column in step. |
| Admin actions | Every action re-reads the ADMIN role on the server. Manual publishing re-runs the checks; warnings must be acknowledged; publishing several needs their number typed back. |
| Public pages | `publicExternalWhere` (search, rooms, studios, colocation, cities) returns `PUBLISHED` only. Drafts, private media and search snippets are never public. |

Copyright limits hold in both modes: text and photos are republished only as far as
the source's content and image policy allow, and from any other source only a
discovery card is published.

## Workflow

```
SOURCE DISCOVERY          sessions plan one job per runnable source (sessions.ts)
        │                 + search-engine leads (DISCOVER_LEADS), + manual URLs
ADVERTISEMENT IDENTIFICATION   adapters / looksLikeAdvertisement()
        │
AUTHORIZED DATA EXTRACTION     approved sources only (COLLECT_URL, DISCOVER_LISTINGS)
        │
IMAGE COLLECTION               URL references; downloads only under imagePolicy STORE (COLLECT_IMAGES)
        │
DATA NORMALIZATION             price, dates, category, city, contacts (pipeline/ingest.ts)
        │
DUPLICATE DETECTION            DEDUPE, once per session after collection
        │
FRESHNESS ASSESSMENT           from the source's publication date only
        │
CREATE ADMIN DRAFT             assessPendingDrafts(): PENDING_REVIEW | NEEDS_CORRECTION | PERMISSION_PENDING
        │
WAIT FOR REVIEW ─── publish (full listing / discovery card) · edit then publish · reject · archive
                    · ask for a correction · mark as duplicate · request re-verification
```

### States (`DraftStatus`)

| State | Meaning | Who sets it |
|---|---|---|
| `DISCOVERED` | Only the URL is known (search lead, submitted URL) | Agent, administrator |
| `COLLECTING` | The page of an approved source is being read | Agent |
| `DRAFT_CREATED` | Details stored, waiting for duplicate detection and assessment | Agent |
| `PENDING_REVIEW` | Complete, from a source that permits reuse: ready for review | Agent |
| `NEEDS_CORRECTION` | City or plausible monthly rent missing, or an administrator asked for a correction | Agent, administrator |
| `PERMISSION_PENDING` | The source does not permit reuse of its content: discovery card at most | Agent |
| `APPROVED` | Accepted by an administrator, not public | Administrator |
| `PUBLISHED` | Public | Administrator only (database trigger) |
| `REJECTED`, `ARCHIVED` | Decided; the record is kept | Administrator |

A change the source makes to a known advertisement never creates a second draft:
it is stored as a `ListingChange` (field, old value, new value). An undecided draft
goes back to assessment; a decision (published, rejected, archived) stands, and a
changed published advertisement is flagged on the dashboard
("Publiées modifiées à la source"). Fields an administrator corrected are kept in
`adminOverrides` and are never overwritten by a later collection.

### Publication modes

| Mode | Shows | Allowed when |
|---|---|---|
| Full listing | Facts, plus text and photos as far as the source's content and image policy allow | The advertisement was collected from a source that is approved and active |
| Discovery card | Title, facts, and the link | Manual publication: once an administrator ticked "J'ai vérifié ces informations sur l'annonce d'origine". Automatic publication: with the facts the agent read (a warning, not a block) |

Checks run before publishing (`publicationChecklist`, shown on the review page):
status, required information, location, price, original source link, availability,
publication date, content reuse, image rights, facts checked (cards), duplicates,
unreviewed source changes, quality. "Bloquant" items prevent publication;
"Avertissement" items must be acknowledged.

## Sources and how each is reached

The source registry (`HousingSource`) records the review behind each decision;
[SOURCES.md](SOURCES.md) has the details. What the agent can do with each:

| Source | Integrated? | Acquisition method | What the agent does |
|---|---|---|---|
| Avito, Mubawab, Agenz, Sarouty, MarocAnnonces, Yakeey, HousingAnywhere | No (blocked: terms, robots.txt or anti-bot protection) | Search-engine leads (URL and result title only), manual capture by an administrator | Never sends them a request. A lead or a manual capture can be published as a discovery card linking to the original, with facts an administrator checked |
| Facebook, Instagram, TikTok, Telegram, WhatsApp | No (manual only) | Manual capture of a public post or page | Never contacted, never logged in. Search results on these domains are skipped (posts are often by private people) |
| OpenSooq, Logic-Immo, Dyar, Home in Morocco, Casita, Dorms.com, Twenty Campus, UIR, UCA | Not yet (pending review) | Leads and manual capture until approved; then an adapter (JSON-LD sitemap, RSS, partner feed) | Not contacted until an administrator completes the review |
| ONOUSC directory, Bayt Al Maârifa, Al Akhawayn | Yes (residences) | Official pages (`onousc-directory`, `residence-website`) | Facts only; residences, not advertisements |
| OpenStreetMap, Wikidata | Yes (residences, universities) | Open-data APIs | As before |
| Agencies and residence websites found later | When approved | `jsonld-sitemap`, `rss-feed`, `residence-website`, `partner-feed`, and single pages via `COLLECT_URL` | Full collection within the source's policy |
| Partners | When an agreement exists | `partner-feed` ([PARTNER_FEED.md](PARTNER_FEED.md)) | Full listings, photos if the agreement allows |

## Discovery sessions

`/admin/discovered-listings/sessions`, the button **Lancer une nouvelle session de
découverte** on the dashboard, or `npm run collector -- session <mode> [arg]`.

| Mode | Runs |
|---|---|
| `ALL` | Every runnable source (listings, residences, universities) and the search engine |
| `LISTINGS` | Every runnable listing source and the search engine |
| `SOURCE` | One source |
| `CITY`, `REGION` | Listing and residence sources limited to a city or region, and the search engine for its cities |
| `RESIDENCES` | Residence sources (operators, directories, OpenStreetMap) |
| `RECENT` | Listing sources, and the search engine restricted to recent pages (1 to 30 days) |
| `RETRY` | Failed collection jobs of the last 14 days, from where they stopped |

Each session has a unique id and number. It records its plan (sources run,
sources **not accessible and why**, sources deferred by their own interval) and,
when it ends, a report measured from its jobs and the database: sources checked,
URLs examined, search results, new drafts by state, advertisements updated and
unchanged, items set aside and why, duplicates (grouped / to review), pictures
collected, residences and universities, requests sent, errors. A running session
can be paused (its queued jobs are not picked up), resumed or cancelled.

### Scheduling

A Vercel Schedule calls the engine every 15 minutes (`collector-tick`), and
`npm run collector -- worker` runs the same loop on a long-running server. The
scheduler starts sessions when they are due:

| Setting | Default | Range |
|---|---|---|
| Enabled | yes | — |
| All listing sources | every 24 h | 6–168 h |
| Recently published advertisements | every 12 h | 6–24 h |
| Residences | every 7 days | 1–30 days |
| Re-verification of drafts from sources the agent may contact | every 3 days | 1–30 days |

Scheduled sessions skip a source whose own `discoveryIntervalMinutes` has not
elapsed. Disabling the scheduler stops all scheduled work; manual sessions still
run. "Mettre la collecte en pause" (Pilotage) stops everything.

## Search-engine leads

`DISCOVER_LEADS` sends generated queries to the Brave Search API: 366 queries over
the university cities and 30 student neighbourhoods, 166 in French, 132 in Arabic,
68 in English ("chambre à louer étudiant Casablanca", "غرفة للكراء للطلبة في
الرباط", "student accommodation Fez Morocco"…), in the regions' priority order,
`SEARCH_MAX_QUERIES_PER_SESSION` (default 60) per session.

- A result is kept only if it looks like one rental advertisement (an id in the
  path, rental words, not a sale or holiday let) and is not on a social network.
- The advertisement's site is never contacted. The lead stores the URL, the result
  title, the price and city found in it, the date the search engine estimates
  (marked "estimée par le moteur de recherche") and the result snippet, which is
  shown to administrators only.
- If the lead's site is an approved source, the agent then reads the page
  (`COLLECT_URL`). Otherwise it stays `DISCOVERED` for an administrator to check.
- An unknown site becomes an inactive candidate source (`PENDING_REVIEW`).

**Requirements.** `BRAVE_SEARCH_API_KEY`, and `SEARCH_RESULTS_STORAGE_PERMITTED=1`.
Leads are stored search results, and Brave's plan descriptions say keeping results
needs a plan that grants storage rights (https://brave.com/search/api). Set the
variable only once such a plan is in place. Without both, sessions report the
search engine as "non configuré" and run without it.

## Manual capture

`/admin/discovered-listings/new`: paste the URL of any public advertisement
(Avito, a Facebook page, an agency…). For an approved source the agent reads the
page; otherwise nothing is fetched and the draft holds the facts the administrator
enters. Contacts are kept only for businesses publishing them for enquiries.

## Pictures and screenshots

- **Source pictures** are recorded as URL references. They are downloaded only
  for a source whose image policy is `STORE` (agreement or open licence), by
  `COLLECT_IMAGES`, at the end of a session.
- **Uploads** (`/api/admin/discovered-listings/[id]/media`): screenshots taken by
  an administrator, and photos, for example sent by an agency. A photo is public
  only if the administrator records the permission it rests on.
- **Agent screenshots** (`CAPTURE_SCREENSHOTS`): only for an approved, active
  source, a page robots.txt allows, at the source's pace, with every request the
  browser makes checked against the SSRF rules. They need a browser engine, so
  they run only in `npm run collector -- worker` on a server with Playwright
  installed (`npm i playwright && npx playwright install chromium`). Scheduled
  ticks on Vercel never take these jobs.
- Every file is checked by its bytes (JPEG, PNG or WebP only, never SVG), at most
  4 MB and 40 megapixels, then re-encoded to WebP with `sharp` (shipped with
  Next.js), which drops EXIF and GPS metadata, and given a thumbnail. Identical
  files are stored once (`MediaBlob.sha256`). Media live in the database, private,
  within `MEDIA_MAX_TOTAL_MB` (default 300 MB).
- Served by `/api/admin/media/[blobId]` to administrators only, and by
  `/api/media/listing-images/[imageId]` publicly only for a reuse-allowed picture
  of a published full listing. Screenshots are never public. Responses carry
  `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`.

## Review dashboard (`/admin/discovered-listings`)

- Counts: total discovered, new today (Morocco time), new this week, unpublished
  drafts, ready for review, to verify, duplicate candidates, published and
  changed at the source, with and without pictures, published in the last 7 days,
  rejected.
- Filters: state, publication window at the source (24 h, 3, 7, 15, 30 days, older,
  unknown — never the discovery date), source, origin, region, city, pictures,
  duplicates, text; sorts by source publication date, discovery date, rent or
  completeness.
- Cards: picture or private screenshot, title, rent, city, neighbourhood, type,
  date published at the source and its provenance, date discovered, source and
  origin, extraction quality, permission, duplicate and change flags, link to the
  original, and actions.
- Bulk actions: request verification, approve, publish, archive, reject. Approving
  or publishing several requires typing their number; each is checked again.
- Review page: draft and source facts, the publication checks for each allowed
  mode, the decision form, corrections, other decisions (to correct, duplicate,
  reject, archive), manual verification, pictures, private screenshots, source
  changes, duplicates, verification log, extraction details and full history.

## Data model

| Asked for | Table |
|---|---|
| discovered_listings, listing_drafts | `ExternalListing` (draft fields: `draftStatus`, `draftReason`, `origin`, `publicationMode`, `sitePublishedAt/ById`, `adminOverrides`, `firstSessionId`, `lastSessionId`, `verificationRequestedAt`, `archivedAt`) |
| source_registry | `HousingSource` |
| source_permissions | `SourcePermission` |
| collection_sessions | `CollectionSession` (new) |
| collection_jobs | `CollectionJob` (+ `sessionId`) |
| listing_images | `ExternalListingImage` (+ origin, storage, reuse permission) and `MediaBlob` (new) |
| listing_screenshots | `ListingScreenshot` (new) |
| listing_sources | `ExternalListing.sourceId` and `Property` (one physical place, several source records) |
| listing_changes | `ListingChange` (new) |
| duplicate_candidates | `DuplicateCandidate` |
| publication_reviews | `PublicationReview` (new: action, before/after state, mode, the checks at that moment) |
| admin_audit_logs | `AdminReview` (every admin action) |

Migration `20261213120000_discovery_agent` only adds (tables, columns, indexes,
enum values, the trigger). Its backfill keeps advertisements an administrator had
approved as published under that administrator's name, and returns those approved
automatically to review. It runs with the next production deploy
([DEPLOYMENT.md](DEPLOYMENT.md)).

## Security and privacy

- URL validation and SSRF protection for every request (public addresses only,
  each redirect re-checked, per-source host allowlist), robots.txt and pace.
- No login, CAPTCHA solving, paywall or anti-bot circumvention; blocked domains
  cannot be activated (`PROHIBITED_DOMAINS`).
- Admin-only pages (layout guard), actions and media routes; role read from the
  database each time.
- Rate limits: 60 manual captures and 120 uploads per administrator per hour.
- Collected text is rendered as text (React escaping); external links open with
  `rel="noopener noreferrer nofollow"`.
- Private individuals' phone numbers and emails are never stored (hash only);
  addresses only for businesses; search snippets and screenshots stay private.
- Every decision is audited (`AdminReview`, `PublicationReview`).

## Limitations

- **No advertisement platform can be collected automatically today**: the ones
  that hold most Moroccan listings forbid it. Real advertisements come from
  search-engine leads (needs a Brave plan with storage rights), manual capture,
  or partner feeds.
- Lead detection is a URL and wording heuristic; it may miss some advertisements
  and keep some list pages, which an administrator archives.
- Agent screenshots need a server running the worker with Playwright; Vercel's
  scheduled ticks cannot take them.
- Media are kept in the database: suitable for a moderate volume. A larger volume
  would move them to private object storage.
- **Residences** are outside the advertisement workflow: every residence except
  those an administrator rejected is public, on `/residences` and, since
  13 December 2026, in `/search` and on its map (entries waiting for review are
  marked "Public non confirmé"). Directory entries without coordinates (most of
  the ONOUSC list) appear in their city's bubble on the map, not as pins.
