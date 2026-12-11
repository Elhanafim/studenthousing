// Sites that describe each advertisement with schema.org data. The sitemap (declared
// in robots.txt or configured) lists the pages; lastmod only decides which pages to
// read first and is never used as a publication date.

import { z } from "zod";
import type { SourceAdapter } from "./types";
import { jsonLd, parseSitemap } from "../extract/html";
import { listingFromJsonLd } from "../extract/structured";
import { getRobots } from "../http/robots";
import { RobotsDisallowedError } from "../http/source-http";

export const jsonLdSitemapConfig = z.object({
  sitemaps: z.array(z.string().url()).max(20).optional(),
  /** Regular expression an advertisement URL must match. */
  include: z.string().min(1).max(300),
  maxPagesPerRun: z.number().int().min(1).max(500).default(100),
  allowedHosts: z.array(z.string()).optional(),
});

type Cursor = { pages: string[]; index: number } | null;

export const jsonLdSitemap: SourceAdapter = {
  key: "jsonld-sitemap",
  label: "Plan de site + données structurées",
  description: "Lit les annonces décrites en schema.org (JSON-LD) d'un site autorisé, à partir de son plan de site.",
  produces: ["listings"],
  configSchema: jsonLdSitemapConfig,
  samplePaths: () => ["/sitemap.xml"],
  async *discover(ctx) {
    const cfg = jsonLdSitemapConfig.parse(ctx.source.config);
    const include = new RegExp(cfg.include, "i");
    let cursor = ctx.cursor as Cursor;

    if (!cursor) {
      const origin = new URL(ctx.source.websiteUrl).origin;
      const queue = cfg.sitemaps?.length ? [...cfg.sitemaps] : (await getRobots(origin)).sitemaps;
      if (!queue.length) queue.push(`${origin}/sitemap.xml`);
      const found: { loc: string; lastmod: string | null }[] = [];
      const seen = new Set<string>();
      while (queue.length && seen.size < 50) {
        const sm = queue.shift()!;
        if (seen.has(sm)) continue;
        seen.add(sm);
        const res = await ctx.http.get(sm);
        if (res.status !== 200) {
          ctx.log.warn(`Plan de site indisponible (HTTP ${res.status})`, undefined, sm);
          continue;
        }
        const parsed = parseSitemap(res.text());
        if (parsed.kind === "index") queue.push(...parsed.entries.map((e) => e.loc));
        else found.push(...parsed.entries.filter((e) => include.test(e.loc)));
      }
      found.sort((a, b) => (b.lastmod ?? "").localeCompare(a.lastmod ?? ""));
      cursor = { pages: found.slice(0, 1_000).map((e) => e.loc), index: 0 };
      ctx.log.info(`${found.length} pages d'annonces dans le plan de site (${cursor.pages.length} retenues)`);
      yield { kind: "checkpoint", cursor, done: 0, total: cursor.pages.length };
    }

    const stop = Math.min(cursor.pages.length, cursor.index + cfg.maxPagesPerRun);
    for (let i = cursor.index; i < stop; i++) {
      const url = cursor.pages[i];
      try {
        const res = await ctx.http.get(url, { conditional: true });
        if (res.notModified) yield { kind: "seen", url };
        else if (res.status === 200) {
          const raw = listingFromJsonLd(jsonLd(res.text()), url, new Date());
          if (raw) yield { kind: "listing", item: raw };
          else ctx.log.debug("Pas de données structurées d'annonce", undefined, url);
        } else ctx.log.debug(`HTTP ${res.status}`, undefined, url);
      } catch (err) {
        if (!(err instanceof RobotsDisallowedError)) throw err;
        ctx.log.debug("Interdite par robots.txt", undefined, url);
      }
      yield { kind: "checkpoint", cursor: i + 1 < cursor.pages.length ? { pages: cursor.pages, index: i + 1 } : null, done: i + 1, total: cursor.pages.length };
    }
    if (stop < cursor.pages.length) yield { kind: "checkpoint", cursor: null, done: stop, total: cursor.pages.length };
  },
};
