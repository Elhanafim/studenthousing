# Deploying the collection engine

The engine ships with the app: the same Next.js build, the same database, and one more
Vercel Schedule. These steps were rehearsed on a scratch PostgreSQL 16 database built from `0_init`:
baseline, migrate, seed, then `migrate status` and a schema diff, both clean.

## 1. Environment variables

Set them in Vercel → Project → Settings → Environment Variables (Production), and in
`.env` for the CLI. Never put a secret in a `NEXT_PUBLIC_*` variable.

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes (existing) | Neon pooled connection string |
| `AUTH_SECRET`, `NEXTAUTH_URL` | yes (existing) | Admin sign-in |
| `CRON_SECRET` | **yes** | Already used by `follow-up-emails`. Vercel sends it as `Authorization: Bearer …` to `/api/schedules/collector`. Without it the engine never runs (the route refuses every call and logs why) |
| `APP_URL` | recommended (existing) | Public domain. The crawler's User-Agent points to `<APP_URL>/collecte` |
| `COLLECTOR_HASH_PEPPER` | **recommended** | Secret mixed into the hash of private contacts (`openssl rand -hex 32`). If unset, `AUTH_SECRET` is used. Set it once and do not change it: changing it makes past contact hashes unmatchable for duplicate detection |
| `COLLECTOR_USER_AGENT` | no | Overrides the default `BaytTalibCollector/1.0 (+<APP_URL>/collecte)`. Keep the token `BaytTalibCollector` and a URL that explains the crawler |
| `COLLECTOR_TICK_BUDGET_MS` | no | Time one tick may spend on jobs (default 240000; the route caps it at 270000, under the function's 300 s) |
| `COLLECTOR_HTTP_TIMEOUT_MS`, `COLLECTOR_HTTP_MAX_BYTES` | no | Per-request timeout (20 s) and body cap (5 MB) |
| `OVERPASS_ENDPOINTS` | no | Comma-separated Overpass interpreter URLs, tried in order. Default: overpass-api.de, overpass.private.coffee, maps.mail.ru. Each host must also be in the OpenStreetMap source's `allowedHosts` |
| `BRAVE_SEARCH_API_KEY` | no | Enables the "find candidate sources" job and, with the next variable, search-engine leads in discovery sessions (Brave Search API key, from the Brave Search API dashboard). Without it both are skipped |
| `SEARCH_RESULTS_STORAGE_PERMITTED` | no | Set to `1` only once the Brave plan grants storage rights: leads are stored search results (DISCOVERY_AGENT.md). Without it, sessions run without the search engine |
| `SEARCH_MAX_QUERIES_PER_SESSION` | no | Search queries per session (default 60, at most 500) |
| `MEDIA_MAX_TOTAL_MB` | no | Total size of stored pictures and screenshots, kept in the database (default 300) |
| `PARTNER_<NAME>_TOKEN` | per partner | Bearer token for one partner feed. Its **name** goes in the source config (`tokenEnv`) |
| `COLLECTOR_DEBUG` | no | `1` stores DEBUG lines in `CollectionLog` (verbose) |
| `COLLECTOR_WORKER_IDLE_MS` | no | Pause of the CLI worker when the queue is empty (default 60000) |
| `COLLECTOR_HTTPS_PROXY`, `COLLECTOR_DISABLE_PROXY` | no | Only when outbound traffic must go through a proxy (`HTTPS_PROXY` is honoured by default) |

## 2. Database

The production schema was created without migration history, so `0_init` is a
**baseline**: it describes the schema as it was before this work, and it must be
marked as applied, never run. `20261210000000_collection_engine` only adds:
23 tables, 61 indexes, 5 `CHECK` constraints, foreign keys, and four nullable or defaulted columns on `Listing`.
It drops and rewrites nothing.

**Automatic on production deploys.** `vercel.json` sets the build command to
`node scripts/migrate-on-deploy.mjs && next build`. On a production build only (`VERCEL_ENV=production`),
that script runs steps 2 to 4 below on Vercel's build machine, which can reach the database:
- It holds a Postgres advisory lock, so the builds of the two Vercel projects that share the database run one after the other.
- It uses the direct Neon host (without `-pooler`), as migrations need.
- If production does not match the baseline (`scripts/baseline/schema-0_init.prisma`, the schema at `c61ecb4`), the build stops before any change. The deployment in place stays live.
- Preview builds never touch the database.
- It does not take a backup. The migration only adds, and Neon can restore the branch to a moment before the deploy.

To run the same steps by hand, from a machine with the repository and the production `DATABASE_URL`:

1. **Back up first.** On Neon, create a branch of production (Console → Branches → Create branch), which is an instant copy. Or dump the database:
   ```bash
   pg_dump --format=custom --no-owner --file=backup-$(date +%Y%m%d).dump "$DATABASE_URL"
   ```
2. **Check that production really is the baseline.** Exit code 0 means identical:
   ```bash
   git show c61ecb4:prisma/schema.prisma > /tmp/schema-before.prisma
   npx prisma migrate diff --from-config-datasource --to-schema /tmp/schema-before.prisma --exit-code
   ```
   Exit code 2 means production differs from the baseline. Stop and read the diff (rerun the command without `--exit-code`) before going on.
3. **Mark the baseline and apply the new migration:**
   ```bash
   npx prisma migrate resolve --applied 0_init
   npx prisma migrate deploy
   npx prisma migrate status
   ```
4. **Seed the geography and the source registry.** It is safe to rerun: regions and cities are upserted, and an existing source is never changed, except that a prohibited domain is forced back to blocked:
   ```bash
   npm run collector -- seed
   ```
   Expected output: `regions: 12, cities: 84`, then `created: 30, blocked: 15, active: 2`.

Future schema changes: `npx prisma migrate dev --name <change>` locally and commit the folder.
The next production deploy applies it. For a change that drops or rewrites data, back up the
database before merging.

## 3. Schedule

`vercel.json` already declares the schedule:

```json
"collector-tick": { "schedule": "*/15 * * * *", "path": "/api/schedules/collector" }
```

- New static schedules start **active in production** and inactive in Preview. Deploying is enough.
- On the Hobby plan, every 15 minutes is the shortest interval allowed. Pro can go shorter, but there is no need: each tick works for up to 240 s and resumes from saved cursors.
- Check it in Vercel → Project → Schedules (next run, execution history). "Run Schedule" there triggers a tick by hand.
- The route is public, and `CRON_SECRET` is its only protection. Use a random value of at least 32 characters and rotate it like a password.

### Optional: a long-running worker

On a server that can keep a process alive (a VM, a container), the same engine runs in a loop:

```bash
npm run collector -- worker
```

It shares the database queue with the Vercel ticks. Leases prevent double work, so both
can run at once. On SIGINT or SIGTERM it stops after the tick in progress.

## 4. First run

1. Sign in as an admin, then go to `/admin` → **Pilotage**. The counts come from the database.
2. **Sources**: Wikidata and OpenStreetMap are active. Use **Tester** on each for a dry run (nothing is stored).
3. Wait for the next tick, or run a source now from its page. **Tâches** shows each job's progress (tiles done / 138 for OSM), its attempts and its logs.
4. **Résidences**: review what OSM brought. Only residences with a student classification other than `NOT_CONFIRMED` were auto-approved. Everything else waits for you.
5. The public pages update as soon as rows are approved: `/residences`, `/universities`, `/cities`.

From the CLI (same database):

```bash
npm run collector -- run wikidata
```

```bash
npm run collector -- run openstreetmap DISCOVER_RESIDENCES
```

```bash
npm run collector -- report
```

`report` prints JSON counts measured in the database.

## 5. Monitoring

| Where | What to watch |
|---|---|
| `/admin` → Pilotage | Failed jobs, jobs retrying, the last successful run per source, pause state |
| `/admin` → Tâches | `lastError`, attempts, and logs per job (`CollectionLog`, contacts redacted) |
| Vercel → Logs | One line per tick: `[collector] Tick finished: {…}`. Also `CRON_SECRET is not set` if the secret is missing |
| Vercel → Schedules | Execution history of `collector-tick` (a 401 means a wrong or missing `CRON_SECRET`) |
| Database | `select type, status, count(*) from "CollectionJob" group by 1,2;` |

What normally happens: Overpass servers fail often, and a job then retries with backoff
(5 min, doubling, up to 24 h). A job that exhausts its attempts is `FAILED`. **Relancer**
in Tâches requeues it with its saved cursor, so it resumes where it stopped.

## 6. Stopping or rolling back

- **Pause everything:** Pilotage → *Mettre la collecte en pause* (or `npm run collector -- pause`). Ticks still run, but they plan and execute nothing.
- **Stop one source:** deactivate it. Its listings leave the public pages at once.
- **Remove the schedule:** delete `collector-tick` from `vercel.json` and redeploy.
- **Code rollback:** the migration is additive. Older code ignores the new tables and columns, so redeploying a previous build is safe without touching the database. To remove the tables as well, restore the backup taken in step 2.1.

## 7. The discovery agent (December 2026)

- **Migration** `20261213120000_discovery_agent` is additive and is applied by the
  next production deploy, like the others (section 2). It adds the draft workflow,
  sessions, change records, media and publication reviews, and a database trigger
  that refuses to publish an advertisement without an administrator. Its backfill
  keeps advertisements an administrator approved as published, and returns those
  approved automatically to review.
- **Scheduling** needs nothing new: the `collector-tick` schedule starts the
  scheduled sessions. Their cadence, and switching them off, is in
  `/admin/discovered-listings/sessions`.
- **Agent screenshots** need a long-running worker with Playwright:
  ```bash
  npm i playwright && npx playwright install chromium
  ```
  ```bash
  npm run collector -- worker
  ```
  Without it, screenshot jobs wait in the queue; uploads by administrators work anywhere.
- **From the command line**: `npm run collector -- session LISTINGS` starts a session,
  runs it to the end and prints its report (modes in DISCOVERY_AGENT.md).
