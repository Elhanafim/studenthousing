import type { HousingSource, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { RawUniversity } from "../adapters/types";
import { inMorocco } from "../geo/distance";
import type { GeoIndex } from "../geo/index";
import { cleanText, slugify } from "../normalize/text";

export type UniversityOutcome = { status: "created" | "updated" | "unchanged"; id: string } | { status: "rejected"; reason: string };

async function uniqueSlug(base: string): Promise<string> {
  let slug = base.slice(0, 80);
  for (let i = 2; await prisma.university.findUnique({ where: { slug }, select: { id: true } }); i++) slug = `${base.slice(0, 76)}-${i}`;
  return slug;
}

export async function ingestUniversity(raw: RawUniversity, env: { source: HousingSource; geo: GeoIndex }): Promise<UniversityOutcome> {
  const name = cleanText(raw.name, 250);
  if (!name || /^Q\d+$/.test(name)) return { status: "rejected", reason: "Nom absent" };
  let lat = raw.lat ?? null;
  let lng = raw.lng ?? null;
  if (lat != null && lng != null && !inMorocco(lat, lng)) lat = lng = null;
  const coords = lat != null && lng != null ? { lat, lng } : null;
  const resolved = env.geo.resolveCity([raw.cityName], [name], coords, 30_000);
  if (!resolved && !coords) return { status: "rejected", reason: "Emplacement au Maroc non identifié" };

  const data = {
    name,
    nameAr: cleanText(raw.nameAr, 250),
    shortName: cleanText(raw.shortName, 40),
    kind: raw.kind ?? "UNKNOWN",
    cityId: resolved?.city.id ?? null,
    lat,
    lng,
    website: raw.website && /^https?:\/\//i.test(raw.website) ? raw.website : null,
    attribution: raw.attribution,
  } satisfies Prisma.UniversityUncheckedUpdateInput;

  const existing =
    (raw.wikidataId ? await prisma.university.findUnique({ where: { wikidataId: raw.wikidataId } }) : null) ??
    (raw.osmId ? await prisma.university.findUnique({ where: { osmId: raw.osmId } }) : null);

  if (existing) {
    const patch: Prisma.UniversityUncheckedUpdateInput = {};
    for (const [k, v] of Object.entries(data)) {
      const current = (existing as Record<string, unknown>)[k];
      // Only the source that created the row overwrites; others fill gaps.
      if (v != null && (current == null || current === "UNKNOWN" || existing.sourceId === env.source.id) && current !== v) {
        (patch as Record<string, unknown>)[k] = v;
      }
    }
    if (!existing.wikidataId && raw.wikidataId) patch.wikidataId = raw.wikidataId;
    if (!existing.osmId && raw.osmId) patch.osmId = raw.osmId;
    if (!Object.keys(patch).length) return { status: "unchanged", id: existing.id };
    await prisma.university.update({ where: { id: existing.id }, data: patch });
    return { status: "updated", id: existing.id };
  }

  const created = await prisma.university.create({
    data: {
      ...data,
      slug: await uniqueSlug(slugify(`${raw.shortName ?? name} ${resolved?.city.name ?? ""}`)),
      wikidataId: raw.wikidataId ?? null,
      osmId: raw.osmId ?? null,
      sourceId: env.source.id,
    },
  });
  return { status: "created", id: created.id };
}
