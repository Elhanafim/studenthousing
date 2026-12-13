import type { SourceAdapter } from "./types";
import { jsonLdSitemap } from "./jsonld-sitemap";
import { onouscDirectory } from "./onousc-directory";
import { osmOverpass } from "./osm-overpass";
import { partnerFeed } from "./partner-feed";
import { residenceWebsite } from "./residence-website";
import { rssFeed } from "./rss-feed";
import { wikidataUniversities } from "./wikidata-universities";

export const ADAPTERS: Record<string, SourceAdapter> = Object.fromEntries(
  [wikidataUniversities, osmOverpass, onouscDirectory, residenceWebsite, partnerFeed, rssFeed, jsonLdSitemap].map((a) => [a.key, a]),
);

export function getAdapter(key: string | null | undefined): SourceAdapter | null {
  return key ? (ADAPTERS[key] ?? null) : null;
}

export const adapterExists = (key: string) => key in ADAPTERS;
