// Jobs that work on the database only: duplicates, ranking, stale advertisements,
// and the periodic compliance review of every source.

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { computeCompletionScore } from "@/lib/utils/listing";
import { adapterExists, getAdapter } from "../adapters";
import { COLLECTOR } from "../config";
import { evaluateCompliance, prohibitedReason } from "../compliance";
import { dedupeBatch, type DedupeCursor, type DedupeStats } from "../dedupe/run";
import { freshnessBucket } from "../freshness";
import { getRobots } from "../http/robots";
import { assessPendingDrafts, autoPublishDrafts } from "../publication";
import { computeRank } from "../ranking";
import { getWatermark, setWatermark } from "../settings";
import { initStats, type HandlerContext, type HandlerResult } from "./types";

export async function dedupeHandler(ctx: HandlerContext): Promise<HandlerResult> {
  const stats = initStats(ctx.job, { compared: 0, high: 0, medium: 0, linked: 0 });
  let cursor = (ctx.job.cursor as DedupeCursor | null) ?? { since: (await getWatermark("dedupe")) ?? new Date(0).toISOString(), afterId: null };
  const s = stats as unknown as DedupeStats;
  for (;;) {
    const next = await dedupeBatch(cursor, s, ctx.deadline - 10_000);
    if (!next) break;
    cursor = next;
    if (ctx.timeLeft() < 15_000) return { kind: "continue", cursor, stats };
    await ctx.checkpoint({ cursor, stats });
  }
  await setWatermark("dedupe", ctx.job.createdAt.toISOString());
  // Pipeline order: duplicates first, then each fresh draft goes to the state its content supports.
  const assessed = await assessPendingDrafts();
  for (const [k, v] of Object.entries(assessed)) stats[`assessed:${k}`] = v;
  // Then, if automatic publication is on, whatever passes its checks goes online.
  const auto = await autoPublishDrafts();
  if (auto.enabled) {
    stats.autoPublished = auto.published;
    stats.autoPublishedCards = auto.cards;
    stats.autoSkipped = auto.skipped;
    for (const [k, v] of Object.entries(auto.skippedReasons)) stats[`notPublished:${k}`] = v;
  }
  return { kind: "done", stats, items: Number(stats.compared) };
}

export async function rerankHandler(ctx: HandlerContext): Promise<HandlerResult> {
  const stats = initStats(ctx.job, { external: 0, native: 0 });
  const cursor = (ctx.job.cursor as { phase: "external" | "native"; afterId: string | null } | null) ?? { phase: "external", afterId: null };
  const now = new Date();
  const trust = new Map((await prisma.housingSource.findMany({ select: { id: true, trustLevel: true } })).map((s) => [s.id, s.trustLevel]));

  while (cursor.phase === "external") {
    const rows = await prisma.externalListing.findMany({
      where: cursor.afterId ? { id: { gt: cursor.afterId } } : {},
      orderBy: { id: "asc" },
      take: 500,
      select: { id: true, sourceId: true, publishedAt: true, availabilityStatus: true, reviewStatus: true, reviewedById: true, completenessScore: true, studentRelevance: true, imageCount: true, geoPrecision: true },
    });
    for (const l of rows) {
      const freshness = freshnessBucket(l.publishedAt, now);
      const rank = computeRank({
        freshness, availability: l.availabilityStatus, sourceTrust: trust.get(l.sourceId) ?? 50,
        adminApproved: l.reviewStatus === "APPROVED" && !!l.reviewedById, completeness: l.completenessScore,
        studentRelevance: l.studentRelevance, workingImages: l.imageCount, geoPrecision: l.geoPrecision,
      });
      await prisma.externalListing.update({ where: { id: l.id }, data: { freshness, rankScore: rank.score, rankReasons: rank.reasons as unknown as Prisma.InputJsonValue } });
    }
    stats.external = Number(stats.external) + rows.length;
    if (rows.length < 500) {
      cursor.phase = "native";
      cursor.afterId = null;
    } else cursor.afterId = rows[rows.length - 1].id;
    if (ctx.timeLeft() < 15_000) return { kind: "continue", cursor, stats };
  }

  for (;;) {
    const rows = await prisma.listing.findMany({
      where: cursor.afterId ? { id: { gt: cursor.afterId } } : {},
      orderBy: { id: "asc" },
      take: 300,
      select: {
        id: true, title: true, description: true, price: true, neighborhood: true, amenities: true, safetyFeatures: true,
        availableFrom: true, minDuration: true, size: true, createdAt: true, isActive: true, isVerified: true,
        isStudentHost: true, lat: true, images: { select: { url: true } },
      },
    });
    for (const l of rows) {
      const completeness = computeCompletionScore(l);
      const rank = computeRank({
        freshness: freshnessBucket(l.createdAt, now),
        availability: l.isActive ? "AVAILABLE" : "UNAVAILABLE",
        sourceTrust: 90,
        adminApproved: l.isVerified,
        completeness,
        studentRelevance: l.isStudentHost ? 100 : 80,
        workingImages: l.images.length,
        geoPrecision: l.lat != null ? "EXACT" : "NEIGHBORHOOD",
      });
      await prisma.listing.update({ where: { id: l.id }, data: { completenessScore: completeness, rankScore: rank.score, rankedAt: now } });
    }
    stats.native = Number(stats.native) + rows.length;
    if (rows.length < 300) break;
    cursor.afterId = rows[rows.length - 1].id;
    if (ctx.timeLeft() < 15_000) return { kind: "continue", cursor, stats };
  }
  return { kind: "done", stats, items: Number(stats.external) + Number(stats.native) };
}

export type PruneStats = { logs: number; verificationChecks: number; fetchCache: number; robotsCache: number };

/**
 * Deletes working records past their retention period: engine logs, verification
 * checks that changed nothing, and HTTP caches. Never touches a listing, a residence,
 * a source or a check that changed an availability status.
 */
export async function pruneOldRecords(now = new Date()): Promise<PruneStats> {
  const r = COLLECTOR.retention;
  const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);
  const logs = await prisma.collectionLog.deleteMany({
    where: {
      OR: [
        { level: { in: ["DEBUG", "INFO"] }, createdAt: { lt: ago(r.infoLogDays) } },
        { level: { in: ["WARN", "ERROR"] }, createdAt: { lt: ago(r.errorLogDays) } },
      ],
    },
  });
  const verificationChecks = await prisma.$executeRaw`
    DELETE FROM "VerificationLog"
    WHERE "checkedAt" < ${ago(r.unchangedVerificationDays)} AND "previousStatus" = "newStatus"`;
  const fetchCache = await prisma.fetchCache.deleteMany({ where: { fetchedAt: { lt: ago(r.fetchCacheDays) } } });
  const robotsCache = await prisma.robotsCache.deleteMany({ where: { expiresAt: { lt: ago(r.expiredRobotsDays) } } });
  return { logs: logs.count, verificationChecks, fetchCache: fetchCache.count, robotsCache: robotsCache.count };
}

/** Old advertisements nobody has confirmed: expired, and listed for the admin. Also prunes old working records. */
export async function reviewStaleHandler(ctx: HandlerContext): Promise<HandlerResult> {
  const now = new Date();
  const cutoff = new Date(now.getTime() - COLLECTOR.verification.staleAfterDays * 86_400_000);
  const stale = await prisma.externalListing.findMany({
    where: {
      availabilityStatus: { in: ["PENDING_VERIFICATION", "PROBABLY_AVAILABLE", "UNKNOWN"] },
      OR: [{ publishedAt: { lt: cutoff } }, { publishedAt: null, firstSeenAt: { lt: cutoff } }],
      AND: [{ OR: [{ lastSeenAt: { lt: new Date(now.getTime() - 30 * 86_400_000) } }, { lastVerifiedAt: null }] }],
    },
    select: { id: true, availabilityStatus: true },
    take: 2_000,
  });
  for (const l of stale) {
    await prisma.$transaction([
      prisma.externalListing.update({
        where: { id: l.id },
        data: {
          availabilityStatus: "EXPIRED",
          availabilityReason: `Publiée il y a plus de ${COLLECTOR.verification.staleAfterDays} jours sans confirmation récente de la source.`,
          nextVerificationAt: null,
        },
      }),
      prisma.verificationLog.create({
        data: { listingId: l.id, outcome: "EXPIRED", previousStatus: l.availabilityStatus, newStatus: "EXPIRED", reason: "Revue des annonces anciennes", jobId: ctx.job.id },
      }),
    ]);
  }
  const staleResidences = await prisma.residence.count({
    where: { reviewStatus: "APPROVED", OR: [{ lastVerifiedAt: null }, { lastVerifiedAt: { lt: new Date(now.getTime() - 365 * 86_400_000) } }] },
  });
  const pruned = await pruneOldRecords(now);
  return {
    kind: "done",
    stats: {
      expired: stale.length,
      residencesToReverify: staleResidences,
      prunedLogs: pruned.logs,
      prunedVerificationChecks: pruned.verificationChecks,
      prunedFetchCache: pruned.fetchCache,
      prunedRobotsCache: pruned.robotsCache,
    },
    items: stale.length,
  };
}

/** Re-reads robots.txt of crawled sources and re-evaluates every source's decision. */
export async function refreshComplianceHandler(ctx: HandlerContext): Promise<HandlerResult> {
  const stats = { checked: 0, deactivated: 0, robotsChanged: 0 };
  const sources = await prisma.housingSource.findMany();
  for (const s of sources) {
    if (ctx.timeLeft() < 15_000) break;
    stats.checked++;
    const data: Prisma.HousingSourceUpdateInput = {};
    const crawls = ["HTML", "JSON_LD", "SITEMAP", "RSS"].includes(s.acquisitionMethod);
    if (crawls && !prohibitedReason(s.domain)) {
      try {
        const origin = new URL(s.websiteUrl).origin;
        const robots = await getRobots(origin);
        const adapter = getAdapter(s.adapterKey);
        const paths = adapter?.samplePaths?.(s) ?? ["/"];
        const allowed = paths.filter((p) => robots.isAllowed(p));
        const status = robots.state === "unreachable" ? "UNREACHABLE" : allowed.length === paths.length ? "ALLOWED" : allowed.length ? "PARTIAL" : "DISALLOWED";
        if (status !== s.robotsStatus) {
          stats.robotsChanged++;
          await prisma.sourcePermission.create({
            data: { sourceId: s.id, kind: "ROBOTS_CHECK", status, notes: `robots.txt : ${s.robotsStatus} → ${status} (${allowed.length}/${paths.length} chemins autorisés)`, reviewedBy: "system" },
          });
        }
        data.robotsStatus = status;
        data.robotsCheckedAt = new Date();
      } catch (err) {
        ctx.log.warn(`robots.txt de ${s.domain} : ${(err as Error).message}`);
      }
    }
    const merged = { ...s, ...data } as typeof s;
    const decision = evaluateCompliance(merged, adapterExists);
    // Review only ever tightens automatically: approval stays an admin decision.
    if (s.complianceDecision === "APPROVED" && decision.decision !== "APPROVED") {
      data.complianceDecision = decision.decision;
      data.complianceReason = decision.reasons.join(" ");
      if (s.isActive) {
        data.isActive = false;
        stats.deactivated++;
      }
      await prisma.sourcePermission.create({
        data: { sourceId: s.id, kind: "DECISION", status: decision.decision, notes: `Revue périodique : ${decision.reasons.join(" ")}`, reviewedBy: "system" },
      });
    } else if (s.complianceDecision !== "APPROVED" && decision.decision === "BLOCKED" && s.complianceDecision !== "BLOCKED") {
      data.complianceDecision = "BLOCKED";
      data.complianceReason = decision.reasons.join(" ");
    }
    if (Object.keys(data).length) await prisma.housingSource.update({ where: { id: s.id }, data });
  }
  return { kind: "done", stats, items: stats.checked };
}
