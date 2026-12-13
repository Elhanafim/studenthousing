// Private screenshot of an advertisement page, as documentation for the review. Only
// on a source the agent may read (approved and active), only for a page robots.txt
// allows, at the source's pace, and every request the page makes is checked against
// the same SSRF rules as the collector's own requests. The picture is never public.

import { prisma } from "@/lib/prisma";
import type { JobScope } from "../adapters/types";
import { prohibitedReason } from "../compliance";
import { COLLECTOR } from "../config";
import { getRobots } from "../http/robots";
import { assertSafeUrl, resolvesToPublic } from "../http/ssrf";
import { waitForHostSlot } from "../http/throttle";
import { storeImage } from "../media";
import { pageCapturer } from "../screenshots";
import { requireRunnableSource } from "./source-guard";
import { PermanentError, initStats, type HandlerContext, type HandlerResult } from "./types";

export async function captureScreenshotsHandler(ctx: HandlerContext): Promise<HandlerResult> {
  const capture = pageCapturer();
  if (!capture) throw new PermanentError("Capture d'écran indisponible sur ce serveur : lancez le worker avec Playwright installé (docs/collector/DISCOVERY_AGENT.md).");
  const { job, log } = ctx;
  const { source } = await requireRunnableSource(job.sourceId);
  const ids = ((job.scope ?? {}) as JobScope).listingIds ?? [];
  const stats = initStats(job, { captured: 0, robotsRefused: 0, failed: 0 });
  const listings = await prisma.externalListing.findMany({ where: { id: { in: ids }, sourceId: source.id }, select: { id: true, canonicalUrl: true } });
  for (const l of listings) {
    if (ctx.timeLeft() < 60_000) return { kind: "continue", cursor: null, stats };
    const url = assertSafeUrl(l.canonicalUrl);
    const robots = await getRobots(url.origin);
    if (!robots.isAllowed(`${url.pathname}${url.search}`)) {
      stats.robotsRefused = Number(stats.robotsRefused) + 1;
      log.info("Capture refusée par robots.txt", undefined, l.canonicalUrl);
      continue;
    }
    await waitForHostSlot(url.host, Math.max(source.minRequestIntervalMs, COLLECTOR.http.minHostIntervalMs), ctx.deadline);
    try {
      const png = await capture(l.canonicalUrl, {
        userAgent: COLLECTOR.userAgent(),
        timeoutMs: 30_000,
        allowRequest: async (u) => {
          try {
            const target = assertSafeUrl(u);
            return !prohibitedReason(target.hostname) && (await resolvesToPublic(target.hostname));
          } catch {
            return false;
          }
        },
      });
      const stored = await storeImage(png, null);
      await prisma.listingScreenshot.upsert({
        where: { listingId_blobId: { listingId: l.id, blobId: stored.blobId } },
        create: { listingId: l.id, blobId: stored.blobId, method: "AGENT_CAPTURE", pageUrl: l.canonicalUrl, note: `Capture de l'agent (${source.name})` },
        update: {},
      });
      stats.captured = Number(stats.captured) + 1;
    } catch (err) {
      stats.failed = Number(stats.failed) + 1;
      log.warn(`Capture impossible : ${(err as Error).message}`, undefined, l.canonicalUrl);
    }
  }
  return { kind: "done", stats, items: Number(stats.captured) };
}
