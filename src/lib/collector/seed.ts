// Idempotent seeds: geography (regions, cities) and the initial source registry.
// Existing sources are never re-activated or downgraded by a seed, except that a
// prohibited platform is always kept BLOCKED and inactive.

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { adapterExists } from "./adapters";
import { evaluateCompliance, prohibitedReason } from "./compliance";
import { CITIES, REGIONS, cityCoords } from "./geo/morocco";
import { fold, slugify } from "./normalize/text";
import { SOURCE_SEEDS } from "./sources-registry";

export async function seedGeography(): Promise<{ regions: number; cities: number }> {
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
  return { regions: REGIONS.length, cities: CITIES.length };
}

export async function seedSources(): Promise<{ created: number; blocked: number; active: number }> {
  let created = 0;
  let blocked = 0;
  for (const seed of SOURCE_SEEDS) {
    const { config, ...fields } = seed;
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
      await prisma.housingSource.create({
        data: {
          ...fields,
          config: (config ?? undefined) as Prisma.InputJsonValue | undefined,
          robotsCheckedAt: fields.robotsStatus && fields.robotsStatus !== "UNKNOWN" ? new Date("2026-12-10T12:00:00Z") : null,
          termsReviewedAt: fields.termsStatus && fields.termsStatus !== "NOT_REVIEWED" ? new Date("2026-12-10T12:00:00Z") : null,
          complianceDecision: decision.decision,
          complianceReason: decision.reasons.join(" "),
          isActive: decision.decision === "APPROVED",
          permissions: {
            create: [
              { kind: "DECISION", status: decision.decision, notes: decision.reasons.join(" "), reviewedBy: "system:registre-initial" },
              ...(fields.robotsNotes ? [{ kind: "ROBOTS_CHECK" as const, status: fields.robotsStatus ?? "UNKNOWN", notes: fields.robotsNotes, reviewedBy: "system:registre-initial" }] : []),
              ...(fields.termsNotes ? [{ kind: "TERMS_REVIEW" as const, status: fields.termsStatus ?? "NOT_REVIEWED", notes: fields.termsNotes, reviewedBy: "system:registre-initial" }] : []),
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
    }
  }
  const active = await prisma.housingSource.count({ where: { isActive: true } });
  return { created, blocked, active };
}
