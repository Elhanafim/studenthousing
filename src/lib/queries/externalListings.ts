// Ads found on other websites by the discovery agent, as the public pages may show them:
// published by an administrator (draftStatus PUBLISHED — the database refuses that state
// without one), still believed available, and either a discovery card (title, checked
// facts, link) or a full listing from a source that is still active and approved.
// Drafts in any other state never reach a public page or API.

import type { AvailabilityStatus, HousingType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { RECENT_FILTERS } from "@/lib/collector/freshness";

export const EXTERNAL_PAGE_SIZE = 24;

const HIDDEN: AvailabilityStatus[] = ["UNAVAILABLE", "REMOVED", "EXPIRED"];
export const AVAILABLE_NOW: AvailabilityStatus[] = ["AVAILABLE", "PROBABLY_AVAILABLE"];

export type ExternalFilters = {
  q?: string;
  city?: string;
  regionCities?: string[];
  type?: HousingType;
  colocation?: boolean;
  minPrice?: number;
  maxPrice?: number;
  furnished?: boolean;
  availableNow?: boolean;
  recentDays?: string;
  sort?: string;
  page?: number;
};

export const EXTERNAL_CARD_SELECT = {
  id: true,
  title: true,
  canonicalUrl: true,
  type: true,
  isColocation: true,
  furnished: true,
  cityName: true,
  neighborhoodName: true,
  city: { select: { name: true } },
  neighborhood: { select: { name: true } },
  priceMonthly: true,
  publishedAt: true,
  publishedAtSource: true,
  publishedAtPrecision: true,
  firstSeenAt: true,
  lastVerifiedAt: true,
  availabilityStatus: true,
  availabilityReason: true,
  publicationMode: true,
  source: { select: { name: true } },
  images: {
    where: { reuseAllowed: true, status: { not: "BROKEN" }, blobId: { not: null } },
    orderBy: { order: "asc" },
    take: 1,
    select: { id: true },
  },
} satisfies Prisma.ExternalListingSelect;

export type ExternalCardRow = Prisma.ExternalListingGetPayload<{ select: typeof EXTERNAL_CARD_SELECT }>;

export function publicExternalWhere(f: ExternalFilters, now = new Date()): Prisma.ExternalListingWhereInput {
  const and: Prisma.ExternalListingWhereInput[] = [
    { draftStatus: "PUBLISHED" },
    { availabilityStatus: { notIn: HIDDEN } },
    { OR: [{ publicationMode: "DISCOVERY_CARD" }, { source: { isActive: true, complianceDecision: "APPROVED" } }] },
  ];
  if (f.city) and.push({ OR: [{ city: { name: f.city } }, { cityName: { equals: f.city, mode: "insensitive" } }] });
  if (f.regionCities) and.push({ OR: [{ city: { name: { in: f.regionCities } } }, { cityName: { in: f.regionCities, mode: "insensitive" } }] });
  if (f.type) and.push({ type: f.type });
  if (f.colocation) and.push({ OR: [{ isColocation: true }, { type: "COLIVING" }] });
  if (f.minPrice !== undefined) and.push({ priceMonthly: { gte: f.minPrice } });
  if (f.maxPrice !== undefined) and.push({ priceMonthly: { lte: f.maxPrice } });
  if (f.furnished) and.push({ furnished: true });
  if (f.availableNow) and.push({ availabilityStatus: { in: AVAILABLE_NOW } });
  const days = f.recentDays ? RECENT_FILTERS[f.recentDays] : undefined;
  if (days) and.push({ publishedAt: { gte: new Date(now.getTime() - days * 86_400_000) } });
  if (f.q) {
    and.push({
      OR: [
        { title: { contains: f.q, mode: "insensitive" } },
        { description: { contains: f.q, mode: "insensitive" } },
        { neighborhoodName: { contains: f.q, mode: "insensitive" } },
        { cityName: { contains: f.q, mode: "insensitive" } },
      ],
    });
  }
  return { AND: and };
}

function orderBy(sort: string | undefined): Prisma.ExternalListingOrderByWithRelationInput[] {
  switch (sort) {
    case "price_asc":
      return [{ priceMonthly: { sort: "asc", nulls: "last" } }, { id: "asc" }];
    case "price_desc":
      return [{ priceMonthly: { sort: "desc", nulls: "last" } }, { id: "asc" }];
    case "verified":
      return [{ lastVerifiedAt: { sort: "desc", nulls: "last" } }, { id: "asc" }];
    case "complete":
      return [{ completenessScore: "desc" }, { rankScore: "desc" }, { id: "asc" }];
    default:
      // Most recent by the date the source gives; ads without one come last.
      return [{ publishedAt: { sort: "desc", nulls: "last" } }, { rankScore: "desc" }, { id: "asc" }];
  }
}

export async function findExternalListings(f: ExternalFilters): Promise<{ rows: ExternalCardRow[]; total: number }> {
  const where = publicExternalWhere(f);
  const page = Math.max(1, f.page ?? 1);
  const [rows, total] = await Promise.all([
    prisma.externalListing.findMany({
      where,
      select: EXTERNAL_CARD_SELECT,
      orderBy: orderBy(f.sort),
      take: EXTERNAL_PAGE_SIZE,
      skip: (page - 1) * EXTERNAL_PAGE_SIZE,
    }),
    prisma.externalListing.count({ where }),
  ]);
  return { rows, total };
}
