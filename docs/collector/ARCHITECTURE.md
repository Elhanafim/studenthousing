# Collection engine — architecture

The engine finds student accommodation published elsewhere and records where each
piece came from. It shows that information on Bayt-Talib, but only from sources whose terms permit it.
All of it lives in this repository: no separate service and no new runtime dependency.

```
 Vercel Schedule "collector-tick" (every 15 min)      npm run collector -- worker
            │  POST /api/schedules/collector                 │ (long-running server)
            └──────────────┬─────────────────────────────────┘
                           ▼
                runner.runCollectorTick()            src/lib/collector/runner.ts
      reclaim dead leases → plan due jobs → run jobs until the time budget is spent
                           │
           ┌───────────────┼────────────────────────────────────────────┐
           ▼               ▼                                            ▼
   source-guard      handlers/*  (one per job type)               queue.ts
   compliance re-     DISCOVER_LISTINGS  DISCOVER_RESIDENCES       CollectionJob rows,
   checked before     SYNC_UNIVERSITIES  VERIFY_LISTINGS           leases (FOR UPDATE
   every run          DEDUPE  RERANK  REVIEW_STALE                 SKIP LOCKED), cursor,
                      TEST_SOURCE  REFRESH_COMPLIANCE              backoff, progress
                      DISCOVER_SOURCES
                           │
                           ▼
          adapters/*  →  RawListing / RawResidence / RawUniversity
          osm-overpass · wikidata-universities · residence-website
          partner-feed · rss-feed · jsonld-sitemap
                           │  every request goes through
                           ▼
          http/source-http.ts → robots.ts → throttle.ts → fetcher.ts → ssrf.ts
                           │
                           ▼
          pipeline/ingest.ts · residences.ts · universities.ts
          normalize (price, date, category, text, contact) → geo match → validate
          → freshness → completeness → rank → upsert (never delete)
                           │
                           ▼
          PostgreSQL (Prisma) ──► /admin review ──► public pages
```

## Job types and cadence

| Job | What it does | Default cadence | Where it is set |
|---|---|---|---|
| `DISCOVER_LISTINGS` | Runs a listing adapter for one source | Per source, `discoveryIntervalMinutes` (min. 15; default 6 h) | `scheduler.ts`, source row |
| `DISCOVER_RESIDENCES` | Runs a residence adapter (OSM by region tiles, residence websites) | Weekly | `COLLECTOR.schedule` |
| `SYNC_UNIVERSITIES` | Wikidata SPARQL → `University` | Every 30 days | `COLLECTOR.schedule` |
| `VERIFY_LISTINGS` | Re-checks listings whose `nextVerificationAt` has passed | Hourly check; each listing every 24–72 h | source `verifyIntervalMinutes` |
| `DEDUPE` | Compares recently changed listings | Daily, and after each discovery batch | `scheduler.ts`, `handlers/discover.ts` |
| `RERANK` | Recomputes freshness buckets and rank scores | Daily | `COLLECTOR.schedule` |
| `REVIEW_STALE` | Marks listings older than 90 days with no confirmation as `EXPIRED` | Weekly | `COLLECTOR.schedule` |
| `REFRESH_COMPLIANCE` | Re-reads robots.txt of active sources and re-evaluates each decision | Weekly | `COLLECTOR.schedule` |
| `TEST_SOURCE` | Dry run of an adapter: nothing is stored | On demand (admin, CLI) | — |
| `DISCOVER_SOURCES` | Web search (Brave Search API) for candidate sources, registered inactive as `PENDING_REVIEW` | On demand (admin), only with `BRAVE_SEARCH_API_KEY` | — |

An admin can override cadences in `CollectorSetting` key `schedule`, and can pause the whole
engine (`CollectorSetting` key `pause`). A paused engine plans and runs nothing.

### Queue semantics

- `enqueueJob` never creates a second job of the same type, source and scope while one is queued or running.
- A worker leases a job for 5 minutes and renews the lease as it works. Every write checks the lease owner, so two overlapping ticks can never write the same job.
- A long job yields `continue` with a cursor (OSM: `{tile}`; feeds: `{next, page}`). The next tick resumes from there. `progressDone / progressTotal` is what the admin page shows, and nothing else.
- During a run the handler saves checkpoints (cursor, progress, counts) as it goes, at most one write every 5 s. A checkpoint held back by that limit is written before a failure is recorded, and a failing discovery or verification run saves its counts first. A retry therefore starts after the last finished piece of work, and the request count includes failed runs.
- Errors: permanent errors (compliance, robots.txt, missing configuration) fail the job at once. Network errors and 5xx retry with exponential backoff (5 min → 24 h) up to `maxAttempts`. `attempts` counts failures in a row without progress: when a job moves its progress forward, the earlier failures stop counting. A 138-tile OSM run against flaky servers therefore keeps going as long as each retry gets further.

## Compliance: when the engine may touch a source

1. `evaluateCompliance()` (`compliance.ts`) is a pure function of the source's recorded review: permission status and evidence, terms status, robots.txt status, content and image policy, adapter.
   - It returns `BLOCKED` for a prohibited domain, a denial, terms that prohibit collection (without written permission), a robots.txt disallow, or a manual source.
   - It returns `PENDING_REVIEW` for anything not reviewed.
   - It returns `APPROVED` only when everything is compatible.
2. A database `CHECK` constraint refuses `isActive = true` unless `complianceDecision = 'APPROVED'`.
3. `PROHIBITED_DOMAINS` is a hard stop in code. No admin form can activate those domains.
4. `source-guard.ts` re-evaluates the decision before every run, and robots.txt is re-read before every request (cached for one day, or one hour after an error).
5. Social networks and messaging apps are registered as `MANUAL` + `PROHIBITS`. They are used only for a human to discover sources and verify them by hand. The engine has no adapter for them and never logs in anywhere.

## HTTP layer

| Concern | Behaviour |
|---|---|
| Identity | `User-Agent: BaytTalibCollector/1.0 (+<APP_URL>/collecte)`. The `/collecte` page explains the crawler and how to block it |
| robots.txt | Parsed per RFC 9309 for the token `BaytTalibCollector`. A disallow stops the request; `Crawl-delay` is honoured when stricter than our own pace |
| Pace | At least 1 s between requests to one host (`HostThrottle`, shared across workers through the database), and at least each source's `minRequestIntervalMs` (default 5 s; OSM 10 s; Wikidata 2 s) |
| Limits | 20 s timeout, 5 MB body (15 MB after decompression), 5 redirects, `maxRequestsPerRun` per source |
| Conditional requests | `ETag` / `Last-Modified` stored in `FetchCache`; a `304` costs the source almost nothing |
| SSRF | Only `http(s)`; every resolved address must be public (private, loopback, link-local, CGNAT, multicast and documentation ranges are refused, for both IPv4 and IPv6); each redirect is checked again; a source can only fetch its `allowedHosts` |
| Proxy | When `HTTPS_PROXY` is set, requests go through a CONNECT tunnel (TLS verified end to end). Where the target name can be resolved locally, it must resolve to public addresses |
| No circumvention | No CAPTCHA solving, no login, no rotating identities, no header spoofing. A 403/429 is treated as a refusal or a back-off signal, never retried around |

## Pipeline (`pipeline/ingest.ts`)

For each raw item an adapter yields:

1. **URL.** Canonicalized: tracking parameters dropped, host lower-cased. Each row is identified by `(sourceId, sourceListingId)` or `(sourceId, canonicalUrl)`.
2. **Normalization.**
   - Price: kept in MAD, per month. Weekly and yearly prices are converted. Nightly prices are treated as holiday lets. A price in another currency, or outside 300–40,000 MAD a month, leaves the monthly price `NULL` and records why.
   - Date: the publication date only when the source states it. `publishedAtSource` records which field it came from and `publishedAtPrecision` how precise it is. A date found nowhere stays `NULL`.
   - Category: room / studio / apartment / colocation / residence.
   - City and neighbourhood are matched against the seeded geography. Coordinates outside Morocco are dropped.
3. **Validation.**
   - Not stored at all: an item with no usable URL or title, and anything that is not a long-term rental (a sale, a holiday let).
   - Stored with its problems listed in `extraction.issues`: everything else, such as no price, an unidentified city, or a city inferred from the text.
   - Auto-approval also needs a city and a plausible monthly rent. Anything short of that waits for an admin.
4. **Content policy** (set per source):
   - `FULL` keeps the text;
   - `EXCERPT` keeps 280 characters;
   - `FACTS_ONLY` keeps only structured facts;
   - `LINK_ONLY` keeps only the title and facts, plus the link.
   - Images are kept only under `HOTLINK` or `STORE`. Both need an agreement or an open licence, and no active source has one.
5. **Personal data.**
   - Business advertisers: name, phone and email are kept.
   - Private advertisers: only a peppered SHA-256 hash of the contact, used for duplicate detection. Emails and phone numbers are removed from their text, there is no street address, and coordinates are rounded to about 200 m.
   - Logs pass through the same redaction.
6. **Freshness** (`freshness.ts`). Buckets `H24 / D3 / D7 / D15 / D30 / OLDER / UNKNOWN`, computed from the source's publication date, never from when we first saw the page. A sentence explains each label to students.
7. **Completeness.** The share of the fields a student needs that are present. It measures presence, not length.
8. **Rank** (`ranking.ts`). Out of 100: freshness 35, availability 20, trust and approval 15, completeness 10, student relevance 10, photos 5, location precision 5. Each part is capped, and the reasons are stored with the score.
9. **Upsert.** New rows go to `PENDING` unless the source has `autoApprove` and the record is valid. Nothing is ever deleted. A row that disappears from its source is verified, not removed.

### Availability (`verification.ts`)

| Signal | Effect |
|---|---|
| Page online, source says available | `AVAILABLE` |
| Page online, nothing said | `PROBABLY_AVAILABLE` |
| Page says rented / expired | `UNAVAILABLE` / `EXPIRED` |
| 404 / 410 / removal marker | `REMOVED` only after **3 consecutive** such answers spread over **at least 48 h** |
| 5xx / timeout | No change. After 6 consecutive errors, `UNKNOWN` |
| robots.txt now disallows | Verification stops. The status is left as it was, with a note |

Each check is written to `VerificationLog`. The public pages show only `APPROVED` listings that are not
`UNAVAILABLE`, `REMOVED` or `EXPIRED`, and only from sources that are still active and approved.

### Duplicates (`dedupe/`)

The signals are:
- the same source id;
- the same contact hash;
- title and description SimHash (Hamming distance);
- token Jaccard;
- price within 12%;
- the same type and bedrooms;
- distance;
- image SHA-256 / dHash, when images are stored.

| Score | Action |
|---|---|
| ≥ 0.85 (HIGH) | Linked to one `Property`. Each listing keeps its own URL, dates and status |
| 0.60–0.85 (MEDIUM) | `DuplicateCandidate` for an admin to confirm or reject |
| < 0.60 (LOW) | Left separate |

An admin can also link or separate listings by hand. No source record is ever deleted.

### Residences (`pipeline/residences.ts`)

One `Residence` row merges what each source says. Each source's claim is kept in `ResidenceSourceRef`.

- **Student classification.**
  - `STUDENT_ONLY_CONFIRMED` only when a source states that the place is reserved for students. Today, only an operator's own pages can say so (`residence-website`, e.g. "réservée aux étudiants").
  - `STUDENT_ORIENTED` when the name or tags make it a university or student residence ("cité universitaire", "résidence universitaire / étudiante", housing named after a university or campus), or when the name says student or universitaire. A `building=dormitory` tag alone is not enough: a school's or a company's dormitory looks the same.
  - Otherwise `NOT_CONFIRMED`. A school dormitory, a foyer or an internat stays there until an admin decides.
- **Gender policy** is set only from an explicit tag or statement. Otherwise it stays `NOT_SPECIFIED`, and the public pages say nothing about it.
- **Approval.** A residence auto-approves only if its source has `autoApprove` and the classification is not `NOT_CONFIRMED`. Everything else waits in the admin "Résidences" tab.

OSM-specific filtering (`adapters/osm-overpass.ts`, `isStudentHousing`):
- **Rejected:** disused or abandoned objects, and names that say *ancienne / ex- / désaffecté / abandonné / fermé*.
- **Rejected:** shops, clinics, mosques, offices and other non-housing places that are merely named after a cité.
- **Kept:** campus residences tagged `amenity=university`, but only when the name itself starts with the residence phrase.

## Data model (added tables)

| Area | Tables |
|---|---|
| Geography | `Region` (12), `City`, `Neighborhood`, `University` |
| Sources | `HousingSource`, `SourcePermission` (audit trail of every review) |
| Listings | `ExternalListing`, `ExternalListingImage`, `Property`, `DuplicateCandidate`, `VerificationLog` |
| Residences | `Residence`, `ResidenceRoomType`, `ResidencePrice`, `ResidenceAvailability`, `ResidenceSourceRef` |
| Engine | `CollectionJob`, `CollectionLog`, `CollectorSetting`, `FetchCache`, `RobotsCache`, `HostThrottle`, `AdminReview` |

`Listing` (host listings) gained four nullable or defaulted columns: `completenessScore`, `rankScore`, `rankedAt` and `verifiedAt`.
The 61 indexes follow the public filters: review status with availability and city, region, type, price,
publication date, rank and verification date. Every public list is paginated (24 per page)
and selects only the columns its card shows.

## Admin (`/admin`, admin role only)

| Tab | Contents |
|---|---|
| Pilotage | Counts measured in the database, running jobs with their real progress, pause / resume, maintenance jobs, scoped runs (a source × a region or cities) |
| Sources | The registry. Editing re-evaluates compliance on save, and every change is recorded in `SourcePermission`. Also test (dry run), activate (only if approved) and run |
| Annonces importées | Review queue, edit, verify now, mark unavailable, and the rank and freshness reasons |
| Doublons | MEDIUM candidates side by side: confirm or reject |
| Résidences | Review queue and edit: classification, gender policy, rooms and prices |
| Tâches | Every job with its status, attempts, cursor, progress, logs, cancel and retry |

Each admin action checks the role again on the server and writes an `AdminReview` row.
Long work is queued and continues after the response (`after()`), so no request blocks on a crawl.

## Public pages

| Route | Contents |
|---|---|
| `/search`, `/rooms`, `/studios`, `/colocation` | One `SearchView`. Host listings first; on `/search`, the student residences of the directory (same rule as `/residences`: all but rejected; filtered by text, city, region, price, verified, available; pinned on the map at their position, or counted in their city's bubble without one); then "Annonces repérées sur d'autres sites": only published advertisements (DISCOVERY_AGENT.md), as cards with a link to the original, "non vérifiée par Bayt-Talib", and the reasons behind the freshness and availability labels |
| `/residences`, `/residences/[slug]`, `/residences/compare` | Directory with filters (text, region, city, kind, room type, maximum price, gender policy (offered only as stated by sources), verified, available now, facilities), detail page and side-by-side comparison of up to 4 |
| `/cities`, `/universities` | Coverage by region, from the database |
| `/collecte` | Who the crawler is, what it collects and never collects, active sources, how to block it or ask for removal |

No external photo is displayed, and the Content-Security-Policy is unchanged.
