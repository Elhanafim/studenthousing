// A listing feed a partner (agency, residence operator, platform) provides under a
// written agreement. Format: docs/collector/PARTNER_FEED.md (version 1).

import { z } from "zod";
import type { RawListing, SourceAdapter } from "./types";
import { absoluteUrl } from "../extract/html";

export const partnerFeedConfig = z.object({
  url: z.string().url(),
  /** Name of the environment variable that holds the access token (never the token itself). */
  tokenEnv: z.string().regex(/^[A-Z][A-Z0-9_]{2,63}$/).optional(),
  /** The feed lists every active advertisement: those missing from a full run are checked as gone. */
  feedIsComplete: z.boolean().default(false),
  maxPages: z.number().int().min(1).max(500).default(50),
  allowedHosts: z.array(z.string()).optional(),
});

const item = z.object({
  id: z.string().min(1).max(200),
  url: z.string().url(),
  title: z.string().min(1).max(500),
  description: z.string().max(20_000).nullish(),
  price: z.number().nonnegative().nullish(),
  currency: z.string().max(5).nullish(),
  period: z.enum(["month", "week", "day", "year"]).nullish(),
  deposit: z.number().nonnegative().nullish(),
  agency_fee: z.number().nonnegative().nullish(),
  charges: z.string().max(300).nullish(),
  utilities_included: z.boolean().nullish(),
  min_duration_months: z.number().int().positive().nullish(),
  type: z.string().max(60).nullish(),
  bedrooms: z.number().int().nonnegative().nullish(),
  bathrooms: z.number().int().nonnegative().nullish(),
  size_m2: z.number().positive().nullish(),
  furnished: z.boolean().nullish(),
  amenities: z.array(z.string().max(40)).max(40).nullish(),
  city: z.string().max(120).nullish(),
  neighborhood: z.string().max(120).nullish(),
  address: z.string().max(300).nullish(),
  lat: z.number().min(-90).max(90).nullish(),
  lng: z.number().min(-180).max(180).nullish(),
  published_at: z.string().max(40).nullish(),
  updated_at: z.string().max(40).nullish(),
  expires_at: z.string().max(40).nullish(),
  available_from: z.string().max(40).nullish(),
  availability: z.enum(["available", "unavailable"]).nullish(),
  images: z.array(z.object({ url: z.string().url(), attribution: z.string().max(200).nullish() })).max(30).nullish(),
  contact: z
    .object({
      type: z.enum(["business", "private"]),
      name: z.string().max(120).nullish(),
      phone: z.string().max(40).nullish(),
      email: z.string().max(200).nullish(),
      url: z.string().url().nullish(),
    })
    .nullish(),
  booking_url: z.string().url().nullish(),
});

export const partnerFeedPage = z.object({ version: z.literal(1), listings: z.array(z.unknown()).max(1_000), next: z.string().url().nullish() });

export type PartnerItem = z.infer<typeof item>;

export function partnerItemToRaw(it: PartnerItem, fetchedAt: Date): RawListing {
  return {
    url: it.url,
    sourceListingId: it.id,
    title: it.title,
    description: it.description ?? null,
    price: it.price ?? null,
    currency: it.currency ?? null,
    pricePeriod: it.period ? it.period.toUpperCase() : null,
    deposit: it.deposit ?? null,
    agencyFee: it.agency_fee ?? null,
    additionalCharges: it.charges ?? null,
    utilitiesIncluded: it.utilities_included ?? null,
    minDurationMonths: it.min_duration_months ?? null,
    typeHint: it.type ?? null,
    bedrooms: it.bedrooms ?? null,
    bathrooms: it.bathrooms ?? null,
    sizeM2: it.size_m2 ?? null,
    furnished: it.furnished ?? null,
    amenities: it.amenities ?? [],
    location: { city: it.city ?? null, neighborhood: it.neighborhood ?? null, address: it.address ?? null, lat: it.lat ?? null, lng: it.lng ?? null },
    publishedAt: it.published_at ?? null,
    updatedAt: it.updated_at ?? null,
    expiresAt: it.expires_at ?? null,
    availableFrom: it.available_from ?? null,
    availabilityHint: it.availability === "available" ? "AVAILABLE" : it.availability === "unavailable" ? "UNAVAILABLE" : null,
    images: (it.images ?? []).map((i) => ({ url: i.url, attribution: i.attribution ?? null })),
    contact: it.contact ? { name: it.contact.name, phone: it.contact.phone, email: it.contact.email, url: it.contact.url, isBusiness: it.contact.type === "business" } : undefined,
    bookingUrl: it.booking_url ?? null,
    fetchedAt,
    extraction: { method: "PARTNER_FEED", dateField: it.published_at ? "FEED.published_at" : undefined },
  };
}

export const partnerFeed: SourceAdapter = {
  key: "partner-feed",
  label: "Flux partenaire (JSON v1)",
  description: "Flux d'annonces fourni par un partenaire sous accord écrit, au format documenté (docs/collector/PARTNER_FEED.md).",
  produces: ["listings"],
  configSchema: partnerFeedConfig,
  async *discover(ctx) {
    const cfg = partnerFeedConfig.parse(ctx.source.config);
    const headers: Record<string, string> = { accept: "application/json" };
    if (cfg.tokenEnv) {
      const token = process.env[cfg.tokenEnv];
      if (!token) throw new Error(`Variable d'environnement ${cfg.tokenEnv} absente : jeton du flux partenaire non configuré`);
      headers.authorization = `Bearer ${token}`;
    }
    let url: string | null = (ctx.cursor as { next?: string } | null)?.next ?? cfg.url;
    let page = (ctx.cursor as { page?: number } | null)?.page ?? 0;
    while (url && page < cfg.maxPages) {
      const res = await ctx.http.get(url, { headers });
      if (res.status !== 200) throw new Error(`Flux partenaire : HTTP ${res.status}`);
      const parsed = partnerFeedPage.safeParse(JSON.parse(res.text()));
      if (!parsed.success) throw new Error(`Flux partenaire au format inattendu : ${parsed.error.issues[0]?.message ?? "?"}`);
      const now = new Date();
      let invalid = 0;
      for (const raw of parsed.data.listings) {
        const it = item.safeParse(raw);
        if (!it.success) {
          invalid++;
          continue;
        }
        yield { kind: "listing", item: partnerItemToRaw(it.data, now) };
      }
      if (invalid) ctx.log.warn(`${invalid} annonces du flux ignorées (champs invalides)`);
      page++;
      url = parsed.data.next ? absoluteUrl(parsed.data.next, url) : null;
      yield { kind: "checkpoint", cursor: url ? { next: url, page } : null, done: page };
    }
  },
};
