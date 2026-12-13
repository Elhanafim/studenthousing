// Residence directory: merge what each source says about a residence into one row,
// classify it only as far as its public information supports, and keep every source.

import type { GenderPolicy, HousingSource, Prisma, Residence, ResidenceKind, StudentClassification } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { RawResidence } from "../adapters/types";
import { inMorocco } from "../geo/distance";
import type { GeoIndex } from "../geo/index";
import { normalizeMoroccanPhone } from "../normalize/contact";
import { cleanText, excerpt, fold, slugify } from "../normalize/text";
import { registrableDomain } from "../compliance";

export type ResidenceOutcome = { status: "created" | "updated" | "unchanged"; id: string } | { status: "rejected"; reason: string };

const KIND_RULES: [RegExp, ResidenceKind][] = [
  [/\b(cite|cites) universitaire|\bcu\b|الحي الجامعي|حي جامعي|onousc/, "PUBLIC_UNIVERSITY_RESIDENCE"],
  [/\binternat\b|داخليه/, "INTERNAT"],
  [/\bfoyer\b|دار الطالب|دار الطالبه/, "FOYER"],
  [/\bco ?living\b/, "COLIVING"],
  [/campus|universite|university|ecole|school|institut/, "UNIVERSITY_CAMPUS_HOUSING"],
  [/residence (etudiante|universitaire|des etudiants|pour etudiants)|student (residence|housing|house)|سكن (طلابي|الطلبه)|اقامه (طلابيه|جامعيه)/, "PRIVATE_STUDENT_RESIDENCE"],
];

export function classifyResidence(name: string, hint: string | null | undefined, description?: string | null): ResidenceKind {
  const text = fold(`${hint ?? ""} ${name} ${description ?? ""}`);
  // A residence that says "université" only in its description is not campus housing.
  for (const [re, kind] of KIND_RULES) {
    if (kind === "UNIVERSITY_CAMPUS_HOUSING") {
      if (re.test(fold(`${hint ?? ""} ${name}`)) && /residence|housing|logement|dorm|cite|سكن|اقامه/.test(text)) return kind;
      continue;
    }
    if (re.test(text)) return kind;
  }
  return "OTHER";
}

/** What the public information supports — never more. */
export function studentClassification(raw: Pick<RawResidence, "studentOnly" | "studentOriented" | "name" | "description">, kind: ResidenceKind): StudentClassification {
  if (raw.studentOnly === true) return "STUDENT_ONLY_CONFIRMED";
  if (raw.studentOriented === true) return "STUDENT_ORIENTED";
  if (kind === "PUBLIC_UNIVERSITY_RESIDENCE" || kind === "PRIVATE_STUDENT_RESIDENCE" || kind === "UNIVERSITY_CAMPUS_HOUSING") return "STUDENT_ORIENTED";
  if (/etudiant|student|طالب|طلاب|universitaire/.test(fold(`${raw.name} ${raw.description ?? ""}`))) return "STUDENT_ORIENTED";
  return "NOT_CONFIRMED";
}

/** Gender policy only when the source states it explicitly. */
export function explicitGender(raw: RawResidence): { policy: GenderPolicy; source: string | null } {
  if (raw.genderPolicy) return { policy: raw.genderPolicy, source: raw.genderPolicySource ?? raw.url ?? null };
  const name = fold(raw.name);
  if (/\b(filles|jeunes filles|feminin|feminine|girls|women)\b|للطالبات|الطالبات|للبنات/.test(name)) return { policy: "FEMALE_ONLY", source: raw.url ?? null };
  if (/\b(garcons|masculin|boys)\b|للطلاب الذكور/.test(name)) return { policy: "MALE_ONLY", source: raw.url ?? null };
  return { policy: "NOT_SPECIFIED", source: null };
}

function completeness(r: Partial<Residence>, roomTypes: number, prices: number): number {
  const checks: [boolean, number][] = [
    [!!r.name, 10], [!!r.cityId, 15], [!!r.address, 10], [r.lat != null, 5], [!!r.website, 10],
    [!!(r.email || r.phone), 10], [roomTypes > 0, 10], [prices > 0, 15], [(r.facilities?.length ?? 0) > 0, 5],
    [r.genderPolicy != null && r.genderPolicy !== "NOT_SPECIFIED", 5], [!!r.applicationProcedure, 5],
  ];
  return checks.reduce((s, [ok, w]) => s + (ok ? w : 0), 0);
}

/**
 * Free text (description, application procedure) only as far as the source permits:
 * in full under an open licence, an agreement or a FULL policy, as a short excerpt
 * under EXCERPT, and not at all from a source whose policy is facts only or link only.
 */
export function permittedText(source: Pick<HousingSource, "contentPolicy" | "permissionStatus">, text: string | null | undefined, max: number): string | null {
  if (source.contentPolicy === "FULL" || source.permissionStatus === "OPEN_LICENSE" || source.permissionStatus === "GRANTED") return cleanText(text, max);
  if (source.contentPolicy === "EXCERPT") return excerpt(text, Math.min(max, 280));
  return null;
}

/** Values that say nothing: a source that does not know never erases what another source said. */
const UNKNOWN_VALUE: Partial<Record<string, string>> = { kind: "OTHER", studentClassification: "NOT_CONFIRMED", genderPolicy: "NOT_SPECIFIED" };
const isUnknown = (field: string, v: unknown) => v == null || (Array.isArray(v) && !v.length) || UNKNOWN_VALUE[field] === v;

/** Equality of stored and new values, whatever the key order of JSON objects. */
function sameValue(a: unknown, b: unknown): boolean {
  const stable = (x: unknown) =>
    JSON.stringify(x ?? null, (_k, v: unknown) =>
      v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([p], [q]) => (p < q ? -1 : p > q ? 1 : 0))) : v,
    );
  return stable(a) === stable(b);
}

async function uniqueSlug(base: string): Promise<string> {
  let slug = base.slice(0, 80);
  for (let i = 2; await prisma.residence.findUnique({ where: { slug }, select: { id: true } }); i++) slug = `${base.slice(0, 76)}-${i}`;
  return slug;
}

async function findExisting(raw: RawResidence, source: HousingSource, cityId: string | null): Promise<Residence | null> {
  const ref = await prisma.residenceSourceRef.findUnique({
    where: { sourceId_externalId: { sourceId: source.id, externalId: raw.externalId } },
    include: { residence: true },
  });
  if (ref) return ref.residence;
  if (raw.osmId) {
    const r = await prisma.residence.findUnique({ where: { osmId: raw.osmId } });
    if (r) return r;
  }
  if (raw.wikidataId) {
    const r = await prisma.residence.findUnique({ where: { wikidataId: raw.wikidataId } });
    if (r) return r;
  }
  if (raw.website && cityId) {
    const domain = registrableDomain(raw.website);
    const candidates = await prisma.residence.findMany({ where: { cityId, website: { contains: domain } }, take: 5 });
    const same = candidates.filter((c) => c.website && registrableDomain(c.website) === domain);
    if (same.length === 1) return same[0];
  }
  if (cityId) {
    const folded = fold(raw.name);
    const candidates = await prisma.residence.findMany({ where: { cityId }, select: { id: true, name: true }, take: 500 });
    const match = candidates.find((c) => fold(c.name) === folded);
    if (match) return prisma.residence.findUnique({ where: { id: match.id } });
  }
  return null;
}

export async function ingestResidence(raw: RawResidence, env: { source: HousingSource; geo: GeoIndex; now?: Date }): Promise<ResidenceOutcome> {
  const { source, geo } = env;
  const now = env.now ?? new Date();
  const name = cleanText(raw.name, 200);
  if (!name) return { status: "rejected", reason: "Nom absent" };

  let lat = raw.location?.lat ?? null;
  let lng = raw.location?.lng ?? null;
  if (lat != null && lng != null && !inMorocco(lat, lng)) lat = lng = null;
  const coords = lat != null && lng != null ? { lat, lng } : null;
  // The city the source states wins over a town named in the street address
  // ("Route El Jadida" in Casablanca, "Route Casa" in Settat).
  const resolved =
    (raw.location?.city ? geo.resolveCity([raw.location.city], []) : null) ??
    geo.resolveCity([raw.location?.city, raw.location?.address, raw.location?.neighborhood], [name], coords);
  if (!resolved) return { status: "rejected", reason: "Ville marocaine non identifiée" };
  const city = resolved.city;

  const kind = classifyResidence(name, raw.kindHint, raw.description);
  const student = studentClassification(raw, kind);
  const gender = explicitGender(raw);
  const nearest = coords ? geo.nearestUniversity(coords) : null;
  const facilities = [...new Set(raw.facilities ?? [])].sort();

  const fields = {
    name,
    nameAr: cleanText(raw.nameAr, 200),
    kind,
    studentClassification: student,
    genderPolicy: gender.policy,
    genderPolicySource: gender.source,
    description: permittedText(source, raw.description, 2_000),
    regionId: city.regionId,
    cityId: city.id,
    neighborhoodName: cleanText(raw.location?.neighborhood, 120),
    address: cleanText(raw.location?.address, 300),
    lat,
    lng,
    geoPrecision: coords ? ("EXACT" as const) : ("CITY" as const),
    nearestUniversityId: nearest?.university.id ?? null,
    distanceToUniversityM: nearest ? Math.round(nearest.distanceM) : null,
    website: raw.website && /^https?:\/\//i.test(raw.website) ? raw.website : null,
    email: raw.email?.trim().toLowerCase() || null,
    phone: normalizeMoroccanPhone(raw.phone ?? null) ?? cleanText(raw.phone, 40),
    bookingUrl: raw.bookingUrl && /^https?:\/\//i.test(raw.bookingUrl) ? raw.bookingUrl : null,
    facilities,
    applicationProcedure: permittedText(source, raw.applicationProcedure, 1_000),
    capacityBeds: typeof raw.capacityBeds === "number" && raw.capacityBeds > 0 && raw.capacityBeds < 20_000 ? Math.round(raw.capacityBeds) : null,
    images: source.imagePolicy === "NONE" || !raw.images?.length ? undefined : (raw.images.slice(0, 12) as unknown as Prisma.InputJsonValue),
    attribution: raw.attribution ?? null,
  };

  const existing = await findExisting(raw, source, city.id);
  let id: string;
  let status: "created" | "updated" | "unchanged";

  if (existing) {
    // Fill what is missing; a field already set (by an admin, a provider or another
    // source) is only replaced by the source that created the row. Facilities add up
    // across sources. Only real changes are written.
    const ownedBySource = existing.sourceId === source.id;
    const adminLocked = existing.verificationStatus === "ADMIN_VERIFIED" || existing.verificationStatus === "PROVIDER_CONFIRMED";
    const patch: Prisma.ResidenceUpdateInput = {};
    for (const [k, v] of Object.entries(fields) as [keyof typeof fields, unknown][]) {
      if (isUnknown(k, v) || (k === "geoPrecision" && !coords)) continue;
      const current = existing[k as keyof Residence];
      let next = v;
      if (k === "facilities" && !adminLocked) next = [...new Set([...((current as string[] | null) ?? []), ...(v as string[])])].sort();
      const replaceable = isUnknown(k, current) || (!adminLocked && (ownedBySource || k === "facilities"));
      if (replaceable && !sameValue(current, next)) (patch as Record<string, unknown>)[k] = next;
    }
    if (!existing.osmId && raw.osmId) patch.osmId = raw.osmId;
    if (!existing.wikidataId && raw.wikidataId) patch.wikidataId = raw.wikidataId;
    // A residence still waiting for review is approved when a trusted source confirms
    // it is student housing, as it would have been had that source found it first.
    // An administrator's decision is never overridden.
    if (existing.reviewStatus === "PENDING" && !existing.reviewedById && source.autoApprove && student !== "NOT_CONFIRMED") {
      patch.reviewStatus = "APPROVED";
      patch.reviewedAt = now;
    }
    status = Object.keys(patch).length ? "updated" : "unchanged";
    if (status === "updated") await prisma.residence.update({ where: { id: existing.id }, data: patch });
    id = existing.id;
  } else {
    const autoOk = source.autoApprove && student !== "NOT_CONFIRMED";
    const created = await prisma.residence.create({
      data: {
        ...fields,
        slug: await uniqueSlug(slugify(`${name} ${city.name}`)),
        sourceId: source.id,
        sourceUrl: raw.url ?? null,
        osmId: raw.osmId ?? null,
        wikidataId: raw.wikidataId ?? null,
        verificationStatus: "AUTO_CHECKED",
        lastVerifiedAt: now,
        reviewStatus: autoOk ? "APPROVED" : "PENDING",
        reviewedAt: autoOk ? now : null,
      },
    });
    id = created.id;
    status = "created";
  }

  await prisma.residenceSourceRef.upsert({
    where: { sourceId_externalId: { sourceId: source.id, externalId: raw.externalId } },
    create: { residenceId: id, sourceId: source.id, externalId: raw.externalId, url: raw.url ?? null, data: (raw.data ?? undefined) as Prisma.InputJsonValue | undefined, lastSeenAt: now },
    update: { residenceId: id, url: raw.url ?? null, data: (raw.data ?? undefined) as Prisma.InputJsonValue | undefined, lastSeenAt: now },
  });

  // Room types and prices: a new observation only when the published price changes.
  let prices = 0;
  for (const rt of raw.roomTypes ?? []) {
    const rtName = cleanText(rt.name, 120);
    if (!rtName) continue;
    const room =
      (await prisma.residenceRoomType.findFirst({ where: { residenceId: id, name: rtName } })) ??
      (await prisma.residenceRoomType.create({ data: { residenceId: id, kind: rt.kind, name: rtName } }));
    if (rt.monthlyPrice != null && rt.monthlyPrice >= 300 && rt.monthlyPrice <= 40_000) {
      const last = await prisma.residencePrice.findFirst({ where: { roomTypeId: room.id }, orderBy: { observedAt: "desc" } });
      if (!last || last.monthlyPrice !== rt.monthlyPrice || last.deposit !== (rt.deposit ?? null)) {
        await prisma.residencePrice.create({
          data: {
            roomTypeId: room.id,
            monthlyPrice: rt.monthlyPrice,
            deposit: rt.deposit ?? null,
            utilitiesIncluded: rt.utilitiesIncluded ?? null,
            contractMonths: rt.contractMonths ?? null,
            sourceUrl: rt.sourceUrl ?? raw.url ?? null,
            observedAt: now,
          },
        });
        if (status === "unchanged") status = "updated";
      }
      prices++;
    }
  }

  const fresh = await prisma.residence.findUnique({ where: { id }, include: { _count: { select: { roomTypes: true } } } });
  if (fresh) {
    const priceCount = await prisma.residencePrice.count({ where: { roomType: { residenceId: id } } });
    const score = completeness(fresh, fresh._count.roomTypes, priceCount || prices);
    if (score !== fresh.completenessScore) await prisma.residence.update({ where: { id }, data: { completenessScore: score } });
  }
  return { status, id };
}
