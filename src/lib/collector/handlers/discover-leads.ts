// Search-engine discovery of advertisement URLs ("leads"). The agent sends the generated
// French, Arabic and English queries to the Brave Search API and keeps the results
// that look like a single rental advertisement. It never contacts the advertisement's
// site: a lead stores the URL, the result title, the date the search engine estimates
// and a private snippet, as a DISCOVERED draft that an administrator opens and checks.
// When the lead's site is an approved source, its page is then read (COLLECT_URL).
//
// Requires BRAVE_SEARCH_API_KEY and SEARCH_RESULTS_STORAGE_PERMITTED=1 (settings.ts).

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { JobScope } from "../adapters/types";
import { prohibitedReason, registrableDomain } from "../compliance";
import { simhash } from "../dedupe/similarity";
import { freshnessBucket } from "../freshness";
import { GeoIndex } from "../geo/index";
import { buildSearchQueries, type SearchQuery } from "../geo/queries";
import { safeFetch } from "../http/fetcher";
import { classify } from "../normalize/category";
import { parseMachineDate } from "../normalize/date";
import { parsePrice, plausibleMonthlyRent } from "../normalize/price";
import { cleanText, fold, slugify } from "../normalize/text";
import { canonicalizeUrl, urlHash } from "../pipeline/url";
import { enqueueJob } from "../queue";
import { listingCompleteness } from "../ranking";
import { citiesInScope } from "../sessions";
import { searchLeadsConfig } from "../settings";
import { PermanentError, initStats, type HandlerContext, type HandlerResult } from "./types";

const SEARCH_URL = "https://api.search.brave.com/res/v1/web/search";
const SOCIAL = ["facebook.com", "instagram.com", "tiktok.com", "x.com", "twitter.com", "linkedin.com", "whatsapp.com", "t.me", "telegram.org", "youtube.com"];
const RENTAL_WORDS = /(lou(er|e|é)|location|chambre|studio|coloc|appartement|appart|meubl|logement|كراء|للكراء|غرفة|شقة|سكن|rent|room|flat|accommodation)/i;
const LIST_PAGE = /(^|\/)(annonces?|offres?|resultats?|results?|search|recherche|liste|list|categor(y|ie)s?|tag|page)(\/|$)/i;

type BraveResult = { url: string; title?: string; description?: string; page_age?: string; age?: string };

/** A result that points to one advertisement (not a home, category or search page). */
export function looksLikeAdvertisement(rawUrl: string, title: string, snippet: string): boolean {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  let path = url.pathname;
  try {
    path = decodeURIComponent(path);
  } catch {
    /* keep encoded */
  }
  const segments = path.split("/").filter(Boolean);
  if (!segments.length) return false;
  const hasId = /\d{5,}/.test(path) || /[-_]\d{3,}(\.html?)?$/i.test(path);
  if (!hasId) return false;
  if (LIST_PAGE.test(path) && !/\d{5,}/.test(segments[segments.length - 1])) return false;
  return RENTAL_WORDS.test(`${title} ${snippet} ${path}`);
}

function freshnessParam(days: number | undefined): string | undefined {
  if (!days) return undefined;
  return days <= 1 ? "pd" : days <= 7 ? "pw" : "pm";
}

function domainCandidates(host: string): string[] {
  const parts = registrableDomain(host).split(".");
  const out: string[] = [];
  for (let i = 0; i <= parts.length - 2; i++) out.push(parts.slice(i).join("."));
  return out;
}

function guessCategory(domain: string, text: string) {
  const t = `${text} ${domain}`.toLowerCase();
  if (/immobili|immo|agence|realty/.test(t)) return "AGENCY" as const;
  if (/résidence|residence|student|étudiant|etudiant|foyer|سكن/.test(t)) return "RESIDENCE_OPERATOR" as const;
  return "CLASSIFIEDS" as const;
}

async function sourceForDomain(host: string, hint: string) {
  const candidates = domainCandidates(host);
  const known = await prisma.housingSource.findFirst({ where: { domain: { in: candidates } }, orderBy: { createdAt: "asc" } });
  if (known) return { source: known, created: false };
  const domain = registrableDomain(host);
  const key = `candidate-${slugify(domain)}`.slice(0, 80);
  const byKey = await prisma.housingSource.findUnique({ where: { key } });
  if (byKey) return { source: byKey, created: false };
  const source = await prisma.housingSource.create({
    data: {
      key,
      name: domain,
      category: guessCategory(domain, hint),
      websiteUrl: `https://${host}/`,
      domain,
      acquisitionMethod: "HTML",
      complianceDecision: "PENDING_REVIEW",
      complianceReason: "Site repéré par la recherche d'annonces : conditions, robots.txt et autorisation à examiner. L'agent ne le contacte pas.",
      notes: `Repéré le ${new Date().toISOString().slice(0, 10)} par la recherche d'annonces.`,
    },
  });
  await prisma.sourcePermission.create({
    data: { sourceId: source.id, kind: "DECISION", status: "PENDING_REVIEW", notes: "Site repéré par la recherche d'annonces ; aucune requête ne lui est envoyée.", reviewedBy: "system" },
  });
  return { source, created: true };
}

export async function discoverLeadsHandler(ctx: HandlerContext): Promise<HandlerResult> {
  const cfg = searchLeadsConfig();
  if (!cfg.configured) throw new PermanentError(cfg.reason);
  const key = process.env.BRAVE_SEARCH_API_KEY!;
  const { job, log } = ctx;
  const scope = (job.scope ?? {}) as JobScope;
  const stats = initStats(job, {
    queries: 0, results: 0, adLike: 0, created: 0, known: 0, skippedSocial: 0, skippedNotAd: 0, skippedNotRental: 0,
    leadsOnRestrictedSites: 0, candidateSources: 0, collectQueued: 0,
  });
  const cities = await citiesInScope(scope);
  const queries = buildSearchQueries({ cities: cities ?? undefined });
  const perRun = Math.max(1, Math.min(500, Number(process.env.SEARCH_MAX_QUERIES_PER_SESSION) || 60));
  let index = (job.cursor as { index?: number } | null)?.index ?? 0;
  const stop = Math.min(queries.length, perRun);
  const geo = await GeoIndex.load();
  const ownDomain = registrableDomain(process.env.APP_URL || "student-housing-morocco.vercel.app");
  const freshness = freshnessParam(scope.recentDays);

  for (; index < stop; index++) {
    if (ctx.timeLeft() < 20_000) return { kind: "continue", cursor: { index }, stats, done: index, total: stop };
    const q: SearchQuery = queries[index];
    const params = new URLSearchParams({ q: q.q, country: "MA", count: "20", safesearch: "moderate" });
    if (freshness) params.set("freshness", freshness);
    const res = await safeFetch(`${SEARCH_URL}?${params}`, { headers: { accept: "application/json", "x-subscription-token": key }, timeoutMs: 15_000 });
    stats.queries = Number(stats.queries) + 1;
    if (res.status === 429) return { kind: "continue", cursor: { index }, stats, delayMs: 60_000, done: index, total: stop };
    if (res.status === 401 || res.status === 403) throw new PermanentError(`Brave Search : clé refusée (HTTP ${res.status})`);
    if (res.status !== 200) throw new Error(`Brave Search : HTTP ${res.status}`);
    const body = JSON.parse(res.text()) as { web?: { results?: BraveResult[] } };
    const toCollect = new Map<string, string[]>();
    let rank = 0;
    for (const r of body.web?.results ?? []) {
      rank++;
      stats.results = Number(stats.results) + 1;
      const canonical = canonicalizeUrl(r.url);
      if (!canonical) continue;
      const host = new URL(canonical).hostname;
      const domain = registrableDomain(host);
      if (domain === ownDomain) continue;
      if (SOCIAL.some((d) => domain === d || domain.endsWith(`.${d}`))) {
        // Posts on social networks often come from private people: they are submitted by hand, never collected.
        stats.skippedSocial = Number(stats.skippedSocial) + 1;
        continue;
      }
      const title = cleanText(r.title, 300) ?? "";
      const snippet = cleanText(r.description, 400) ?? "";
      if (!title || !looksLikeAdvertisement(canonical, title, snippet)) {
        stats.skippedNotAd = Number(stats.skippedNotAd) + 1;
        continue;
      }
      const cls = classify(title, snippet);
      if (!cls.isRental) {
        stats.skippedNotRental = Number(stats.skippedNotRental) + 1;
        continue;
      }
      stats.adLike = Number(stats.adLike) + 1;

      const { source, created: newSource } = await sourceForDomain(host, `${title} ${snippet}`);
      if (newSource) stats.candidateSources = Number(stats.candidateSources) + 1;
      const hash = urlHash(canonical);
      const existing = await prisma.externalListing.findUnique({ where: { sourceId_urlHash: { sourceId: source.id, urlHash: hash } }, select: { id: true } });
      if (existing) {
        await prisma.externalListing.update({ where: { id: existing.id }, data: { lastSeenAt: new Date(), ...(job.sessionId ? { lastSessionId: job.sessionId } : {}) } });
        stats.known = Number(stats.known) + 1;
        continue;
      }

      const issues: string[] = ["Faits lus dans le résultat de recherche : à vérifier sur l'annonce d'origine"];
      const parsed = parsePrice(title) ?? parsePrice(snippet);
      const priceMonthly = plausibleMonthlyRent(parsed);
      const resolved = geo.resolveCity([], [title, snippet], null);
      const city = resolved?.city ?? geo.cityByName(q.city);
      if (!resolved) issues.push("Ville déduite de la requête de recherche");
      const neighborhood = q.neighborhood && fold(`${title} ${snippet}`).includes(fold(q.neighborhood)) ? q.neighborhood : null;
      const pageAge = parseMachineDate(r.page_age ?? null, new Date());
      const now = new Date();
      const runnable = source.isActive && source.complianceDecision === "APPROVED" && ["HTML", "JSON_LD", "SITEMAP"].includes(source.acquisitionMethod);
      const lead = await prisma.externalListing.create({
        data: {
          sourceId: source.id,
          canonicalUrl: canonical,
          urlHash: hash,
          title,
          titleNorm: fold(title),
          type: cls.type,
          occupancy: cls.occupancy,
          isColocation: cls.isColocation,
          studentRelevance: cls.studentRelevance,
          regionId: city?.regionId ?? null,
          cityId: city?.id ?? null,
          cityName: city?.name ?? null,
          neighborhoodName: neighborhood,
          price: parsed?.amount ?? null,
          currency: parsed?.currency ?? "MAD",
          pricePeriod: parsed?.period ?? null,
          priceMonthly,
          publishedAt: pageAge?.date ?? null,
          publishedAtSource: pageAge ? "SEARCH_ENGINE" : null,
          publishedAtPrecision: pageAge ? "APPROXIMATE" : null,
          freshness: freshnessBucket(pageAge?.date ?? null, now),
          firstSeenAt: now,
          lastSeenAt: now,
          availabilityStatus: "UNKNOWN",
          availabilityReason: "Non vérifiée : l'agent ne contacte pas ce site. Ouvrez l'annonce d'origine pour la vérifier.",
          nextVerificationAt: null,
          completenessScore: listingCompleteness({
            title, priceMonthly, cityId: city?.id ?? null, neighborhoodName: neighborhood, type: cls.type, furnished: cls.furnished,
            bedrooms: null, sizeM2: null, imageCount: 0, publishedAt: pageAge?.date ?? null, hasText: false, amenities: cls.amenities, hasCoords: false, availableFrom: null,
          }),
          fingerprint: simhash(title),
          origin: "SEARCH_LEAD",
          draftStatus: runnable ? "COLLECTING" : "DISCOVERED",
          draftReason: runnable
            ? "Annonce d'une source approuvée : lecture de la page en cours."
            : "Repérée par un moteur de recherche : ouvrez l'original pour vérifier et compléter les faits.",
          firstSessionId: job.sessionId,
          lastSessionId: job.sessionId,
          extractionMeta: {
            method: "SEARCH_LEAD",
            engine: "Brave Search API",
            query: q.q,
            queryLanguage: q.lang,
            resultRank: rank,
            snippet, // private: shown to administrators only, never published
            pageAge: r.page_age ?? null,
            issues,
            fetchedAt: now.toISOString(),
          } satisfies Prisma.InputJsonValue,
        },
        select: { id: true },
      });
      stats.created = Number(stats.created) + 1;
      // A site whose terms forbid collection can still be linked to; it is never contacted.
      if (prohibitedReason(domain)) stats.leadsOnRestrictedSites = Number(stats.leadsOnRestrictedSites) + 1;
      if (runnable) toCollect.set(source.id, [...(toCollect.get(source.id) ?? []), lead.id]);
    }
    for (const [sourceId, ids] of toCollect) {
      await enqueueJob({ type: "COLLECT_URL", sourceId, scope: { listingIds: ids }, triggeredBy: `job:${job.id}`, priority: 25, sessionId: job.sessionId });
      stats.collectQueued = Number(stats.collectQueued) + ids.length;
    }
    await ctx.checkpoint({ cursor: { index: index + 1 }, done: index + 1, total: stop, stats });
    log.debug(`Requête ${index + 1}/${stop} : ${q.q}`);
    await new Promise((r) => setTimeout(r, 1_100)); // Brave free plans allow 1 query per second
  }
  return { kind: "done", stats, items: Number(stats.created) };
}
