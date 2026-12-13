// Reads known advertisement pages (search leads, submitted URLs) on an approved source,
// with the same robots.txt, pace and host checks as any collection. The page's
// schema.org data, or failing that its meta tags, completes the same draft row.

import { prisma } from "@/lib/prisma";
import type { JobScope } from "../adapters/types";
import { jsonLd } from "../extract/html";
import { listingFromJsonLd, listingFromMeta } from "../extract/structured";
import { GeoIndex } from "../geo/index";
import { DeadlineError, RequestBudgetError, RobotsDisallowedError, SourceHttp } from "../http/source-http";
import { ingestListing } from "../pipeline/ingest";
import { enqueueJob } from "../queue";
import { requireRunnableSource } from "./source-guard";
import { initStats, type HandlerContext, type HandlerResult } from "./types";

async function backToDiscovered(id: string, reason: string) {
  await prisma.externalListing.updateMany({ where: { id, draftStatus: "COLLECTING" }, data: { draftStatus: "DISCOVERED", draftReason: reason } });
}

export async function collectUrlHandler(ctx: HandlerContext): Promise<HandlerResult> {
  const { job, log } = ctx;
  const { source } = await requireRunnableSource(job.sourceId);
  const ids = ((job.scope ?? {}) as JobScope).listingIds ?? [];
  const stats = initStats(job, { created: 0, updated: 0, unchanged: 0, rejected: 0, unreadable: 0, refused: 0, requests: 0 });
  const listings = await prisma.externalListing.findMany({
    where: { id: { in: ids }, sourceId: source.id, draftStatus: { in: ["DISCOVERED", "COLLECTING"] } },
    select: { id: true, canonicalUrl: true },
  });
  const geo = await GeoIndex.load();
  const http = new SourceHttp(source, ctx.deadline, log);
  let done = Number(job.progressDone) || 0;
  try {
    for (const l of listings.slice(done)) {
      let res;
      try {
        res = await http.get(l.canonicalUrl);
      } catch (err) {
        if (err instanceof RobotsDisallowedError) {
          stats.refused = Number(stats.refused) + 1;
          await backToDiscovered(l.id, "robots.txt interdit cette page : elle n'est pas lue. Complétez les faits à la main.");
          done++;
          continue;
        }
        throw err;
      }
      if (res.status !== 200) {
        stats.unreadable = Number(stats.unreadable) + 1;
        await backToDiscovered(l.id, `Page non lue (HTTP ${res.status}).`);
      } else {
        const html = res.text();
        const raw = listingFromJsonLd(jsonLd(html), l.canonicalUrl, new Date()) ?? listingFromMeta(html, l.canonicalUrl, new Date());
        if (!raw) {
          stats.unreadable = Number(stats.unreadable) + 1;
          await backToDiscovered(l.id, "Aucune donnée lisible sur la page.");
        } else {
          raw.url = l.canonicalUrl; // complete this draft, never a second row
          const out = await ingestListing(raw, { source, geo, log, sessionId: job.sessionId, jobId: job.id });
          if (out.status === "rejected") {
            stats.rejected = Number(stats.rejected) + 1;
            await prisma.externalListing.updateMany({
              where: { id: l.id, draftStatus: "COLLECTING" },
              data: { draftStatus: "NEEDS_CORRECTION", draftReason: `Écartée à la lecture : ${out.reason}.` },
            });
          } else stats[out.status] = Number(stats[out.status]) + 1;
        }
      }
      done++;
      await ctx.checkpoint({ done, total: listings.length, stats: { ...stats, requests: Number(stats.requests) + http.requests } });
    }
  } catch (err) {
    if (err instanceof DeadlineError) return { kind: "continue", cursor: null, done, total: listings.length, stats: { ...stats, requests: Number(stats.requests) + http.requests } };
    if (!(err instanceof RequestBudgetError)) throw err;
    log.warn("Budget de requêtes atteint : pages restantes au prochain passage");
  }
  stats.requests = Number(stats.requests) + http.requests;
  if (!job.sessionId && Number(stats.created) + Number(stats.updated) > 0) await enqueueJob({ type: "DEDUPE", triggeredBy: `job:${job.id}`, priority: 1 });
  return { kind: "done", stats, items: done };
}
