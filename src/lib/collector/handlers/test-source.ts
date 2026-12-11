// "Test the source" from the admin: compliance checks and a dry run that stores
// nothing but the result of the test. A blocked source is never contacted.

import type { HousingSource } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { adapterExists, getAdapter } from "../adapters";
import type { AdapterContext, RawListing, RawResidence, RawUniversity } from "../adapters/types";
import { evaluateCompliance, prohibitedReason } from "../compliance";
import { getRobots } from "../http/robots";
import { safeFetch } from "../http/fetcher";
import { SourceHttp } from "../http/source-http";
import { resolvePublishedAt } from "../pipeline/ingest";
import { parsePrice } from "../normalize/price";
import { matchCity } from "../geo/match";
import { PermanentError, type HandlerContext, type HandlerResult } from "./types";

function describeListing(l: RawListing) {
  const published = resolvePublishedAt(l);
  return {
    url: l.url,
    title: l.title ?? null,
    price: parsePrice(l.price ?? l.priceText ?? null, l.pricePeriod, l.currency)?.amount ?? null,
    city: matchCity([l.location?.city, l.location?.address], [l.title, l.description])?.city.name ?? null,
    publishedAt: published.date?.toISOString() ?? null,
    publishedAtSource: published.source,
    images: l.images?.length ?? 0,
  };
}

export async function testSourceHandler(ctx: HandlerContext): Promise<HandlerResult> {
  const source = ctx.job.sourceId ? await prisma.housingSource.findUnique({ where: { id: ctx.job.sourceId } }) : null;
  if (!source) throw new PermanentError("Source introuvable");
  const report: Record<string, unknown> = { source: source.key, testedAt: new Date().toISOString() };
  const prohibited = prohibitedReason(source.domain) ?? prohibitedReason(source.websiteUrl);
  if (prohibited || source.complianceDecision === "BLOCKED") {
    report.contacted = false;
    report.result = `Source bloquée : aucun contact. ${prohibited ?? source.complianceReason ?? ""}`.trim();
    return { kind: "done", stats: report };
  }

  // robots.txt
  const crawls = ["HTML", "JSON_LD", "SITEMAP", "RSS"].includes(source.acquisitionMethod);
  const adapter = getAdapter(source.adapterKey);
  if (crawls) {
    const robots = await getRobots(new URL(source.websiteUrl).origin);
    const paths = adapter?.samplePaths?.(source) ?? ["/"];
    const allowed = paths.filter((p) => robots.isAllowed(p));
    const status = robots.state === "unreachable" ? "UNREACHABLE" : allowed.length === paths.length ? "ALLOWED" : allowed.length ? "PARTIAL" : "DISALLOWED";
    report.robots = { state: robots.state, status, group: robots.matchedGroup, crawlDelay: robots.crawlDelaySeconds, sitemaps: robots.sitemaps.slice(0, 5), allowedPaths: allowed, disallowedPaths: paths.filter((p) => !allowed.includes(p)) };
    await prisma.$transaction([
      prisma.housingSource.update({ where: { id: source.id }, data: { robotsStatus: status, robotsCheckedAt: new Date() } }),
      prisma.sourcePermission.create({ data: { sourceId: source.id, kind: "ROBOTS_CHECK", status, notes: `Test : ${allowed.length}/${paths.length} chemins autorisés`, reviewedBy: ctx.job.triggeredBy } }),
    ]);
  } else report.robots = "Non applicable (API documentée ou flux sous accord)";

  if (source.termsUrl) {
    try {
      const r = await safeFetch(source.termsUrl, { method: "GET", maxBytes: 2_000_000 });
      report.terms = `Page des conditions : HTTP ${r.status} (lecture humaine requise)`;
    } catch (err) {
      report.terms = `Page des conditions injoignable : ${(err as Error).message}`;
    }
  } else report.terms = "Aucune URL de conditions enregistrée";

  const compliance = evaluateCompliance(await prisma.housingSource.findUniqueOrThrow({ where: { id: source.id } }), adapterExists);
  report.compliance = compliance;

  if (!adapter) {
    report.dryRun = "Aucun adaptateur : pas d'essai d'extraction";
    return { kind: "done", stats: report };
  }
  if (adapter.configSchema) {
    const cfg = adapter.configSchema.safeParse(source.config ?? {});
    if (!cfg.success) {
      report.dryRun = `Configuration invalide : ${cfg.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`;
      return { kind: "done", stats: report };
    }
  }

  // Dry run: at most 6 requests, nothing stored.
  const limited: HousingSource = { ...source, maxRequestsPerRun: 6 };
  const http = new SourceHttp(limited, Math.min(ctx.deadline, Date.now() + 90_000), ctx.log);
  const actx: AdapterContext = { source: limited, jobId: ctx.job.id, deadline: ctx.deadline, cursor: null, scope: {}, http, log: ctx.log, now: new Date(), citySlugs: [] };
  if (adapter.test) {
    try {
      report.checks = await adapter.test(actx);
    } catch (err) {
      report.checks = [`Échec : ${(err as Error).message}`];
    }
  }
  const sample: unknown[] = [];
  let error: string | null = null;
  try {
    for await (const ev of adapter.discover(actx, adapter.produces[0])) {
      if (ev.kind === "listing") sample.push(describeListing(ev.item));
      else if (ev.kind === "residence") sample.push({ name: (ev.item as RawResidence).name, city: ev.item.location?.city ?? null, url: ev.item.url ?? null, roomTypes: ev.item.roomTypes?.length ?? 0 });
      else if (ev.kind === "university") sample.push({ name: (ev.item as RawUniversity).name, city: ev.item.cityName ?? null });
      if (sample.length >= 5) break;
    }
  } catch (err) {
    error = (err as Error).message;
  }
  report.dryRun = { requests: http.requests, items: sample.length, sample, error };
  return { kind: "done", stats: report };
}
