// Downloads the pictures of advertisements, only from a source whose image policy is
// STORE (a written agreement or an open licence recorded on the source). Each file is
// validated and re-encoded (media.ts) and stored once, however many listings use it.

import { prisma } from "@/lib/prisma";
import { DeadlineError, RequestBudgetError, RobotsDisallowedError, SourceHttp } from "../http/source-http";
import { MediaError, storeImage } from "../media";
import { requireRunnableSource } from "./source-guard";
import { PermanentError, initStats, type HandlerContext, type HandlerResult } from "./types";

export async function collectImagesHandler(ctx: HandlerContext): Promise<HandlerResult> {
  const { job, log } = ctx;
  const { source } = await requireRunnableSource(job.sourceId);
  if (source.imagePolicy !== "STORE") throw new PermanentError(`La politique d'images de ${source.name} n'autorise pas la copie des photos.`);
  const stats = initStats(job, { stored: 0, refused: 0, broken: 0, requests: 0 });
  const http = new SourceHttp(source, ctx.deadline, log);
  try {
    for (;;) {
      const batch = await prisma.externalListingImage.findMany({
        where: { origin: "SOURCE", blobId: null, status: { in: ["UNCHECKED", "OK"] }, listing: { sourceId: source.id } },
        take: 25,
        orderBy: { collectedAt: "asc" },
      });
      if (!batch.length) break;
      for (const img of batch) {
        try {
          const res = await http.get(img.url, { maxBytes: 4 * 1024 * 1024 });
          if (res.status !== 200) {
            await prisma.externalListingImage.update({ where: { id: img.id }, data: { status: "BROKEN", checkedAt: new Date() } });
            stats.broken = Number(stats.broken) + 1;
            continue;
          }
          const s = await storeImage(res.body, null);
          await prisma.externalListingImage.update({
            where: { id: img.id },
            data: { blobId: s.blobId, thumbBlobId: s.thumbBlobId, sha256: s.sha256, mimeType: s.mime, bytes: s.bytes, width: s.width, height: s.height, status: "OK", checkedAt: new Date() },
          });
          stats.stored = Number(stats.stored) + 1;
        } catch (err) {
          if (err instanceof DeadlineError || err instanceof RequestBudgetError) throw err;
          const blocked = err instanceof RobotsDisallowedError || err instanceof MediaError;
          await prisma.externalListingImage.update({ where: { id: img.id }, data: { status: blocked ? "BLOCKED" : "BROKEN", checkedAt: new Date() } });
          stats[blocked ? "refused" : "broken"] = Number(stats[blocked ? "refused" : "broken"]) + 1;
          log.debug(`Photo non conservée : ${(err as Error).message}`, undefined, img.url);
        }
      }
      await ctx.checkpoint({ stats: { ...stats, requests: Number(stats.requests) + http.requests } });
    }
  } catch (err) {
    if (err instanceof DeadlineError) return { kind: "continue", cursor: null, stats: { ...stats, requests: Number(stats.requests) + http.requests } };
    if (!(err instanceof RequestBudgetError)) throw err;
  }
  stats.requests = Number(stats.requests) + http.requests;
  return { kind: "done", stats, items: Number(stats.stored) };
}
