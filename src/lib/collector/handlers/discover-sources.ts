// Web search for sites that may publish student accommodation (French and Arabic
// queries, city by city). Results only become candidate sources: PENDING_REVIEW,
// inactive, no adapter. Activation always follows a human review of permissions.
// Requires BRAVE_SEARCH_API_KEY (Brave Search API); without it the job does nothing.

import { prisma } from "@/lib/prisma";
import { prohibitedReason, registrableDomain } from "../compliance";
import { CITIES, REGIONS } from "../geo/morocco";
import { safeFetch } from "../http/fetcher";
import { getRobots } from "../http/robots";
import { slugify } from "../normalize/text";
import { PermanentError, initStats, type HandlerContext, type HandlerResult } from "./types";

const SEARCH_URL = "https://api.search.brave.com/res/v1/web/search";
const TEMPLATES = ["résidence étudiante {city}", "logement étudiant {city} location", "سكن طلابي {cityAr}", "chambre étudiant à louer {city}"];

export function searchQueries(): string[] {
  const order = new Map(REGIONS.map((r) => [r.code, r.priority]));
  const cities = CITIES.filter((c) => c.university).sort((a, b) => (order.get(a.region) ?? 99) - (order.get(b.region) ?? 99));
  return cities.flatMap((c) => TEMPLATES.map((t) => t.replace("{city}", c.name).replace("{cityAr}", c.nameAr)));
}

function guessCategory(text: string, domain: string) {
  const t = `${text} ${domain}`.toLowerCase();
  if (/\.ac\.ma|univ|école|ecole|institut|campus/.test(t) && !/résidence|residence/.test(t)) return "UNIVERSITY" as const;
  if (/résidence|residence|student|étudiant|etudiant|foyer|سكن/.test(t)) return "RESIDENCE_OPERATOR" as const;
  if (/immobili|immo|agence|realty/.test(t)) return "AGENCY" as const;
  return "AGGREGATOR" as const;
}

export async function discoverSourcesHandler(ctx: HandlerContext): Promise<HandlerResult> {
  const key = process.env.BRAVE_SEARCH_API_KEY;
  if (!key) throw new PermanentError("BRAVE_SEARCH_API_KEY non configurée : recherche de sources indisponible");
  const stats = initStats(ctx.job, { queries: 0, results: 0, candidates: 0, skippedKnown: 0, skippedProhibited: 0 });
  const queries = searchQueries();
  let index = (ctx.job.cursor as { index?: number } | null)?.index ?? 0;
  const perRun = 40;
  const stop = Math.min(queries.length, index + perRun);

  for (; index < stop; index++) {
    if (ctx.timeLeft() < 20_000) return { kind: "continue", cursor: { index }, stats };
    const q = queries[index];
    const url = `${SEARCH_URL}?${new URLSearchParams({ q, country: "MA", count: "20", safesearch: "moderate" })}`;
    const res = await safeFetch(url, { headers: { accept: "application/json", "x-subscription-token": key }, timeoutMs: 15_000 });
    stats.queries = Number(stats.queries) + 1;
    if (res.status === 429) return { kind: "continue", cursor: { index }, stats, delayMs: 60_000 };
    if (res.status !== 200) throw new Error(`Brave Search : HTTP ${res.status}`);
    const body = JSON.parse(res.text()) as { web?: { results?: { url: string; title?: string; description?: string }[] } };
    for (const r of body.web?.results ?? []) {
      stats.results = Number(stats.results) + 1;
      let host: string;
      try {
        host = new URL(r.url).hostname;
      } catch {
        continue;
      }
      const domain = registrableDomain(host);
      if (prohibitedReason(domain)) {
        stats.skippedProhibited = Number(stats.skippedProhibited) + 1;
        continue;
      }
      const known = await prisma.housingSource.findFirst({ where: { domain }, select: { id: true } });
      if (known) {
        stats.skippedKnown = Number(stats.skippedKnown) + 1;
        continue;
      }
      let robotsStatus: "ALLOWED" | "DISALLOWED" | "UNREACHABLE" | "UNKNOWN" = "UNKNOWN";
      try {
        const robots = await getRobots(`https://${host}`);
        robotsStatus = robots.state === "unreachable" ? "UNREACHABLE" : robots.isAllowed("/") ? "ALLOWED" : "DISALLOWED";
      } catch {
        robotsStatus = "UNREACHABLE";
      }
      await prisma.housingSource.create({
        data: {
          key: `candidate-${slugify(domain)}`.slice(0, 80),
          name: (r.title ?? domain).replace(/\s+/g, " ").slice(0, 120),
          category: guessCategory(`${r.title ?? ""} ${r.description ?? ""}`, domain),
          websiteUrl: `https://${host}/`,
          domain,
          acquisitionMethod: "HTML",
          robotsStatus,
          robotsCheckedAt: new Date(),
          complianceDecision: "PENDING_REVIEW",
          complianceReason: "Source candidate trouvée par recherche web : conditions, robots.txt et autorisation à examiner.",
          notes: `Découverte le ${new Date().toISOString().slice(0, 10)} par la recherche « ${q} » : ${r.url}`,
        },
      });
      stats.candidates = Number(stats.candidates) + 1;
    }
    await ctx.checkpoint({ cursor: { index: index + 1 }, done: index + 1, total: queries.length, stats });
    await new Promise((r) => setTimeout(r, 1_100)); // Brave free tier: 1 query per second
  }
  return { kind: "done", stats, items: Number(stats.candidates) };
}
