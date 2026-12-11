# Maintaining the collection engine

## Routine

| When | Task | Where |
|---|---|---|
| Daily | Look at failed jobs; relaunch or read the logs | `/admin` → Tâches |
| A few times a week | Review pending imported listings and residences | Annonces importées, Résidences |
| Weekly | Confirm or reject MEDIUM duplicates | Doublons |
| Weekly (automatic) | `REVIEW_STALE` expires old unconfirmed listings and prunes old logs and caches. `REFRESH_COMPLIANCE` re-reads robots.txt | Tâches (stats on each job) |
| Monthly | Re-read the terms of each active source and of each pending candidate; record changes in the source | Sources |
| On request | Removal and opt-out requests (see below) | Sources, Annonces importées |

## Adding a source

1. **Check whether it is allowed.** If its domain is in `PROHIBITED_DOMAINS` (`src/lib/collector/compliance.ts`), the only route is a written agreement (a partner feed). Go to step 5.
2. **Look for an official route first:** an API, an RSS feed, a sitemap with schema.org data, or a partner programme. Prefer it to reading pages.
3. **Read robots.txt** for the token `BaytTalibCollector` and for `*`. **Read the terms.** Record what you read in the source:
   - `robotsStatus`, plus notes;
   - `termsStatus`, `termsUrl`, plus notes;
   - `permissionStatus` (`GRANTED` needs evidence: who, when, a reference);
   - `contentPolicy` (how much text may be shown);
   - `imagePolicy` (keep `NONE` unless the agreement or licence covers photos).
4. **Configure an adapter** (SOURCES.md lists them):
   - set `allowedHosts`;
   - set `minRequestIntervalMs` (5000 or more for a small site);
   - set `maxRequestsPerRun`;
   - set the cadence.
5. **Save.** The decision is recomputed on save, and the reasons are shown next to it. Only `APPROVED` sources can be activated; the database refuses anything else.
6. **Tester** (a dry run: nothing is stored). Check the extracted titles, prices, cities and, above all, publication dates. If no date is found, the freshness label will say *Date de publication inconnue*, which is honest but less useful.
7. Activate, then watch the first run in Tâches.

Never add a source by turning a blocked one into "MANUAL" or by changing its domain.
The prohibited list is the guard rail. Removing an entry is a reviewed code change with the agreement as evidence.

## Removal and opt-out requests

The `/collecte` page lists three routes: block the robot in robots.txt, write to the support address, or offer an official feed.

- **A site blocks us in robots.txt.** Nothing to do: the next request reads it (one-day cache), and the weekly compliance refresh deactivates the source. To act at once: Sources → the source → deactivate.
- **A site asks us to stop.** Set `permissionStatus` to `DENIED` with the date and the message as evidence. The source is blocked at once, and its listings leave the public pages.
- **One listing must be removed** (the advertiser or the site asks): Annonces importées → the listing → *Rejeter*. It leaves the public pages; the row stays with the decision in `AdminReview`.
- **Personal data request:** private contacts are stored only as a one-way hash, with nothing to return or erase beyond rejecting the listing. Business contacts (name, phone, email) are stored in clear: reject the listing, then clear `contactName`, `contactPhone` and `contactEmail` on its row (the admin edit form does not cover contacts yet).

## Overpass (OpenStreetMap) outages

Public Overpass servers are run by volunteers and fail often (COLLECTION_REPORT.md).
The adapter tries each server in `OVERPASS_ENDPOINTS` in order. It prefers a server
with data to one with an empty answer, pauses 20 s and tries again once, and finally
leaves the job to retry with backoff from the tile where it stopped. If every server
stays down, the weekly run simply happens later. Do not raise the pace to catch up.

An empty answer from a server cannot be told apart from an area with no mapped
residence. Tiles that came back empty are covered again by the next weekly run.

## Tuning

| Setting | Where | Default |
|---|---|---|
| Cadences | `CollectorSetting` key `schedule` (admin) or `COLLECTOR.schedule` | see ARCHITECTURE.md |
| Freshness buckets | `COLLECTOR.freshnessHours` | 24 h / 3 / 7 / 15 / 30 days |
| Availability | `COLLECTOR.verification` | 3 "gone" answers over ≥ 48 h before `REMOVED`; 6 errors before `UNKNOWN`; listings expire after 90 days without confirmation |
| Duplicates | `COLLECTOR.dedupe` | HIGH ≥ 0.85, MEDIUM ≥ 0.60, price tolerance 12% |
| Ranking weights | `src/lib/collector/ranking.ts` | 35 / 20 / 15 / 10 / 10 / 5 / 5 |
| Retention | `COLLECTOR.retention` | info logs 90 days, warnings and errors 365, unchanged checks 180, fetch cache 90, expired robots.txt copies 30 |
| Per source | Sources tab | pace, request cap, cadence, verification interval, trust level, auto-approval |

Keep auto-approval for sources whose data are structured and reliable (open data, a partner's feed).

## Writing an adapter

An adapter is an object `{ key, label, description, produces, configSchema?, samplePaths?, discover, verify?, test? }`
in `src/lib/collector/adapters/`, registered in `adapters/index.ts`. Its rules:

- Fetch only through `ctx.http`. It enforces robots.txt, pace, SSRF rules, size limits and the source's `allowedHosts`.
- `yield` raw items as they come, plus `checkpoint` items with a cursor, so a long run can resume on the next tick. Stop when `ctx.timeLeft()` runs low.
- Fill only what the source states. Leave a field `null` rather than guessing; the pipeline never fills a gap.
- Give the publication date with the field it came from (`extraction.dateField`).
- Add a test with a recorded fixture in `tests/collector/extract.test.ts`. Never make a test depend on the live site.

## Tests

```bash
npm test
```

That runs the unit tests and skips the database tests. For the whole suite, including the
end-to-end run against a local fixture site, use a throwaway database whose name contains `test`:

```bash
DATABASE_URL=postgresql://postgres@localhost:5432/shm_test NODE_ENV=test npm test
```

That database is **wiped** by the suite. Never point it at production. As a safeguard, the database
tests are skipped unless the database name contains `test` **and** `NODE_ENV=test` is set. No test
writes fixtures to a real database, and no test calls a real website.

## Where things are

| Path | Contents |
|---|---|
| `src/lib/collector/` | Engine: config, compliance, queue, runner, scheduler, HTTP, normalization, pipeline, dedupe, ranking, adapters, handlers |
| `src/lib/actions/collector.ts` | Admin server actions (each one re-checks the admin role) |
| `src/components/admin/collector/` | Admin tabs |
| `src/lib/queries/` | Public queries (external listings, residences) |
| `src/app/api/schedules/collector/route.ts` | Schedule entry point |
| `scripts/collector.ts` | CLI: `seed`, `tick`, `worker`, `run`, `test`, `pause`, `resume`, `report` |
| `tests/collector/` | Test suite |
| `docs/collector/` | This documentation |
