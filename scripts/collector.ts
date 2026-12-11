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
 */
import { prisma } from "../src/lib/prisma";
import type { CollectionJobType } from "@prisma/client";
import { enqueueJob } from "../src/lib/collector/queue";
import { runCollectorTick } from "../src/lib/collector/runner";
import { seedGeography, seedSources } from "../src/lib/collector/seed";
import { setPaused } from "../src/lib/collector/settings";
import { getAdapter } from "../src/lib/collector/adapters";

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
    case "worker": {
      const pauseMs = Number(process.env.COLLECTOR_WORKER_IDLE_MS ?? 60_000);
      let stop = false;
      process.on("SIGINT", () => (stop = true));
      process.on("SIGTERM", () => (stop = true));
      while (!stop) {
        const s = await runCollectorTick({ ownerPrefix: "worker" });
        console.log(`[${new Date().toISOString()}] ${s.jobs.length} tâche(s), ${s.planned.length} planifiée(s)${s.paused ? " — collecte en pause" : ""}`);
        if (!s.jobs.length) await new Promise((r) => setTimeout(r, pauseMs));
      }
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
