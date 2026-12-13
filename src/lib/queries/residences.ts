// The public residence directory: approved residences only, with the facts each one publishes.

import type { GenderPolicy, Prisma, ResidenceKind, RoomKind } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const RESIDENCE_PAGE_SIZE = 24;
export const MAX_COMPARED = 4;

/** Gender policies a visitor can filter on: only those a residence states explicitly. */
export const EXPLICIT_GENDER: GenderPolicy[] = ["MIXED", "FEMALE_ONLY", "MALE_ONLY", "SEPARATE_BUILDINGS"];
/** Availability counts for the filter only if it was observed this recently. */
const AVAILABILITY_WINDOW_DAYS = 30;

export type ResidenceFilters = {
  q?: string;
  city?: string; // City.slug
  region?: string; // Region.slug
  kind?: ResidenceKind;
  roomKind?: RoomKind;
  maxPrice?: number;
  gender?: GenderPolicy;
  facilities?: string[];
  verified?: boolean;
  available?: boolean;
  page?: number;
};

export const RESIDENCE_CARD_SELECT = {
  id: true,
  slug: true,
  name: true,
  nameAr: true,
  kind: true,
  studentClassification: true,
  genderPolicy: true,
  verificationStatus: true,
  neighborhoodName: true,
  facilities: true,
  capacityBeds: true,
  city: { select: { name: true } },
  region: { select: { name: true } },
  roomTypes: { select: { kind: true, prices: { select: { monthlyPrice: true }, orderBy: { observedAt: "desc" }, take: 1 } } },
} satisfies Prisma.ResidenceSelect;

export type ResidenceCardRow = Prisma.ResidenceGetPayload<{ select: typeof RESIDENCE_CARD_SELECT }>;

/** The lowest monthly rent a residence publishes, from the latest price of each room type. */
export function lowestPrice(r: { roomTypes: { prices: { monthlyPrice: number | null }[] }[] }): number | null {
  const prices = r.roomTypes.map((t) => t.prices[0]?.monthlyPrice).filter((p): p is number => typeof p === "number");
  return prices.length ? Math.min(...prices) : null;
}

/**
 * What the public directory shows: every residence collected except those an
 * administrator rejected. Entries still waiting for review are listed after the
 * approved ones, and their cards say what is not confirmed yet.
 */
export const PUBLIC_REVIEW: Prisma.EnumReviewStatusFilter = { not: "REJECTED" };

export function residenceWhere(f: ResidenceFilters, now = new Date()): Prisma.ResidenceWhereInput {
  const and: Prisma.ResidenceWhereInput[] = [{ reviewStatus: PUBLIC_REVIEW }];
  if (f.city) and.push({ city: { slug: f.city } });
  if (f.region) and.push({ region: { slug: f.region } });
  if (f.kind) and.push({ kind: f.kind });
  if (f.roomKind) and.push({ roomTypes: { some: { kind: f.roomKind } } });
  if (f.maxPrice !== undefined) and.push({ roomTypes: { some: { prices: { some: { monthlyPrice: { lte: f.maxPrice } } } } } });
  if (f.gender) and.push({ genderPolicy: f.gender });
  if (f.facilities?.length) and.push({ facilities: { hasEvery: f.facilities } });
  if (f.verified) and.push({ verificationStatus: { in: ["ADMIN_VERIFIED", "PROVIDER_CONFIRMED"] } });
  if (f.available) {
    and.push({
      availability: {
        some: {
          status: { in: ["AVAILABLE", "PROBABLY_AVAILABLE"] },
          verifiedAt: { gte: new Date(now.getTime() - AVAILABILITY_WINDOW_DAYS * 86_400_000) },
        },
      },
    });
  }
  if (f.q) {
    and.push({
      OR: [
        { name: { contains: f.q, mode: "insensitive" } },
        { nameAr: { contains: f.q } },
        { neighborhoodName: { contains: f.q, mode: "insensitive" } },
      ],
    });
  }
  return { AND: and };
}

export async function findResidences(f: ResidenceFilters) {
  const where = residenceWhere(f);
  const page = Math.max(1, f.page ?? 1);
  const [rows, total] = await Promise.all([
    prisma.residence.findMany({
      where,
      select: RESIDENCE_CARD_SELECT,
      // Approved first: the enum is declared PENDING, APPROVED, REJECTED, and
      // Postgres sorts an enum in declaration order.
      orderBy: [{ reviewStatus: "desc" }, { completenessScore: "desc" }, { name: "asc" }],
      take: RESIDENCE_PAGE_SIZE,
      skip: (page - 1) * RESIDENCE_PAGE_SIZE,
    }),
    prisma.residence.count({ where }),
  ]);
  return { rows, total, page };
}

/** Facilities present on at least one public residence, for the filter. */
export async function residenceFacilities(): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ f: string }[]>`
    SELECT DISTINCT unnest("facilities") AS f FROM "Residence" WHERE "reviewStatus" <> 'REJECTED' ORDER BY 1`;
  return rows.map((r) => r.f);
}

export const RESIDENCE_DETAIL_SELECT = {
  id: true,
  slug: true,
  reviewStatus: true,
  name: true,
  nameAr: true,
  kind: true,
  studentClassification: true,
  genderPolicy: true,
  genderPolicySource: true,
  description: true,
  neighborhoodName: true,
  address: true,
  geoPrecision: true,
  distanceToUniversityM: true,
  nearestUniversity: { select: { name: true } },
  website: true,
  email: true,
  phone: true,
  bookingUrl: true,
  applicationProcedure: true,
  facilities: true,
  furnishing: true,
  capacityBeds: true,
  verificationStatus: true,
  lastVerifiedAt: true,
  attribution: true,
  osmId: true,
  updatedAt: true,
  city: { select: { name: true } },
  region: { select: { name: true } },
  roomTypes: {
    orderBy: { name: "asc" },
    select: {
      id: true,
      kind: true,
      name: true,
      description: true,
      sizeM2: true,
      capacity: true,
      furnished: true,
      privateBathroom: true,
      prices: {
        orderBy: { observedAt: "desc" },
        take: 1,
        select: { monthlyPrice: true, deposit: true, utilitiesIncluded: true, includedServices: true, contractMonths: true, additionalCharges: true, academicYear: true, sourceUrl: true, observedAt: true },
      },
    },
  },
  availability: {
    orderBy: { verifiedAt: "desc" },
    take: 5,
    select: { status: true, academicYear: true, availableFrom: true, note: true, sourceUrl: true, verifiedAt: true, roomType: { select: { name: true } } },
  },
  sourceRefs: { select: { url: true, externalId: true, lastSeenAt: true, source: { select: { name: true, websiteUrl: true } } } },
} satisfies Prisma.ResidenceSelect;

export type ResidenceDetailRow = Prisma.ResidenceGetPayload<{ select: typeof RESIDENCE_DETAIL_SELECT }>;

export function findResidence(slug: string) {
  return prisma.residence.findFirst({ where: { slug, reviewStatus: PUBLIC_REVIEW }, select: RESIDENCE_DETAIL_SELECT });
}

export function findResidencesById(ids: string[]) {
  return prisma.residence.findMany({ where: { id: { in: ids.slice(0, MAX_COMPARED) }, reviewStatus: PUBLIC_REVIEW }, select: RESIDENCE_DETAIL_SELECT });
}

// ── Residences in the search pages (/search and its map) ─────────────────────

export const SEARCH_RESIDENCE_LIMIT = 12;

export type SearchResidenceFilters = {
  q?: string;
  /** City.name, as the search pages name cities. */
  city?: string;
  /** Region.slug. */
  region?: string;
  minPrice?: number;
  maxPrice?: number;
  verified?: boolean;
  available?: boolean;
};

/** The same public residences as /residences (all but rejected), with the search pages' filters. */
export function searchResidenceWhere(f: SearchResidenceFilters): Prisma.ResidenceWhereInput {
  const and: Prisma.ResidenceWhereInput[] = [
    residenceWhere({ region: f.city ? undefined : f.region, maxPrice: f.maxPrice, verified: f.verified, available: f.available }),
  ];
  if (f.city) and.push({ city: { name: f.city } });
  if (f.minPrice !== undefined) and.push({ roomTypes: { some: { prices: { some: { monthlyPrice: { gte: f.minPrice } } } } } });
  if (f.q) {
    // As for listings, the search box also matches the city name.
    and.push({
      OR: [
        { name: { contains: f.q, mode: "insensitive" } },
        { nameAr: { contains: f.q } },
        { neighborhoodName: { contains: f.q, mode: "insensitive" } },
        { city: { name: { contains: f.q, mode: "insensitive" } } },
      ],
    });
  }
  return { AND: and };
}

/** Cards for the results column, and every match with a position for the map. */
export async function findSearchResidences(f: SearchResidenceFilters) {
  const where = searchResidenceWhere(f);
  const [rows, total, placed] = await Promise.all([
    prisma.residence.findMany({
      where,
      select: RESIDENCE_CARD_SELECT,
      orderBy: [{ reviewStatus: "desc" }, { completenessScore: "desc" }, { name: "asc" }],
      take: SEARCH_RESIDENCE_LIMIT,
    }),
    prisma.residence.count({ where }),
    prisma.residence.findMany({
      where,
      select: {
        id: true, slug: true, name: true, lat: true, lng: true, city: { select: { name: true } },
        roomTypes: { select: { prices: { select: { monthlyPrice: true }, orderBy: { observedAt: "desc" }, take: 1 } } },
      },
      take: 400,
    }),
  ]);
  return { rows, total, placed };
}
