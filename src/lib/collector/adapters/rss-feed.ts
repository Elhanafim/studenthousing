// RSS 2.0 / Atom feeds published by agencies or residences. The feed date (pubDate,
// published) is the publication date; the description is kept per the content policy.

import { z } from "zod";
import type { SourceAdapter } from "./types";
import { htmlToText, parseFeed } from "../extract/html";

export const rssConfig = z.object({
  feeds: z.array(z.string().url()).min(1).max(20),
  allowedHosts: z.array(z.string()).optional(),
});

export const rssFeed: SourceAdapter = {
  key: "rss-feed",
  label: "Flux RSS / Atom",
  description: "Flux RSS ou Atom d'annonces publiés par une agence ou une résidence.",
  produces: ["listings"],
  configSchema: rssConfig,
  samplePaths: (source) => {
    const cfg = rssConfig.safeParse(source.config);
    return cfg.success ? cfg.data.feeds.map((f) => new URL(f).pathname) : [];
  },
  async *discover(ctx) {
    const cfg = rssConfig.parse(ctx.source.config);
    const start = (ctx.cursor as { feed?: number } | null)?.feed ?? 0;
    for (let i = start; i < cfg.feeds.length; i++) {
      const feedUrl = cfg.feeds[i];
      const res = await ctx.http.get(feedUrl, { conditional: true, headers: { accept: "application/rss+xml, application/atom+xml, application/xml;q=0.9" } });
      if (res.notModified) {
        ctx.log.info("Flux inchangé (304)", undefined, feedUrl);
      } else if (res.status !== 200) {
        ctx.log.warn(`Flux indisponible (HTTP ${res.status})`, undefined, feedUrl);
      } else {
        const now = new Date();
        for (const it of parseFeed(res.text(), feedUrl)) {
          if (!it.link) continue;
          const description = it.description ? htmlToText(it.description) : null;
          yield {
            kind: "listing",
            item: {
              url: it.link,
              sourceListingId: it.guid,
              title: it.title ? htmlToText(it.title) : null,
              description,
              priceText: `${it.title ?? ""} ${description ?? ""}`.match(/\d[\d\s.,]{2,8}\s*(dh|dhs|mad|dirhams?|درهم|€)[^\n]{0,20}/i)?.[0] ?? null,
              typeHint: it.categories.join(" ") || null,
              location: {},
              publishedAt: it.published,
              updatedAt: it.updated,
              images: it.images.map((url) => ({ url })),
              fetchedAt: now,
              extraction: { method: "RSS", dateField: it.published ? "FEED.pubDate" : undefined },
            },
          };
        }
      }
      yield { kind: "checkpoint", cursor: { feed: i + 1 }, done: i + 1, total: cfg.feeds.length };
    }
  },
};
