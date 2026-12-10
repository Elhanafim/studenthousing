// In-memory index of the geography tables for one job: name → city row, nearest
// city and nearest university by coordinates.

import { prisma } from "@/lib/prisma";
import { haversineM } from "./distance";
import { matchCity } from "./match";

export type GeoCity = { id: string; name: string; slug: string; regionId: string; lat: number | null; lng: number | null };
export type GeoUniversity = { id: string; name: string; lat: number; lng: number; cityId: string | null };

export class GeoIndex {
  private constructor(
    readonly cities: GeoCity[],
    readonly universities: GeoUniversity[],
    private readonly byName: Map<string, GeoCity>,
  ) {}

  static async load(): Promise<GeoIndex> {
    const [cities, universities] = await Promise.all([
      prisma.city.findMany({ select: { id: true, name: true, slug: true, regionId: true, lat: true, lng: true } }),
      prisma.university.findMany({
        where: { lat: { not: null }, lng: { not: null } },
        select: { id: true, name: true, lat: true, lng: true, cityId: true },
      }),
    ]);
    return new GeoIndex(
      cities,
      universities.map((u) => ({ ...u, lat: u.lat!, lng: u.lng! })),
      new Map(cities.map((c) => [c.name, c])),
    );
  }

  cityByName(name: string): GeoCity | undefined {
    return this.byName.get(name);
  }

  /** City named in the location fields or text, else the nearest city centre within maxM. */
  resolveCity(location: (string | null | undefined)[], text: (string | null | undefined)[], coords?: { lat: number; lng: number } | null, maxM = 25_000) {
    const m = matchCity(location, text);
    if (m) {
      const city = this.byName.get(m.city.name);
      if (city) return { city, how: m.field === "location" ? "location" : "text" } as const;
    }
    if (coords) {
      const near = this.nearestCity(coords, maxM);
      if (near) return { city: near.city, how: "coordinates" } as const;
    }
    return null;
  }

  nearestCity(p: { lat: number; lng: number }, maxM: number): { city: GeoCity; distanceM: number } | null {
    let best: { city: GeoCity; distanceM: number } | null = null;
    for (const c of this.cities) {
      if (c.lat == null || c.lng == null) continue;
      const d = haversineM(p, { lat: c.lat, lng: c.lng });
      if (d <= maxM && (!best || d < best.distanceM)) best = { city: c, distanceM: d };
    }
    return best;
  }

  nearestUniversity(p: { lat: number; lng: number }, maxM = 10_000): { university: GeoUniversity; distanceM: number } | null {
    let best: { university: GeoUniversity; distanceM: number } | null = null;
    for (const u of this.universities) {
      const d = haversineM(p, u);
      if (d <= maxM && (!best || d < best.distanceM)) best = { university: u, distanceM: d };
    }
    return best;
  }
}
