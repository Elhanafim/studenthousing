// Idempotent seeds: geography (regions, cities) and the source registry.
// An existing source changes only in two cases: a prohibited platform is always kept
// BLOCKED and inactive, and a review dated in the registry (`reviewedOn`) is applied
// once, unless an administrator has reviewed or edited that source.

import type { HousingSource, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { adapterExists } from "./adapters";
import { evaluateCompliance, prohibitedReason } from "./compliance";
import { CITIES, REGIONS, cityCoords } from "./geo/morocco";
import { STUDENT_NEIGHBORHOODS } from "./geo/neighborhoods";
import { fold, slugify } from "./normalize/text";
import { SOURCE_SEEDS, type SourceSeed } from "./sources-registry";

export async function seedGeography(): Promise<{ regions: number; cities: number; neighborhoods: number }> {
  const regionIds = new Map<string, string>();
  for (const r of REGIONS) {
    const row = await prisma.region.upsert({
      where: { code: r.code },
      create: { code: r.code, slug: r.slug, name: r.name, nameAr: r.nameAr, priority: r.priority },
      update: { slug: r.slug, name: r.name, nameAr: r.nameAr, priority: r.priority },
    });
    regionIds.set(r.code, row.id);
  }
  for (const c of CITIES) {
    const coords = c.coords ?? cityCoords(c.name);
    const data = {
      slug: slugify(c.name),
      nameAr: c.nameAr,
      aliases: [...new Set((c.aliases ?? []).map(fold))],
      regionId: regionIds.get(c.region)!,
      lat: coords?.[0] ?? null,
      lng: coords?.[1] ?? null,
      isUniversityCity: !!c.university,
    };
    await prisma.city.upsert({ where: { name: c.name }, create: { name: c.name, ...data }, update: data });
  }
  // Student neighbourhoods: created or flagged, never renamed or removed (an admin may have edited them).
  const cityIds = new Map((await prisma.city.findMany({ select: { id: true, name: true } })).map((c) => [c.name, c.id]));
  let neighborhoods = 0;
  for (const n of STUDENT_NEIGHBORHOODS) {
    const cityId = cityIds.get(n.city);
    if (!cityId) continue;
    const slug = slugify(n.name);
    await prisma.neighborhood.upsert({
      where: { cityId_slug: { cityId, slug } },
      create: { cityId, slug, name: n.name, nameAr: n.nameAr, aliases: [...new Set([n.name, ...(n.aliases ?? [])].map(fold))], isStudentArea: true },
      update: { isStudentArea: true },
    });
    neighborhoods++;
  }
  return { regions: REGIONS.length, cities: CITIES.length, neighborhoods };
}

type Decision = ReturnType<typeof evaluateCompliance>;

/**
 * Applies a review recorded in the registry after the source was first seeded. It is
 * applied once (its date marks the audit rows) and never over a person's work: a
 * source an administrator has reviewed or edited keeps their decision.
 */
async function applyRegistryReview(existing: HousingSource, seed: SourceSeed, decision: Decision): Promise<boolean> {
  const marker = `system:registre-${seed.reviewedOn}`;
  const [done, byPerson, edits] = await Promise.all([
    prisma.sourcePermission.count({ where: { sourceId: existing.id, reviewedBy: marker } }),
    prisma.sourcePermission.count({ where: { sourceId: existing.id, NOT: { reviewedBy: { startsWith: "system" } } } }),
    prisma.adminReview.count({ where: { entityType: "SOURCE", entityId: existing.id } }),
  ]);
  if (done || byPerson || edits) return false;

  const { config, reviewedOn, ...fields } = seed;
  const at = new Date(`${reviewedOn}T12:00:00Z`);
  const robotsChanged = fields.robotsStatus !== undefined && (fields.robotsStatus !== existing.robotsStatus || (fields.robotsNotes ?? null) !== existing.robotsNotes);
  const termsChanged = fields.termsStatus !== undefined && (fields.termsStatus !== existing.termsStatus || (fields.termsNotes ?? null) !== existing.termsNotes);
  const permissionChanged =
    fields.permissionStatus !== undefined && (fields.permissionStatus !== existing.permissionStatus || (fields.permissionEvidence ?? null) !== existing.permissionEvidence);
  const rows: Prisma.SourcePermissionCreateWithoutSourceInput[] = [];
  if (permissionChanged) {
    const kind = fields.permissionStatus === "GRANTED" ? "PERMISSION_GRANTED" : existing.permissionStatus === "GRANTED" ? "PERMISSION_REVOKED" : "DECISION";
    rows.push({ kind, status: fields.permissionStatus!, notes: fields.permissionEvidence ?? null, reviewedBy: marker });
  }
  if (robotsChanged) rows.push({ kind: "ROBOTS_CHECK", status: fields.robotsStatus!, notes: fields.robotsNotes ?? null, reviewedBy: marker });
  if (termsChanged) rows.push({ kind: "TERMS_REVIEW", status: fields.termsStatus!, notes: fields.termsNotes ?? null, evidenceUrl: fields.termsUrl ?? null, reviewedBy: marker });
  rows.push({ kind: "DECISION", status: decision.decision, notes: `Revue du registre du ${reviewedOn} : ${decision.reasons.join(" ")}`, reviewedBy: marker });

  await prisma.housingSource.update({
    where: { id: existing.id },
    data: {
      ...fields,
      ...(config ? { config: config as Prisma.InputJsonValue } : {}),
      robotsCheckedAt: robotsChanged ? at : existing.robotsCheckedAt,
      termsReviewedAt: termsChanged ? at : existing.termsReviewedAt,
      complianceDecision: decision.decision,
      complianceReason: decision.reasons.join(" "),
      isActive: decision.decision === "APPROVED",
      permissions: { create: rows },
    },
  });
  return true;
}

export async function seedSources(): Promise<{ created: number; reviewed: number; blocked: number; active: number }> {
  let created = 0;
  let reviewed = 0;
  let blocked = 0;
  for (const seed of SOURCE_SEEDS) {
    const { config, reviewedOn, ...fields } = seed;
    const existing = await prisma.housingSource.findUnique({ where: { key: seed.key } });
    const decision = evaluateCompliance(
      {
        domain: fields.domain,
        websiteUrl: fields.websiteUrl,
        category: fields.category,
        acquisitionMethod: fields.acquisitionMethod,
        adapterKey: fields.adapterKey ?? null,
        permissionStatus: fields.permissionStatus ?? "UNKNOWN",
        permissionEvidence: fields.permissionEvidence ?? null,
        robotsStatus: fields.robotsStatus ?? "UNKNOWN",
        termsStatus: fields.termsStatus ?? "NOT_REVIEWED",
        contentPolicy: fields.contentPolicy ?? "LINK_ONLY",
        imagePolicy: fields.imagePolicy ?? "NONE",
      },
      adapterExists,
    );
    if (decision.decision === "BLOCKED") blocked++;
    if (!existing) {
      // A source first seeded with a dated review carries that review's marker, so the
      // review is not applied a second time.
      const by = reviewedOn ? `system:registre-${reviewedOn}` : "system:registre-initial";
      const reviewedAt = new Date(`${reviewedOn ?? "2026-12-10"}T12:00:00Z`);
      await prisma.housingSource.create({
        data: {
          ...fields,
          config: (config ?? undefined) as Prisma.InputJsonValue | undefined,
          robotsCheckedAt: fields.robotsStatus && fields.robotsStatus !== "UNKNOWN" ? reviewedAt : null,
          termsReviewedAt: fields.termsStatus && fields.termsStatus !== "NOT_REVIEWED" ? reviewedAt : null,
          complianceDecision: decision.decision,
          complianceReason: decision.reasons.join(" "),
          isActive: decision.decision === "APPROVED",
          permissions: {
            create: [
              { kind: "DECISION", status: decision.decision, notes: decision.reasons.join(" "), reviewedBy: by },
              ...(fields.robotsNotes ? [{ kind: "ROBOTS_CHECK" as const, status: fields.robotsStatus ?? "UNKNOWN", notes: fields.robotsNotes, reviewedBy: by }] : []),
              ...(fields.termsNotes ? [{ kind: "TERMS_REVIEW" as const, status: fields.termsStatus ?? "NOT_REVIEWED", notes: fields.termsNotes, reviewedBy: by }] : []),
            ],
          },
        },
      });
      created++;
    } else if (prohibitedReason(existing.domain) && (existing.isActive || existing.complianceDecision !== "BLOCKED")) {
      await prisma.housingSource.update({
        where: { id: existing.id },
        data: { isActive: false, complianceDecision: "BLOCKED", complianceReason: `Source interdite : ${prohibitedReason(existing.domain)}` },
      });
    } else if (reviewedOn && (await applyRegistryReview(existing, seed, decision))) {
      reviewed++;
    }
  }
  const active = await prisma.housingSource.count({ where: { isActive: true } });
  return { created, reviewed, blocked, active };
}
