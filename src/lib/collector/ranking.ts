// Ranking shared by imported and host-published listings. Each component is capped,
// so neither the number of photos nor the length of a description can dominate:
//   freshness 35 · availability 20 · trust 15 · completeness 10 · student relevance 10
//   · photos 5 · location 5   = 100

import type { AvailabilityStatus, FreshnessBucket, GeoPrecision } from "@prisma/client";

export type RankInput = {
  freshness: FreshnessBucket;
  availability: AvailabilityStatus;
  sourceTrust: number; // 0–100
  adminApproved: boolean;
  completeness: number; // 0–100
  studentRelevance: number; // 0–100
  workingImages: number;
  geoPrecision: GeoPrecision | null;
};

export type RankReason = { key: string; label: string; points: number; max: number };

const FRESHNESS_POINTS: Record<FreshnessBucket, number> = { H24: 35, D3: 32, D7: 28, D15: 22, D30: 15, UNKNOWN: 8, OLDER: 5 };
const AVAILABILITY_POINTS: Record<AvailabilityStatus, number> = {
  AVAILABLE: 20,
  PROBABLY_AVAILABLE: 15,
  PENDING_VERIFICATION: 8,
  UNKNOWN: 5,
  UNAVAILABLE: 0,
  REMOVED: 0,
  EXPIRED: 0,
};
const GEO_POINTS: Record<GeoPrecision, number> = { EXACT: 5, NEIGHBORHOOD: 3, CITY: 1 };

export function computeRank(i: RankInput): { score: number; reasons: RankReason[] } {
  const reasons: RankReason[] = [
    { key: "freshness", label: "Récence de la publication", points: FRESHNESS_POINTS[i.freshness], max: 35 },
    { key: "availability", label: "Disponibilité vérifiée", points: AVAILABILITY_POINTS[i.availability], max: 20 },
    {
      key: "trust",
      label: "Fiabilité de la source et validation",
      points: Math.round((Math.max(0, Math.min(100, i.sourceTrust)) / 100) * 10) + (i.adminApproved ? 5 : 0),
      max: 15,
    },
    { key: "completeness", label: "Informations complètes", points: Math.round(Math.max(0, Math.min(100, i.completeness)) / 10), max: 10 },
    { key: "student", label: "Pertinence pour les étudiants", points: Math.round(Math.max(0, Math.min(100, i.studentRelevance)) / 10), max: 10 },
    { key: "images", label: "Photos disponibles", points: i.workingImages >= 3 ? 5 : i.workingImages >= 1 ? 3 : 0, max: 5 },
    { key: "location", label: "Précision de l'emplacement", points: i.geoPrecision ? GEO_POINTS[i.geoPrecision] : 0, max: 5 },
  ];
  const score = reasons.reduce((s, r) => s + r.points, 0);
  return { score: Math.round(score * 10) / 10, reasons };
}

/** Share of the fields a student needs that are actually known (0–100). Presence, not length. */
export function listingCompleteness(l: {
  title: string | null;
  priceMonthly: number | null;
  cityId: string | null;
  neighborhoodName: string | null;
  type: string | null;
  furnished: boolean | null;
  bedrooms: number | null;
  sizeM2: number | null;
  imageCount: number;
  publishedAt: Date | null;
  hasText: boolean;
  amenities: string[];
  hasCoords: boolean;
  availableFrom: Date | null;
}): number {
  const checks: [boolean, number][] = [
    [!!l.title, 5],
    [l.priceMonthly != null, 20],
    [!!l.cityId, 15],
    [!!l.neighborhoodName, 10],
    [!!l.type, 10],
    [l.furnished != null, 5],
    [l.bedrooms != null || l.sizeM2 != null, 5],
    [l.imageCount > 0, 10],
    [l.publishedAt != null, 10],
    [l.hasText || l.amenities.length >= 2, 5],
    [l.hasCoords, 3],
    [l.availableFrom != null, 2],
  ];
  return checks.reduce((s, [ok, w]) => s + (ok ? w : 0), 0);
}
