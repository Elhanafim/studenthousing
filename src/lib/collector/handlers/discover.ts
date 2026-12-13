import type { CollectionJob } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { AdapterContext, JobScope, Produces } from "../adapters/types";
import { GeoIndex } from "../geo/index";
import { DeadlineError, RequestBudgetError, SourceHttp } from "../http/source-http";
import { ingestListing } from "../pipeline/ingest";
import { ingestResidence } from "../pipeline/residences";
import { ingestUniversity } from "../pipeline/universities";
import { canonicalizeUrl, urlHash } from "../pipeline/url";
import { enqueueJob } from "../queue";
import { applyVerification } from "../verification";
import { requireRunnableSource } from "./source-guard";
import { initStats, PermanentError, type HandlerContext, type HandlerResult } from "./types";

const PRODUCES: Record<string, Produces> = {
  DISCOVER_LISTINGS: "listings",
  DISCOVER_RESIDENCES: "residences",
  SYNC_UNIVERSITIES: "universities",
};

export async function discoverHandler(ctx: HandlerContext): Promise<HandlerResult> {
  const { job, log } = ctx;
  const what = PRODUCES[job.type];
  const { source, adapter } = await requireRunnableSource(job.sourceId);
  if (!adapter.produces.includes(what)) throw new PermanentError(`L'adaptateur ${adapter.key} ne produit pas de ${what}`);

  const stats = initStats(job, { created: 0, updated: 0, unchanged: 0, rejected: 0, seen: 0, itemErrors: 0, requests: 0 });
  const rejections: Record<string, number> = {};
  const geo = await GeoIndex.load();
  const http = new SourceHttp(source, ctx.deadline, log);
  const scope = (job.scope ?? {}) as JobScope;
  let cursor: unknown = job.cursor ?? null;
  let done = job.progressDone;
  let total: number | null = job.progressTotal;

  const actx: AdapterContext = {
    source,
    jobId: job.id,
    deadline: ctx.deadline,
    cursor,
    scope,
    http,
    log,
    now: new Date(),
    citySlugs: source.supportedCities,
  };

  const finishStats = () => {
    stats.requests = (Number(stats.requests) || 0) + http.requests;
    http.requests = 0;
    for (const [k, v] of Object.entries(rejections)) stats[`rejected:${k}`] = (Number(stats[`rejected:${k}`]) || 0) + v;
    for (const k of Object.keys(rejections)) delete rejections[k];
    return stats;
  };

  try {
    for await (const ev of adapter.discover(actx, what)) {
      try {
        if (ev.kind === "checkpoint") {
          cursor = ev.cursor;
          if (ev.done != null) done = ev.done;
          if (ev.total != null) total = ev.total;
          await ctx.checkpoint({ cursor, done, total, stats: finishStats() });
        } else if (ev.kind === "seen") {
          const canonical = canonicalizeUrl(ev.url);
          if (canonical) {
            await prisma.externalListing.updateMany({ where: { sourceId: source.id, urlHash: urlHash(canonical) }, data: { lastSeenAt: new Date() } });
            stats.seen = Number(stats.seen) + 1;
          }
        } else {
          const out =
            ev.kind === "listing"
              ? await ingestListing(ev.item, { source, geo, log, sessionId: job.sessionId, jobId: job.id })
              : ev.kind === "residence"
                ? await ingestResidence(ev.item, { source, geo })
                : await ingestUniversity(ev.item, { source, geo });
          if (out.status === "rejected") {
            stats.rejected = Number(stats.rejected) + 1;
            rejections[out.reason] = (rejections[out.reason] ?? 0) + 1;
          } else stats[out.status] = Number(stats[out.status]) + 1;
        }
      } catch (err) {
        if (err instanceof DeadlineError || err instanceof RequestBudgetError) throw err;
        stats.itemErrors = Number(stats.itemErrors) + 1;
        log.error(`Erreur sur un élément : ${(err as Error).message}`);
        if (Number(stats.itemErrors) > 50) throw new Error("Trop d'erreurs d'extraction : exécution interrompue");
      }
      if (ctx.timeLeft() < 8_000) {
        log.info("Temps alloué écoulé : reprise au prochain passage");
        return { kind: "continue", cursor, stats: finishStats(), done, total };
      }
    }
  } catch (err) {
    if (err instanceof DeadlineError) {
      log.info("Temps alloué écoulé : reprise au prochain passage");
      return { kind: "continue", cursor, stats: finishStats(), done, total };
    }
    if (err instanceof RequestBudgetError) {
      log.warn(`Budget de ${source.maxRequestsPerRun} requêtes atteint : la suite au prochain passage planifié`);
      stats.budgetReached = true;
    } else {
      // Keep the requests made before the failure in the job's count.
      await ctx.checkpoint({ cursor: cursor ?? undefined, done, total, stats: finishStats() });
      throw err;
    }
  }

  finishStats();
  const items = Number(stats.created) + Number(stats.updated) + Number(stats.unchanged);
  await prisma.housingSource.update({ where: { id: source.id }, data: { lastDiscoveryAt: new Date() } });

  if (what === "listings") {
    // A session runs duplicate detection once, after all its sources (sessions.ts).
    if (!job.sessionId && Number(stats.created) + Number(stats.updated) > 0) {
      await enqueueJob({ type: "DEDUPE", triggeredBy: `job:${job.id}`, priority: 1 });
    }
    const cfg = (source.config ?? {}) as { feedIsComplete?: boolean };
    if (cfg.feedIsComplete && !stats.budgetReached && Number(stats.itemErrors) === 0 && items > 0) {
      stats.markedGone = await markUnseenAsGone(job, source.id, source.verifyIntervalMinutes);
    }
  }
  return { kind: "done", stats, items };
}

/** For a complete feed: advertisements absent from a full run count as one "gone" check. */
async function markUnseenAsGone(job: CollectionJob, sourceId: string, verifyIntervalMinutes: number): Promise<number> {
  const missing = await prisma.externalListing.findMany({
    where: { sourceId, lastSeenAt: { lt: job.createdAt }, availabilityStatus: { notIn: ["REMOVED", "EXPIRED"] } },
    take: 2_000,
  });
  const now = new Date();
  for (const l of missing) {
    const t = applyVerification(l, { outcome: "GONE", reason: "absente du flux complet" }, now, verifyIntervalMinutes);
    await prisma.$transaction([
      prisma.externalListing.update({
        where: { id: l.id },
        data: {
          availabilityStatus: t.availabilityStatus,
          availabilityReason: t.availabilityReason,
          consecutiveGoneChecks: t.consecutiveGoneChecks,
          goneSince: t.goneSince,
          consecutiveErrorChecks: t.consecutiveErrorChecks,
          lastVerifiedAt: t.lastVerifiedAt ?? undefined,
          nextVerificationAt: t.nextVerificationAt,
        },
      }),
      prisma.verificationLog.create({
        data: { listingId: l.id, outcome: "GONE", previousStatus: l.availabilityStatus, newStatus: t.availabilityStatus, reason: "Absente du flux complet du partenaire", jobId: job.id },
      }),
    ]);
  }
  return missing.length;
}
