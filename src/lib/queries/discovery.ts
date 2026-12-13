// Admin-only reads for /admin/discovered-listings. Drafts never leave these pages:
// the public pages read src/lib/queries/externalListings.ts, which shows PUBLISHED only.

import type { DraftStatus, ListingOrigin, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { UNPUBLISHED_DRAFT_STATES } from "@/lib/collector/drafts";

const DAY = 86_400_000;

export const DRAFT_FILTERS = {
  todo: { label: "À examiner", states: ["DISCOVERED", "COLLECTING", "DRAFT_CREATED", "PENDING_REVIEW", "NEEDS_CORRECTION", "PERMISSION_PENDING"] },
  ready: { label: "Prêtes pour revue", states: ["PENDING_REVIEW"] },
  correction: { label: "À corriger", states: ["NEEDS_CORRECTION"] },
  permission: { label: "Autorisation en attente", states: ["PERMISSION_PENDING"] },
  discovered: { label: "Découvertes", states: ["DISCOVERED", "COLLECTING", "DRAFT_CREATED"] },
  approved: { label: "Approuvées", states: ["APPROVED"] },
  published: { label: "Publiées", states: ["PUBLISHED"] },
  rejected: { label: "Rejetées", states: ["REJECTED"] },
  archived: { label: "Archivées", states: ["ARCHIVED"] },
  all: { label: "Toutes", states: [] },
} as const satisfies Record<string, { label: string; states: DraftStatus[] }>;
export type DraftFilter = keyof typeof DRAFT_FILTERS;

/** Windows on the publication date the source gives (never the date the agent found the ad). */
export const FRESHNESS_FILTERS = {
  "24h": "Publiées ces dernières 24 h",
  "3d": "Publiées ces 3 derniers jours",
  "7d": "Publiées ces 7 derniers jours",
  "15d": "Publiées ces 15 derniers jours",
  "30d": "Publiées ces 30 derniers jours",
  older: "Publiées il y a plus de 30 jours",
  unknown: "Date de publication inconnue",
} as const;
export type FreshnessFilter = keyof typeof FRESHNESS_FILTERS;
const WINDOW_DAYS: Record<string, number> = { "24h": 1, "3d": 3, "7d": 7, "15d": 15, "30d": 30 };

export type DraftQuery = {
  status?: string;
  fresh?: string;
  sourceId?: string;
  cityId?: string;
  regionId?: string;
  origin?: string;
  images?: string;
  dup?: string;
  verify?: string;
  changed?: string;
  session?: string;
  q?: string;
  sort?: string;
  page?: string;
};

export function draftFilter(v: string | undefined): DraftFilter {
  return v && v in DRAFT_FILTERS ? (v as DraftFilter) : "todo";
}

export function draftWhere(f: DraftQuery, now = new Date()): Prisma.ExternalListingWhereInput {
  const and: Prisma.ExternalListingWhereInput[] = [];
  const states = DRAFT_FILTERS[draftFilter(f.status)].states as readonly DraftStatus[];
  if (states.length) and.push({ draftStatus: { in: [...states] } });
  if (f.fresh && f.fresh in WINDOW_DAYS) and.push({ publishedAt: { gte: new Date(now.getTime() - WINDOW_DAYS[f.fresh] * DAY) } });
  if (f.fresh === "older") and.push({ publishedAt: { lt: new Date(now.getTime() - 30 * DAY) } });
  if (f.fresh === "unknown") and.push({ publishedAt: null });
  if (f.sourceId) and.push({ sourceId: f.sourceId });
  if (f.cityId) and.push({ cityId: f.cityId });
  if (f.regionId) and.push({ regionId: f.regionId });
  if (f.origin && ["COLLECTOR", "SEARCH_LEAD", "MANUAL"].includes(f.origin)) and.push({ origin: f.origin as ListingOrigin });
  if (f.images === "with") and.push({ images: { some: {} } });
  if (f.images === "without") and.push({ images: { none: {} } });
  if (f.dup === "1") and.push({ OR: [{ duplicatesAsFirst: { some: { status: "PENDING" } } }, { duplicatesAsSecond: { some: { status: "PENDING" } } }] });
  if (f.verify === "1") and.push(needsVerification());
  if (f.changed === "1") and.push({ changes: { some: { reviewedAt: null } } });
  if (f.session) and.push({ OR: [{ firstSessionId: f.session }, { lastSessionId: f.session }] });
  const q = f.q?.trim().slice(0, 100);
  if (q) and.push({ OR: [{ title: { contains: q, mode: "insensitive" } }, { canonicalUrl: { contains: q, mode: "insensitive" } }, { neighborhoodName: { contains: q, mode: "insensitive" } }] });
  return { AND: and };
}

function needsVerification(): Prisma.ExternalListingWhereInput {
  return {
    draftStatus: { notIn: ["REJECTED", "ARCHIVED"] },
    OR: [{ verificationRequestedAt: { not: null } }, { availabilityStatus: { in: ["UNKNOWN", "PENDING_VERIFICATION"] } }],
  };
}

export function draftOrder(sort: string | undefined): Prisma.ExternalListingOrderByWithRelationInput[] {
  switch (sort) {
    case "discovered":
      return [{ firstSeenAt: "desc" }, { id: "asc" }];
    case "price":
      return [{ priceMonthly: { sort: "asc", nulls: "last" } }, { id: "asc" }];
    case "quality":
      return [{ completenessScore: "desc" }, { id: "asc" }];
    default:
      return [{ publishedAt: { sort: "desc", nulls: "last" } }, { firstSeenAt: "desc" }, { id: "asc" }];
  }
}

/** Midnight today in Morocco, as an instant. */
export function startOfToday(now = new Date(), timeZone = "Africa/Casablanca"): Date {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const sinceMidnightMs = ((Number(parts.hour) * 60 + Number(parts.minute)) * 60 + Number(parts.second)) * 1000;
  return new Date(Math.floor(now.getTime() / 1000) * 1000 - sinceMidnightMs);
}

/** Every figure of the dashboard, read from the database at request time. */
export async function loadDiscoveryStats(now = new Date()) {
  const [
    total, newToday, newWeek, unpublished, withImages, withoutImages, duplicates, recentlyPublished,
    toVerify, rejected, ready, changedPublished, published,
  ] = await Promise.all([
    prisma.externalListing.count(),
    prisma.externalListing.count({ where: { firstSeenAt: { gte: startOfToday(now) } } }),
    prisma.externalListing.count({ where: { firstSeenAt: { gte: new Date(now.getTime() - 7 * DAY) } } }),
    prisma.externalListing.count({ where: { draftStatus: { in: UNPUBLISHED_DRAFT_STATES } } }),
    prisma.externalListing.count({ where: { images: { some: {} } } }),
    prisma.externalListing.count({ where: { images: { none: {} } } }),
    prisma.duplicateCandidate.count({ where: { status: "PENDING" } }),
    prisma.externalListing.count({ where: { draftStatus: "PUBLISHED", sitePublishedAt: { gte: new Date(now.getTime() - 7 * DAY) } } }),
    prisma.externalListing.count({ where: needsVerification() }),
    prisma.externalListing.count({ where: { draftStatus: "REJECTED" } }),
    prisma.externalListing.count({ where: { draftStatus: "PENDING_REVIEW" } }),
    prisma.externalListing.count({ where: { draftStatus: "PUBLISHED", changes: { some: { reviewedAt: null } } } }),
    prisma.externalListing.count({ where: { draftStatus: "PUBLISHED" } }),
  ]);
  return { total, newToday, newWeek, unpublished, withImages, withoutImages, duplicates, recentlyPublished, toVerify, rejected, ready, changedPublished, published };
}

export const DRAFT_CARD_SELECT = {
  id: true, title: true, canonicalUrl: true, type: true, isColocation: true, priceMonthly: true, cityName: true, neighborhoodName: true,
  publishedAt: true, publishedAtSource: true, firstSeenAt: true, freshness: true, availabilityStatus: true, availabilityReason: true,
  draftStatus: true, draftReason: true, origin: true, completenessScore: true, extractionMeta: true, propertyId: true, imageCount: true,
  verificationRequestedAt: true,
  city: { select: { name: true } },
  source: { select: { id: true, name: true, complianceDecision: true, isActive: true, contentPolicy: true, imagePolicy: true } },
  images: { where: { blobId: { not: null } }, orderBy: { order: "asc" }, take: 1, select: { thumbBlobId: true, blobId: true } },
  screenshots: { orderBy: { capturedAt: "desc" }, take: 1, select: { blobId: true } },
  _count: { select: { images: true, screenshots: true, changes: { where: { reviewedAt: null } } } },
  duplicatesAsFirst: { where: { status: "PENDING" }, select: { id: true } },
  duplicatesAsSecond: { where: { status: "PENDING" }, select: { id: true } },
} satisfies Prisma.ExternalListingSelect;

export type DraftCard = Prisma.ExternalListingGetPayload<{ select: typeof DRAFT_CARD_SELECT }>;

export const DRAFT_PAGE_SIZE = 50;

export async function findDrafts(f: DraftQuery): Promise<{ rows: DraftCard[]; hasNext: boolean; page: number }> {
  const page = Math.max(1, Number(f.page) || 1);
  const rows = await prisma.externalListing.findMany({
    where: draftWhere(f),
    orderBy: draftOrder(f.sort),
    skip: (page - 1) * DRAFT_PAGE_SIZE,
    take: DRAFT_PAGE_SIZE + 1,
    select: DRAFT_CARD_SELECT,
  });
  return { rows: rows.slice(0, DRAFT_PAGE_SIZE), hasNext: rows.length > DRAFT_PAGE_SIZE, page };
}
