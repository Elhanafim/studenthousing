// Brings the database schema up to date before `next build`, on production deploys only.
//
// Vercel's build machines can reach the database; this runs there, from vercel.json's
// buildCommand. It does nothing outside VERCEL_ENV=production unless MIGRATE_ON_BUILD=1
// (local rehearsal). Steps, under one advisory lock so the builds of both Vercel projects,
// which share the database, run one after the other:
//   1. A database created before migrations existed (no _prisma_migrations table) must match
//      the 0_init schema exactly, or the build stops here without changing anything. It is
//      then recorded as already at 0_init.
//   2. `prisma migrate deploy` applies the migrations not yet applied.
//   3. The collector seed: regions and cities are updated, missing sources are created, and
//      a review dated in the source registry is applied once to the sources it names. A
//      source an administrator has reviewed or edited keeps their decision.
import { spawnSync } from "node:child_process";
import pg from "pg";

const LOCK_KEY = 727274001;
const BASELINE_SCHEMA = "scripts/baseline/schema-0_init.prisma";

if (process.env.VERCEL_ENV !== "production" && process.env.MIGRATE_ON_BUILD !== "1") {
  console.log("[migrate-on-deploy] Not a production deploy: no database change.");
  process.exit(0);
}

const raw = process.env.DATABASE_URL?.trim();
if (!raw) {
  console.error("[migrate-on-deploy] DATABASE_URL is not set.");
  process.exit(1);
}

/** Migrations need a direct connection: Neon's pooler (PgBouncer) does not keep session locks. */
function directUrl(value) {
  const u = new URL(value);
  u.hostname = u.hostname.replace("-pooler.", ".");
  u.searchParams.delete("channel_binding");
  return u.toString();
}

const url = directUrl(raw);

function run(command, args, env) {
  const r = spawnSync(command, args, { stdio: "inherit", env: { ...process.env, ...env } });
  return r.status ?? 1;
}

function prisma(...args) {
  return run("npx", ["prisma", ...args], { DATABASE_URL: url });
}

function must(status, what) {
  if (status !== 0) throw new Error(`${what} failed (exit ${status})`);
}

const client = new pg.Client({ connectionString: url });
await client.connect();
await client.query("SELECT pg_advisory_lock($1)", [LOCK_KEY]);
try {
  const exists = async (table) =>
    (await client.query("SELECT to_regclass($1) IS NOT NULL AS present", [`public."${table}"`])).rows[0].present;

  if (!(await exists("_prisma_migrations")) && (await exists("Listing"))) {
    console.log("[migrate-on-deploy] Database created before migrations: checking it matches 0_init.");
    const diff = prisma("migrate", "diff", "--from-config-datasource", "--to-schema", BASELINE_SCHEMA, "--exit-code");
    if (diff !== 0) {
      throw new Error(
        diff === 2
          ? "The database does not match the 0_init schema. Nothing was changed; compare it with scripts/baseline/schema-0_init.prisma."
          : `Schema comparison failed (exit ${diff}). Nothing was changed.`,
      );
    }
    must(prisma("migrate", "resolve", "--applied", "0_init"), "Recording 0_init");
  }

  must(prisma("migrate", "deploy"), "prisma migrate deploy");
  must(run("npx", ["tsx", "scripts/collector.ts", "seed"], { DATABASE_URL: raw }), "Collector seed");
  console.log("[migrate-on-deploy] Database up to date.");
} catch (err) {
  console.error(`[migrate-on-deploy] ${err.message}`);
  process.exitCode = 1;
} finally {
  await client.query("SELECT pg_advisory_unlock($1)", [LOCK_KEY]).catch(() => {});
  await client.end();
}
