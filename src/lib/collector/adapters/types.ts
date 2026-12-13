import type { HousingSource } from "@prisma/client";
import type { z } from "zod";
import type { SourceHttp } from "../http/source-http";
import type { JobLogger } from "../log";

/** What an adapter read on a source, before any normalisation. Missing = null, never guessed. */
export type RawListing = {
  url: string;
  sourceListingId?: string | null;
  title?: string | null;
  description?: string | null;
  priceText?: string | null;
  price?: number | null;
  currency?: string | null;
  pricePeriod?: string | null;
  deposit?: number | string | null;
  agencyFee?: number | string | null;
  additionalCharges?: string | null;
  utilitiesIncluded?: boolean | null;
  minDurationMonths?: number | null;
  location?: {
    address?: string | null;
    neighborhood?: string | null;
    city?: string | null;
    region?: string | null;
    lat?: number | null;
    lng?: number | null;
  };
  typeHint?: string | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  sizeM2?: number | null;
  furnished?: boolean | null;
  amenities?: string[];
  /** Machine timestamp given by the source (structured data, API, feed). */
  publishedAt?: string | number | null;
  /** A date written for people ("il y a 3 jours", "12/10/2026"). */
  publishedAtText?: string | null;
  updatedAt?: string | number | null;
  expiresAt?: string | number | null;
  availableFrom?: string | null;
  images?: { url: string; attribution?: string | null }[];
  contact?: { name?: string | null; phone?: string | null; email?: string | null; url?: string | null; isBusiness?: boolean };
  bookingUrl?: string | null;
  /** Only when the source says so explicitly. */
  availabilityHint?: "AVAILABLE" | "UNAVAILABLE" | null;
  fetchedAt: Date;
  /** Provenance: how each field was obtained (for the admin "metadata" view). */
  extraction: { method: string; dateField?: string; notes?: string[] };
};

export type RawRoomType = {
  kind: "SINGLE" | "DOUBLE" | "SHARED" | "STUDIO" | "APARTMENT" | "PREMIUM" | "OTHER";
  name: string;
  monthlyPrice?: number | null;
  deposit?: number | null;
  utilitiesIncluded?: boolean | null;
  contractMonths?: number | null;
  sourceUrl?: string | null;
};

export type RawResidence = {
  externalId: string;
  url?: string | null;
  name: string;
  nameAr?: string | null;
  kindHint?: string | null;
  description?: string | null;
  location?: { address?: string | null; neighborhood?: string | null; city?: string | null; lat?: number | null; lng?: number | null };
  website?: string | null;
  email?: string | null;
  phone?: string | null;
  bookingUrl?: string | null;
  facilities?: string[];
  genderPolicy?: "MIXED" | "FEMALE_ONLY" | "MALE_ONLY" | "SEPARATE_BUILDINGS" | null;
  genderPolicySource?: string | null;
  /** True only when the residence's own public information says it is for students only. */
  studentOnly?: boolean | null;
  studentOriented?: boolean | null;
  capacityBeds?: number | null;
  /** How to apply, as the residence publishes it. */
  applicationProcedure?: string | null;
  roomTypes?: RawRoomType[];
  images?: { url: string; attribution?: string | null }[];
  attribution?: string | null;
  osmId?: string | null;
  wikidataId?: string | null;
  fetchedAt: Date;
  data?: Record<string, unknown>;
};

export type RawUniversity = {
  externalId: string;
  name: string;
  nameAr?: string | null;
  shortName?: string | null;
  kind?: "PUBLIC" | "PRIVATE" | "PUBLIC_PRIVATE_PARTNERSHIP" | "UNKNOWN";
  cityName?: string | null;
  lat?: number | null;
  lng?: number | null;
  website?: string | null;
  wikidataId?: string | null;
  osmId?: string | null;
  attribution: string;
};

export type DiscoveryEvent =
  | { kind: "listing"; item: RawListing }
  | { kind: "residence"; item: RawResidence }
  | { kind: "university"; item: RawUniversity }
  /** The page answered 304 Not Modified: the advertisement is still online, unchanged. */
  | { kind: "seen"; url: string }
  | { kind: "checkpoint"; cursor: unknown; done?: number; total?: number };

export type VerifyOutcome = "OK" | "GONE" | "RENTED" | "EXPIRED" | "ERROR" | "ROBOTS_BLOCKED";
export type VerifyResult = { outcome: VerifyOutcome; httpStatus?: number; reason: string; availableHint?: boolean };

export type JobScope = { cityIds?: string[]; regionId?: string; listingIds?: string[]; recentDays?: number };

export type AdapterContext = {
  source: HousingSource;
  jobId: string;
  deadline: number;
  cursor: unknown;
  scope: JobScope;
  http: SourceHttp;
  log: JobLogger;
  now: Date;
  /** Cities to cover (slugs); empty means nationwide. */
  citySlugs: string[];
};

export type Produces = "listings" | "residences" | "universities";

export interface SourceAdapter {
  key: string;
  label: string;
  description: string;
  produces: Produces[];
  /** Validates HousingSource.config for this adapter. */
  configSchema?: z.ZodType;
  /** Paths checked against robots.txt when a source is tested. */
  samplePaths?(source: HousingSource): string[];
  discover(ctx: AdapterContext, what: Produces): AsyncIterable<DiscoveryEvent>;
  verify?(ctx: AdapterContext, listing: { canonicalUrl: string; sourceListingId: string | null }): Promise<VerifyResult>;
  test?(ctx: AdapterContext): Promise<string[]>;
}
