/**
 * Command line for the collection engine. Reads DATABASE_URL (and the collector's
 * optional variables) from the environment or .env.
 *
 *   npm run collector -- seed                 regions, cities and the source registry
 *   npm run collector -- tick                 one scheduled pass (same as the Vercel schedule)
 *   npm run collector -- worker               passes in a loop, for a long-running server
 *   npm run collector -- run <source> [type]  queue a job for one source and run it now
 *   npm run collector -- test <source>        compliance checks and a dry run (nothing stored)
 *   npm run collector -- pause | resume
 *   npm run collector -- report               counts measured in the database
 *   npm run collector -- session [mode] [arg]  start a discovery session and run it to the end:
 *        mode ALL | LISTINGS | RESIDENCES | RECENT [days] | RETRY | SOURCE <key> | CITY <name> | REGION <slug>
 *
 * The worker registers a Playwright page capturer when Playwright is installed, so
 * agent screenshots (CAPTURE_SCREENSHOTS jobs) run there and nowhere else.
 */
import { prisma } from "../src/lib/prisma";
import type { CollectionJobType } from "@prisma/client";
import { enqueueJob } from "../src/lib/collector/queue";
import { runCollectorTick } from "../src/lib/collector/runner";
import { seedGeography, seedSources } from "../src/lib/collector/seed";
import { setPaused } from "../src/lib/collector/settings";
import { getAdapter } from "../src/lib/collector/adapters";
import { registerPageCapturer } from "../src/lib/collector/screenshots";
import { SESSION_MODES, measureSession, startSession, type SessionMode } from "../src/lib/collector/sessions";

const [, , command, ...args] = process.argv;

function fail(message: string): never {
  console.error(`❌ ${message}`);
  process.exit(1);
}

async function sourceByKey(key: string | undefined) {
  if (!key) fail("Indiquez la clé de la source (voir « report »).");
  const s = await prisma.housingSource.findUnique({ where: { key } });
  if (!s) fail(`Source « ${key} » introuvable.`);
  return s;
}

async function runUntilDone(jobId: string) {
  for (let pass = 1; pass <= 200; pass++) {
    const summary = await runCollectorTick({ ownerPrefix: "cli", plan: false, jobId, budgetMs: 280_000 });
    for (const j of summary.jobs) console.log(`  passage ${pass} : ${j.type} → ${j.outcome} (${Math.round(j.ms / 1000)} s)${j.error ? ` — ${j.error}` : ""}`);
    const job = await prisma.collectionJob.findUniqueOrThrow({ where: { id: jobId } });
    if (job.status === "SUCCEEDED" || job.status === "FAILED" || job.status === "CANCELLED") return job;
    const wait = Math.max(0, job.runAfter.getTime() - Date.now());
    if (wait > 0) {
      if (wait > 10 * 60_000) return job;
      console.log(`  nouvel essai dans ${Math.round(wait / 1000)} s`);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
  return prisma.collectionJob.findUniqueOrThrow({ where: { id: jobId } });
}

async function report() {
  const [sources, regions, cities, universities, residences, listings, jobs] = await Promise.all([
    prisma.housingSource.groupBy({ by: ["complianceDecision", "isActive"], _count: true }),
    prisma.region.count(),
    prisma.city.count(),
    prisma.university.count(),
    prisma.residence.groupBy({ by: ["reviewStatus", "kind"], _count: true }),
    prisma.externalListing.groupBy({ by: ["reviewStatus", "availabilityStatus"], _count: true }),
    prisma.collectionJob.groupBy({ by: ["type", "status"], _count: true }),
  ]);
  const universitiesWithCity = await prisma.university.count({ where: { cityId: { not: null } } });
  const residencesByRegion = await prisma.residence.groupBy({ by: ["regionId"], _count: true });
  const regionNames = new Map((await prisma.region.findMany()).map((r) => [r.id, r.name]));
  console.log(JSON.stringify({
    measuredAt: new Date().toISOString(),
    sources,
    geography: { regions, cities },
    universities: { total: universities, withCity: universitiesWithCity },
    residences,
    residencesByRegion: residencesByRegion.map((r) => ({ region: r.regionId ? regionNames.get(r.regionId) : null, count: r._count })),
    externalListings: listings,
    jobs,
  }, null, 2));
}

/** The few Playwright calls used here (Playwright is optional, so it is not a dependency). */
type Route = { request(): { url(): string }; continue(): Promise<void>; abort(): Promise<void> };
type Page = { goto(url: string, o: { waitUntil: string; timeout: number }): Promise<unknown>; screenshot(o: Record<string, unknown>): Promise<Buffer> };
type Context = { route(p: string, h: (r: Route) => Promise<void>): Promise<void>; newPage(): Promise<Page>; close(): Promise<void> };
type Browser = { newContext(o: Record<string, unknown>): Promise<Context>; close(): Promise<void> };

async function registerPlaywright(): Promise<Browser | null> {
  const name = "playwright";
  let chromium: { launch(o?: Record<string, unknown>): Promise<Browser> };
  try {
    chromium = ((await import(name)) as { chromium: typeof chromium }).chromium;
  } catch {
    console.log("Playwright absent : les captures d'écran par l'agent restent en file.");
    return null;
  }
  const browser = await chromium.launch();
  registerPageCapturer(async (url, opts) => {
    const context = await browser.newContext({ userAgent: opts.userAgent, viewport: { width: 1280, height: 1000 }, serviceWorkers: "block", acceptDownloads: false });
    try {
      await context.route("**/*", async (route) => ((await opts.allowRequest(route.request().url())) ? route.continue() : route.abort()));
      const page = await context.newPage();
      await page.goto(url, { waitUntil: "load", timeout: opts.timeoutMs });
      return await page.screenshot({ type: "jpeg", quality: 70, fullPage: true, clip: { x: 0, y: 0, width: 1280, height: 3000 } });
    } finally {
      await context.close();
    }
  });
  console.log("Captures d'écran par l'agent : activées (Playwright).");
  return browser;
}

async function runSession(args: string[]) {
  const mode = (args[0] ?? "ALL").toUpperCase() as SessionMode;
  if (!(mode in SESSION_MODES)) fail(`Mode inconnu : ${mode}. Modes : ${Object.keys(SESSION_MODES).join(", ")}`);
  let sourceId: string | undefined;
  let cityId: string | undefined;
  let regionId: string | undefined;
  let recentDays: number | undefined;
  if (mode === "SOURCE") sourceId = (await sourceByKey(args[1])).id;
  if (mode === "CITY") cityId = (await prisma.city.findFirst({ where: { name: { equals: args[1] ?? "", mode: "insensitive" } } }))?.id ?? fail(`Ville « ${args[1]} » introuvable.`);
  if (mode === "REGION") regionId = (await prisma.region.findUnique({ where: { slug: args[1] ?? "" } }))?.id ?? fail(`Région « ${args[1]} » introuvable.`);
  if (mode === "RECENT") recentDays = Number(args[1]) || 7;
  const r = await startSession({ mode, trigger: "MANUAL", triggeredBy: "cli", sourceId, cityId, regionId, recentDays });
  if (!r.ok) fail(r.error);
  const s = r.session;
  console.log(`Session n° ${s.number} (${s.id}) : ${s.label}${r.created ? "" : " — déjà en cours"}`);
  console.log(JSON.stringify(s.plan, null, 2));
  for (let pass = 1; pass <= 500; pass++) {
    const cur = await prisma.collectionSession.findUniqueOrThrow({ where: { id: s.id } });
    if (cur.status === "COMPLETED" || cur.status === "CANCELLED") break;
    const summary = await runCollectorTick({ ownerPrefix: "cli", plan: false, budgetMs: 280_000 });
    for (const j of summary.jobs) console.log(`  passage ${pass} : ${j.type} → ${j.outcome} (${Math.round(j.ms / 1000)} s)${j.error ? ` — ${j.error}` : ""}`);
    if (!summary.jobs.length) {
      const next = await prisma.collectionJob.findFirst({ where: { sessionId: s.id, status: "QUEUED" }, orderBy: { runAfter: "asc" } });
      const wait = next ? next.runAfter.getTime() - Date.now() : 0;
      if (wait > 10 * 60_000) {
        console.log(`Prochain essai dans ${Math.round(wait / 60_000)} min : la session continuera au prochain passage planifié.`);
        break;
      }
      if (wait > 0) await new Promise((res) => setTimeout(res, wait));
    }
  }
  const final = await prisma.collectionSession.findUniqueOrThrow({ where: { id: s.id } });
  console.log(`Statut : ${final.status}`);
  console.log(JSON.stringify(final.report ?? (await measureSession(s.id)), null, 2));
}

async function main() {
  switch (command) {
    case "seed": {
      console.log("Géographie :", await seedGeography());
      console.log("Sources :", await seedSources());
      break;
    }
    case "tick": {
      console.log(JSON.stringify(await runCollectorTick({ ownerPrefix: "cli" }), null, 2));
      break;
    }
    case "session":
      await runSession(args);
      break;
    case "worker": {
      const browser = await registerPlaywright();
      const pauseMs = Number(process.env.COLLECTOR_WORKER_IDLE_MS ?? 60_000);
      let stop = false;
      process.on("SIGINT", () => (stop = true));
      process.on("SIGTERM", () => (stop = true));
      while (!stop) {
        const s = await runCollectorTick({ ownerPrefix: "worker" });
        console.log(`[${new Date().toISOString()}] ${s.jobs.length} tâche(s), ${s.planned.length} planifiée(s)${s.paused ? " — collecte en pause" : ""}`);
        if (!s.jobs.length) await new Promise((r) => setTimeout(r, pauseMs));
      }
      await browser?.close();
      break;
    }
    case "run":
    case "test": {
      const source = await sourceByKey(args[0]);
      const adapter = getAdapter(source.adapterKey);
      const type = (command === "test"
        ? "TEST_SOURCE"
        : args[1] ?? (adapter?.produces[0] === "listings" ? "DISCOVER_LISTINGS" : adapter?.produces[0] === "residences" ? "DISCOVER_RESIDENCES" : "SYNC_UNIVERSITIES")) as CollectionJobType;
      const { job } = await enqueueJob({ type, sourceId: source.id, triggeredBy: "cli", priority: 10, maxAttempts: 3 });
      console.log(`Tâche ${job.id} (${type}) pour ${source.name}`);
      const final = await runUntilDone(job.id);
      console.log(`Statut : ${final.status}${final.lastError ? ` — ${final.lastError}` : ""}`);
      console.log(JSON.stringify(final.stats, null, 2));
      break;
    }
    case "pause":
    case "resume":
      await setPaused(command === "pause", null, args.join(" ") || undefined);
      console.log(command === "pause" ? "Collecte en pause." : "Collecte reprise.");
      break;
    case "report":
      await report();
      break;
    default:
      fail("Commande inconnue. Voir l'en-tête de scripts/collector.ts.");
  }
}

main()
  .catch((err) => {
    console.error(`❌ ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  })
  // The pg pool keeps the event loop alive: exit explicitly once disconnected.
  .finally(() => prisma.$disconnect().finally(() => process.exit(process.exitCode ?? 0)));
