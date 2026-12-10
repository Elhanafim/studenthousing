// OpenStreetMap through the Overpass API (data © OpenStreetMap contributors, ODbL).
// Reads named dormitories, student residences and university residences, and
// universities, region by region so each query stays small.

import type { RawResidence, RawUniversity, SourceAdapter } from "./types";
import { COLLECTOR } from "../config";
import { REGIONS } from "../geo/morocco";
import { FetchError } from "../http/fetcher";

export const OSM_ATTRIBUTION = "© les contributeurs d'OpenStreetMap (ODbL)";

/** Bounding boxes (south, west, north, east) per region code; coarse on purpose. */
export const REGION_BBOX: Record<string, [number, number, number, number]> = {
  "MA-01": [34.6, -6.4, 35.95, -3.6],
  "MA-02": [32.0, -4.0, 35.3, -0.95],
  "MA-03": [32.8, -6.1, 34.9, -3.5],
  "MA-04": [33.3, -7.15, 35.0, -5.6],
  "MA-05": [31.6, -7.4, 33.4, -5.0],
  "MA-06": [32.2, -9.4, 33.9, -6.6],
  "MA-07": [30.9, -9.9, 32.9, -7.3],
  "MA-08": [29.2, -7.4, 33.1, -3.6],
  "MA-09": [29.2, -10.0, 31.0, -6.7],
  "MA-10": [27.6, -13.0, 29.6, -8.6],
  "MA-11": [25.8, -14.8, 28.0, -10.5],
  "MA-12": [20.7, -17.2, 26.2, -12.0],
};

const RESIDENCE_NAME = "(r[ée]sidence (universitaire|[ée]tudiante|des [ée]tudiants)|cit[ée] universitaire|foyer (des )?[ée]tudiant|student (residence|housing)|سكن طلاب|الحي الجامعي|حي جامعي|إقامة طلابية|دار الطالب)";

export function residenceQuery(bbox: [number, number, number, number]): string {
  return `[out:json][timeout:50][bbox:${bbox.join(",")}];
(
  nwr["building"="dormitory"]["name"];
  nwr["amenity"="dormitory"]["name"];
  nwr["amenity"="student_accommodation"]["name"];
  nwr["name"~"${RESIDENCE_NAME}",i]["building"];
  nwr["name"~"${RESIDENCE_NAME}",i]["amenity"];
);
out center tags 500;`;
}

export function universityQuery(bbox: [number, number, number, number]): string {
  return `[out:json][timeout:50][bbox:${bbox.join(",")}];
(nwr["amenity"="university"]["name"];);
out center tags 500;`;
}

type OsmElement = { type: "node" | "way" | "relation"; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> };

const FACILITY_TAGS: [string, string, string][] = [
  ["internet_access", "wlan", "wifi"],
  ["internet_access", "yes", "internet"],
  ["wheelchair", "yes", "accessibility"],
  ["laundry", "yes", "laundry"],
];

export function residenceFromOsm(e: OsmElement, fetchedAt: Date): RawResidence | null {
  const t = e.tags ?? {};
  const name = t.name ?? t["name:fr"] ?? t["name:ar"];
  if (!name) return null;
  const lat = e.lat ?? e.center?.lat ?? null;
  const lng = e.lon ?? e.center?.lon ?? null;
  if (t["addr:country"] && t["addr:country"].toUpperCase() !== "MA") return null;
  const osmId = `${e.type}/${e.id}`;
  const facilities = FACILITY_TAGS.filter(([k, v]) => t[k] === v).map(([, , f]) => f);
  const gender = t.female === "yes" || t.gender === "female" ? "FEMALE_ONLY" : t.male === "yes" || t.gender === "male" ? "MALE_ONLY" : null;
  return {
    externalId: osmId,
    osmId,
    url: `https://www.openstreetmap.org/${osmId}`,
    name: t["name:fr"] ?? name,
    nameAr: t["name:ar"] ?? null,
    kindHint: [t.amenity, t.building, t.operator, t["operator:type"]].filter(Boolean).join(" "),
    location: {
      address: [t["addr:housenumber"], t["addr:street"]].filter(Boolean).join(" ") || null,
      neighborhood: t["addr:suburb"] ?? t["addr:quarter"] ?? null,
      city: t["addr:city"] ?? null,
      lat,
      lng,
    },
    website: t.website ?? t["contact:website"] ?? null,
    email: t.email ?? t["contact:email"] ?? null,
    phone: t.phone ?? t["contact:phone"] ?? null,
    facilities,
    genderPolicy: gender,
    genderPolicySource: gender ? `https://www.openstreetmap.org/${osmId}` : null,
    capacityBeds: t.capacity && /^\d+$/.test(t.capacity) ? Number(t.capacity) : null,
    wikidataId: t.wikidata && /^Q\d+$/.test(t.wikidata) ? t.wikidata : null,
    attribution: OSM_ATTRIBUTION,
    fetchedAt,
    data: { tags: Object.fromEntries(Object.entries(t).filter(([k]) => !/phone|email/i.test(k))) },
  };
}

export function universityFromOsm(e: OsmElement): RawUniversity | null {
  const t = e.tags ?? {};
  const name = t["name:fr"] ?? t.name;
  if (!name) return null;
  return {
    externalId: `${e.type}/${e.id}`,
    osmId: `${e.type}/${e.id}`,
    wikidataId: t.wikidata && /^Q\d+$/.test(t.wikidata) ? t.wikidata : null,
    name,
    nameAr: t["name:ar"] ?? null,
    shortName: t.short_name ?? null,
    kind: t["operator:type"] === "private" ? "PRIVATE" : t["operator:type"] === "public" || t["operator:type"] === "government" ? "PUBLIC" : "UNKNOWN",
    cityName: t["addr:city"] ?? null,
    lat: e.lat ?? e.center?.lat ?? null,
    lng: e.lon ?? e.center?.lon ?? null,
    website: t.website ?? t["contact:website"] ?? null,
    attribution: OSM_ATTRIBUTION,
  };
}

type Cursor = { region: number };

export const osmOverpass: SourceAdapter = {
  key: "osm-overpass",
  label: "OpenStreetMap — Overpass API",
  description: "Résidences universitaires, internats, foyers et universités cartographiés dans OpenStreetMap (ODbL), région par région.",
  produces: ["residences", "universities"],
  async *discover(ctx, what) {
    const endpoints = COLLECTOR.overpassEndpoints();
    const regions = [...REGIONS].sort((a, b) => a.priority - b.priority).filter((r) => !ctx.scope.regionId || r.code === ctx.scope.regionId || r.slug === ctx.scope.regionId);
    const start = (ctx.cursor as Cursor | null)?.region ?? 0;
    for (let i = start; i < regions.length; i++) {
      const region = regions[i];
      const query = what === "universities" ? universityQuery(REGION_BBOX[region.code]) : residenceQuery(REGION_BBOX[region.code]);
      let json: { elements?: OsmElement[] } | null = null;
      let lastError = "";
      for (const endpoint of endpoints) {
        try {
          const res = await ctx.http.get(endpoint, {
            method: "POST",
            headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
            body: `data=${encodeURIComponent(query)}`,
            timeoutMs: 60_000,
          });
          const body = res.text();
          if (res.status === 200 && body.trimStart().startsWith("{")) {
            const parsed = JSON.parse(body) as { elements?: OsmElement[]; remark?: string };
            // Overpass reports timeouts and server errors as a "remark" next to an empty result.
            if (parsed.remark && /error|timeout|timed out|out of memory/i.test(parsed.remark)) {
              lastError = `${new URL(endpoint).host} : ${parsed.remark.slice(0, 200)}`;
            } else {
              json = parsed;
              break;
            }
          } else {
            lastError = `${new URL(endpoint).host} HTTP ${res.status}${body.includes("runtime error") ? " (erreur du serveur Overpass)" : ""}`;
          }
        } catch (err) {
          if (!(err instanceof FetchError)) throw err;
          lastError = `${new URL(endpoint).host} ${err.code}`;
        }
        ctx.log.warn(`Overpass indisponible : ${lastError}`);
      }
      if (!json) throw new FetchError(`Aucun serveur Overpass n'a répondu pour ${region.name} (${lastError})`, "NETWORK", true);
      const now = new Date();
      let n = 0;
      for (const e of json.elements ?? []) {
        if (what === "universities") {
          const u = universityFromOsm(e);
          if (u) { n++; yield { kind: "university", item: u }; }
        } else {
          const r = residenceFromOsm(e, now);
          if (r) { n++; yield { kind: "residence", item: r }; }
        }
      }
      ctx.log.info(`${region.name} : ${n} éléments OpenStreetMap`);
      yield { kind: "checkpoint", cursor: { region: i + 1 } satisfies Cursor, done: i + 1, total: regions.length };
    }
  },
  async test(ctx) {
    const out: string[] = [];
    for (const endpoint of COLLECTOR.overpassEndpoints()) {
      try {
        const res = await ctx.http.get(endpoint, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: `data=${encodeURIComponent('[out:json][timeout:10];node(1);out ids;')}`,
          timeoutMs: 20_000,
        });
        out.push(`${new URL(endpoint).host} : HTTP ${res.status}${res.text().trimStart().startsWith("{") ? " (JSON)" : " (réponse non JSON)"}`);
      } catch (err) {
        out.push(`${new URL(endpoint).host} : ${(err as Error).message}`);
      }
    }
    return out;
  },
};
