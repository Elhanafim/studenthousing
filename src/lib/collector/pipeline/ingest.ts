// Normalisation → validation → storage of one advertisement read by an adapter.
// Missing information stays NULL: nothing here fills a field the source did not give.
// What is stored is always a draft (DRAFT_CREATED): nothing here can publish it. A
// change the source makes to a known advertisement becomes a ListingChange, and the
// fields an administrator corrected keep their corrected values.

import { createHash } from "node:crypto";
import type { AvailabilityStatus, ExternalListing, GeoPrecision, HousingSource, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { RawListing } from "../adapters/types";
import { freshnessBucket } from "../freshness";
import { inMorocco } from "../geo/distance";
import type { GeoIndex } from "../geo/index";
import type { JobLogger } from "../log";
import { classify } from "../normalize/category";
import { contactHash, normalizeMoroccanPhone, redactContacts } from "../normalize/contact";
import { parseHumanDate, parseMachineDate } from "../normalize/date";
import { parsePrice, plausibleMonthlyRent } from "../normalize/price";
import { cleanText, excerpt, fold, slugify } from "../normalize/text";
import { computeRank, listingCompleteness } from "../ranking";
import { simhash } from "../dedupe/similarity";
import { applyOverrides, diffListing, readOverrides, statusAfterSourceChange } from "../drafts";
import { canonicalizeUrl, urlHash } from "./url";

export type IngestOutcome =
  | { status: "created" | "updated" | "unchanged"; id: string; issues: string[] }
  | { status: "rejected"; reason: string };

export type IngestEnv = {
  source: HousingSource;
  geo: GeoIndex;
  log: JobLogger;
  now?: Date;
  /** Discovery session and job that read this advertisement (for the session report and change records). */
  sessionId?: string | null;
  jobId?: string | null;
};

const BUSINESS_CATEGORIES = new Set(["AGENCY", "RESIDENCE_OPERATOR", "UNIVERSITY", "PUBLIC_INSTITUTION", "PARTNER_FEED"]);
const MAX_IMAGES = 12;

function num(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const p = parsePrice(v);
    return p ? p.amount : null;
  }
  return null;
}

function intOrNull(v: unknown, min: number, max: number): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? Math.round(v) : null;
}

/** The publication date the source gives, and how it was obtained. Never the crawl date. */
export function resolvePublishedAt(raw: RawListing): { date: Date | null; source: string | null; precision: string | null } {
  const machine = parseMachineDate(raw.publishedAt ?? null, raw.fetchedAt);
  if (machine) return { date: machine.date, source: raw.extraction.dateField ?? "STRUCTURED", precision: machine.precision };
  const human = parseHumanDate(raw.publishedAtText ?? null, raw.fetchedAt);
  if (human) return { date: human.date, source: human.precision === "APPROXIMATE" ? "RELATIVE_TEXT" : "PAGE_TEXT", precision: human.precision };
  return { date: null, source: null, precision: null };
}

function contentHash(data: Record<string, unknown>): string {
  return createHash("sha256").update(JSON.stringify(data)).digest("hex").slice(0, 32);
}

export async function ingestListing(raw: RawListing, env: IngestEnv): Promise<IngestOutcome> {
  const { source, geo } = env;
  const now = env.now ?? new Date();
  const canonical = canonicalizeUrl(raw.url);
  if (!canonical) return { status: "rejected", reason: "URL invalide" };
  const hash = urlHash(canonical);

  const title = cleanText(raw.title, 300);
  if (!title) return { status: "rejected", reason: "Titre absent" };
  const fullDescription = cleanText(raw.description, 20_000);

  const cls = classify(title, fullDescription, { type: raw.typeHint });
  if (!cls.isRental) return { status: "rejected", reason: "Pas une location de longue durée (vente ou location saisonnière)" };

  const issues: string[] = [];

  // Price
  const parsed = parsePrice(raw.price ?? raw.priceText ?? null, raw.pricePeriod ?? null, raw.currency ?? null);
  const priceMonthly = plausibleMonthlyRent(parsed);
  if (parsed && priceMonthly == null) issues.push(`Prix hors de la fourchette plausible (${parsed.amount} ${parsed.currency}${parsed.period ? `/${parsed.period}` : ""})`);
  if (!parsed) issues.push("Prix non indiqué");

  // Location
  let lat = raw.location?.lat ?? null;
  let lng = raw.location?.lng ?? null;
  if (lat != null && lng != null && !inMorocco(lat, lng)) {
    issues.push("Coordonnées hors du Maroc ignorées");
    lat = lng = null;
  }
  const coords = lat != null && lng != null ? { lat, lng } : null;
  const loc = raw.location ?? {};
  const resolved = geo.resolveCity([loc.city, loc.neighborhood, loc.address, loc.region], [title, fullDescription], coords);
  if (!resolved) issues.push("Ville non identifiée");
  if (resolved?.how === "text") issues.push("Ville déduite du titre ou de la description");
  const city = resolved?.city ?? null;

  const neighborhoodName = cleanText(loc.neighborhood, 120);
  let neighborhoodId: string | null = null;
  if (city && neighborhoodName) {
    const n = await prisma.neighborhood.findFirst({
      where: { cityId: city.id, OR: [{ slug: slugify(neighborhoodName) }, { aliases: { has: fold(neighborhoodName) } }] },
      select: { id: true },
    });
    neighborhoodId = n?.id ?? null;
  }
  const isBusiness = !!raw.contact?.isBusiness && BUSINESS_CATEGORIES.has(source.category);
  // A private landlord's exact position is not republished: rounded to a ~200 m grid.
  const geoPrecision: GeoPrecision | null = coords ? (isBusiness ? "EXACT" : "NEIGHBORHOOD") : neighborhoodName ? "NEIGHBORHOOD" : city ? "CITY" : null;
  const nearest = coords ? geo.nearestUniversity(coords) : null;

  // Dates
  const published = resolvePublishedAt(raw);
  if (!published.date) issues.push("Date de publication non fournie par la source");
  const sourceUpdated = parseMachineDate(raw.updatedAt ?? null, raw.fetchedAt)?.date ?? null;
  const expiresAt = parseMachineDate(raw.expiresAt ?? null, new Date(raw.fetchedAt.getTime() + 5 * 365 * 86_400_000))?.date ?? null;
  const availableFrom = raw.availableFrom
    ? (parseMachineDate(raw.availableFrom, new Date(raw.fetchedAt.getTime() + 2 * 365 * 86_400_000))?.date ?? null)
    : null;

  // Content and images, as the source permits
  const policyText =
    source.contentPolicy === "FULL" ? fullDescription : source.contentPolicy === "EXCERPT" ? excerpt(fullDescription, 280) : null;
  const description = policyText && !isBusiness ? redactContacts(policyText) : policyText;
  const images =
    source.imagePolicy === "NONE"
      ? []
      : [...new Map((raw.images ?? []).map((i) => [i.url, i])).values()]
          .filter((i) => /^https?:\/\//i.test(i.url))
          .slice(0, MAX_IMAGES);

  // Contact: business contacts in clear, private ones as a hash only
  const phone = normalizeMoroccanPhone(raw.contact?.phone ?? null);
  const email = raw.contact?.email?.trim().toLowerCase() || null;
  const cHash = contactHash(phone, email);

  const completeness = listingCompleteness({
    title,
    priceMonthly,
    cityId: city?.id ?? null,
    neighborhoodName,
    type: cls.type,
    furnished: raw.furnished ?? cls.furnished,
    bedrooms: intOrNull(raw.bedrooms, 0, 20),
    sizeM2: typeof raw.sizeM2 === "number" && raw.sizeM2 > 5 && raw.sizeM2 < 2_000 ? raw.sizeM2 : null,
    imageCount: images.length,
    publishedAt: published.date,
    hasText: !!fullDescription && fullDescription.length > 40,
    amenities: [...new Set([...(raw.amenities ?? []), ...cls.amenities])],
    hasCoords: !!coords,
    availableFrom,
  });

  const data = {
    sourceListingId: cleanText(raw.sourceListingId, 200),
    canonicalUrl: canonical,
    title,
    titleNorm: fold(title),
    description,
    type: cls.type,
    occupancy: cls.occupancy,
    isColocation: cls.isColocation,
    propertyType: cleanText(raw.typeHint, 80),
    studentRelevance: cls.studentRelevance,
    regionId: city?.regionId ?? null,
    cityId: city?.id ?? null,
    neighborhoodId,
    cityName: cleanText(loc.city, 120),
    neighborhoodName,
    address: isBusiness ? cleanText(loc.address, 300) : null, // a private landlord's exact address is not republished
    lat: isBusiness || !coords ? lat : Math.round(coords.lat * 500) / 500,
    lng: isBusiness || !coords ? lng : Math.round(coords.lng * 500) / 500,
    geoPrecision,
    nearestUniversityId: nearest?.university.id ?? null,
    distanceToUniversityM: nearest ? Math.round(nearest.distanceM) : null,
    price: parsed?.amount ?? null,
    currency: parsed?.currency ?? "MAD",
    pricePeriod: parsed?.period ?? null,
    priceMonthly,
    deposit: num(raw.deposit),
    agencyFee: num(raw.agencyFee),
    additionalCharges: cleanText(raw.additionalCharges, 300),
    utilitiesIncluded: raw.utilitiesIncluded ?? null,
    minDurationMonths: intOrNull(raw.minDurationMonths, 1, 60),
    bedrooms: intOrNull(raw.bedrooms, 0, 20),
    bathrooms: intOrNull(raw.bathrooms, 0, 20),
    sizeM2: typeof raw.sizeM2 === "number" && raw.sizeM2 > 5 && raw.sizeM2 < 2_000 ? raw.sizeM2 : null,
    furnished: raw.furnished ?? cls.furnished,
    amenities: [...new Set([...(raw.amenities ?? []), ...cls.amenities])].sort(),
    publishedAt: published.date,
    publishedAtSource: published.source,
    publishedAtPrecision: published.precision,
    sourceUpdatedAt: sourceUpdated,
    expiresAt,
    availableFrom,
    isBusinessContact: isBusiness,
    contactName: isBusiness ? cleanText(raw.contact?.name, 120) : null,
    contactPhone: isBusiness ? phone : null,
    contactEmail: isBusiness ? email : null,
    contactUrl: raw.contact?.url && /^https?:\/\//i.test(raw.contact.url) ? raw.contact.url : null,
    bookingUrl: raw.bookingUrl && /^https?:\/\//i.test(raw.bookingUrl) ? raw.bookingUrl : null,
    contactHash: cHash,
    completenessScore: completeness,
    imageCount: images.length,
    fingerprint: simhash(`${title} ${fullDescription ?? ""}`),
  };
  const digest = contentHash({ ...data, images: images.map((i) => i.url), hint: raw.availabilityHint ?? null });

  const existing = await prisma.externalListing.findUnique({ where: { sourceId_urlHash: { sourceId: source.id, urlHash: hash } } });
  const sessionId = env.sessionId ?? null;
  const extractionMeta = {
    method: raw.extraction.method,
    dateField: raw.extraction.dateField ?? null,
    notes: raw.extraction.notes ?? [],
    issues,
    cityResolvedBy: resolved?.how ?? null,
    contentHash: digest,
    fetchedAt: raw.fetchedAt.toISOString(),
  } satisfies Prisma.InputJsonValue;

  if (existing && (existing.extractionMeta as { contentHash?: string } | null)?.contentHash === digest) {
    await prisma.externalListing.update({ where: { id: existing.id }, data: { lastSeenAt: now, ...(sessionId ? { lastSessionId: sessionId } : {}) } });
    return { status: "unchanged", id: existing.id, issues };
  }

  const status = initialAvailability(existing, raw.availabilityHint ?? null, now);
  const freshness = freshnessBucket(data.publishedAt, now);
  const rank = computeRank({
    freshness,
    availability: status.availabilityStatus,
    sourceTrust: source.trustLevel,
    adminApproved: existing?.reviewStatus === "APPROVED" && !!existing.reviewedById,
    completeness,
    studentRelevance: cls.studentRelevance,
    workingImages: images.length,
    geoPrecision,
  });

  // An administrator's corrections win over what the source says now.
  const collected = existing ? applyOverrides(data, readOverrides(existing.adminOverrides)) : data;
  const common = {
    ...collected,
    ...status,
    freshness,
    rankScore: rank.score,
    rankReasons: rank.reasons as unknown as Prisma.InputJsonValue,
    extractionMeta,
    lastSeenAt: now,
    ...(sessionId ? { lastSessionId: sessionId } : {}),
  };

  let id: string;
  if (existing) {
    // A search lead or a submitted URL now read from its (approved) source is completed,
    // not "changed": only a draft that already had details records a change.
    const hadDetails = existing.draftStatus !== "DISCOVERED" && existing.draftStatus !== "COLLECTING";
    const changes = hadDetails ? diffListing(existing, collected) : {};
    const changed = Object.keys(changes).length > 0;
    await prisma.externalListing.update({
      where: { id: existing.id },
      data: {
        ...common,
        origin: existing.origin === "MANUAL" ? "MANUAL" : "COLLECTOR",
        ...(hadDetails ? (changed ? { draftStatus: statusAfterSourceChange(existing.draftStatus) } : {}) : { draftStatus: "DRAFT_CREATED", draftReason: null }),
      },
    });
    if (changed) {
      await prisma.listingChange.create({
        data: {
          listingId: existing.id,
          sessionId,
          jobId: env.jobId ?? null,
          changes: changes as Prisma.InputJsonValue,
          wasPublished: existing.draftStatus === "PUBLISHED",
          detectedAt: now,
        },
      });
    }
    id = existing.id;
  } else {
    // Always a draft. Publication is an administrator's action (src/lib/collector/publication.ts),
    // and the database refuses PUBLISHED without an administrator.
    const created = await prisma.externalListing.create({
      data: {
        ...common,
        sourceId: source.id,
        urlHash: hash,
        firstSeenAt: now,
        origin: "COLLECTOR",
        draftStatus: "DRAFT_CREATED",
        firstSessionId: sessionId,
      },
    });
    id = created.id;
  }

  // Images read from the source: keep that set in step with the source. Pictures an
  // administrator or a partner uploaded are never touched here.
  const urls = images.map((i) => i.url);
  await prisma.externalListingImage.deleteMany({ where: { listingId: id, origin: "SOURCE", url: { notIn: urls } } });
  if (images.length) {
    const reusable = source.imagePolicy === "HOTLINK" || source.imagePolicy === "STORE";
    await prisma.externalListingImage.createMany({
      data: images.map((i, order) => ({
        listingId: id,
        url: i.url,
        attribution: cleanText(i.attribution, 200),
        order,
        origin: "SOURCE" as const,
        reuseAllowed: reusable,
        permissionBasis: reusable ? `Politique de la source ${source.name} : ${source.imagePolicy}` : null,
      })),
      skipDuplicates: true,
    });
  }

  return { status: existing ? "updated" : "created", id, issues };
}

/** Availability when an advertisement is (re)seen by discovery. */
function initialAvailability(
  existing: ExternalListing | null,
  hint: "AVAILABLE" | "UNAVAILABLE" | null,
  now: Date,
): { availabilityStatus: AvailabilityStatus; availabilityReason: string; nextVerificationAt: Date | null; consecutiveGoneChecks?: number; goneSince?: null } {
  if (hint === "UNAVAILABLE") {
    return { availabilityStatus: "UNAVAILABLE", availabilityReason: "La source indique que le logement n'est plus disponible.", nextVerificationAt: null };
  }
  if (hint === "AVAILABLE") {
    return {
      availabilityStatus: "AVAILABLE",
      availabilityReason: "La source indique explicitement que le logement est disponible.",
      nextVerificationAt: new Date(now.getTime() + 48 * 3_600_000),
      consecutiveGoneChecks: 0,
      goneSince: null,
    };
  }
  if (!existing) {
    return { availabilityStatus: "PENDING_VERIFICATION", availabilityReason: "Nouvelle annonce, en attente de vérification.", nextVerificationAt: now };
  }
  // Seen again in the source's own listing: it is online, which says nothing more.
  if (existing.availabilityStatus === "REMOVED" || existing.availabilityStatus === "EXPIRED") {
    return {
      availabilityStatus: "PENDING_VERIFICATION",
      availabilityReason: "L'annonce est réapparue sur la source ; nouvelle vérification prévue.",
      nextVerificationAt: now,
      consecutiveGoneChecks: 0,
      goneSince: null,
    };
  }
  return {
    availabilityStatus: existing.availabilityStatus,
    availabilityReason: existing.availabilityReason ?? "",
    nextVerificationAt: existing.nextVerificationAt,
  };
}
