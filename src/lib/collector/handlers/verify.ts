import type { AvailabilityStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { AdapterContext, JobScope, VerifyResult } from "../adapters/types";
import { COLLECTOR } from "../config";
import { freshnessBucket } from "../freshness";
import { DeadlineError, RequestBudgetError, SourceHttp } from "../http/source-http";
import { computeRank } from "../ranking";
import { applyVerification, genericVerify } from "../verification";
import { requireRunnableSource } from "./source-guard";
import { initStats, type HandlerContext, type HandlerResult } from "./types";

const CRAWL_METHODS = new Set(["HTML", "JSON_LD", "SITEMAP", "RSS", "PARTNER_FEED", "OFFICIAL_API"]);

export async function verifyHandler(ctx: HandlerContext): Promise<HandlerResult> {
  const { job, log } = ctx;
  const { source, adapter } = await requireRunnableSource(job.sourceId);
  const stats = initStats(job, { checked: 0, ok: 0, gone: 0, rented: 0, expired: 0, errors: 0, robotsBlocked: 0, statusChanged: 0 });
  const http = new SourceHttp(source, ctx.deadline, log);
  const scope = (job.scope ?? {}) as JobScope;
  if (!adapter.verify && !CRAWL_METHODS.has(source.acquisitionMethod)) {
    return { kind: "done", stats: { ...stats, skipped: "Source sans vérification par page" } };
  }
  const actx: AdapterContext = { source, jobId: job.id, deadline: ctx.deadline, cursor: null, scope, http, log, now: new Date(), citySlugs: [] };

  try {
    for (;;) {
      const now = new Date();
      const due = await prisma.externalListing.findMany({
        where: {
          sourceId: source.id,
          ...(scope.listingIds?.length
            ? { id: { in: scope.listingIds }, OR: [{ lastVerifiedAt: null }, { lastVerifiedAt: { lt: job.createdAt } }] }
            : { nextVerificationAt: { lte: now }, availabilityStatus: { notIn: ["REMOVED", "EXPIRED"] as AvailabilityStatus[] } }),
        },
        orderBy: { nextVerificationAt: "asc" },
        take: COLLECTOR.verification.batchSize,
      });
      if (!due.length) break;
      for (const l of due) {
        if (ctx.timeLeft() < 10_000) throw new DeadlineError();
        const r: VerifyResult = adapter.verify ? await adapter.verify(actx, l) : await genericVerify(http, l.canonicalUrl);
        const t = applyVerification(l, r, now, source.verifyIntervalMinutes);
        const freshness = freshnessBucket(l.publishedAt, now);
        const rank = computeRank({
          freshness,
          availability: t.availabilityStatus,
          sourceTrust: source.trustLevel,
          adminApproved: l.reviewStatus === "APPROVED" && !!l.reviewedById,
          completeness: l.completenessScore,
          studentRelevance: l.studentRelevance,
          workingImages: l.imageCount,
          geoPrecision: l.geoPrecision,
        });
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
              freshness,
              rankScore: rank.score,
              rankReasons: rank.reasons as unknown as Prisma.InputJsonValue,
            },
          }),
          prisma.verificationLog.create({
            data: { listingId: l.id, outcome: r.outcome, httpStatus: r.httpStatus ?? null, previousStatus: l.availabilityStatus, newStatus: t.availabilityStatus, reason: r.reason.slice(0, 500), jobId: job.id },
          }),
        ]);
        stats.checked = Number(stats.checked) + 1;
        const key = { OK: "ok", GONE: "gone", RENTED: "rented", EXPIRED: "expired", ERROR: "errors", ROBOTS_BLOCKED: "robotsBlocked" }[r.outcome];
        stats[key] = Number(stats[key]) + 1;
        if (t.changed) stats.statusChanged = Number(stats.statusChanged) + 1;
      }
      await ctx.checkpoint({ done: Number(stats.checked), stats: { ...stats, requests: http.requests } });
      if (scope.listingIds?.length) break;
    }
  } catch (err) {
    if (err instanceof DeadlineError) return { kind: "continue", cursor: null, stats: { ...stats, requests: http.requests } };
    if (err instanceof RequestBudgetError) {
      log.warn("Budget de requêtes atteint : vérifications restantes au prochain passage");
      return { kind: "done", stats: { ...stats, requests: http.requests, budgetReached: true }, items: Number(stats.checked) };
    }
    // Keep the checks and requests made before the failure in the job's count.
    await ctx.checkpoint({ done: Number(stats.checked), stats: { ...stats, requests: http.requests } });
    throw err;
  }
  return { kind: "done", stats: { ...stats, requests: http.requests }, items: Number(stats.checked) };
}
