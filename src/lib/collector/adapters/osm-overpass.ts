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

const RETRY_PAUSE_MS = 20_000;

type OsmElement = { type: "node" | "way" | "relation"; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> };

const FACILITY_TAGS: [string, string, string][] = [
  ["internet_access", "wlan", "wifi"],
  ["internet_access", "yes", "internet"],
  ["wheelchair", "yes", "accessibility"],
  ["laundry", "yes", "laundry"],
];

// Tags that say an element is something other than housing: a pharmacy, mosque or restaurant
// named after the nearby cité universitaire is not a residence.
const OTHER_PURPOSE_KEYS = ["shop", "healthcare", "office", "tourism", "leisure", "craft", "sport", "religion", "public_transport", "railway", "highway", "landuse"];
const HOUSING_AMENITY = new Set(["dormitory", "student_accommodation"]);
const CAMPUS_AMENITY = new Set(["university", "college"]);
const FORMER = /(^|\s)(ancien(ne)?|ex-|désaffectée?|abandonnée?|fermée?)(\s|$)/i;
const HOUSING_BUILDING = new Set(["dormitory", "residential", "apartments", "yes", "house", "hall_of_residence"]);
const STARTS_AS_RESIDENCE = new RegExp(`^\\s*((la|le|al|el)\\s+)?${RESIDENCE_NAME}`, "i");

/**
 * Whether an element is student housing. An explicit tag (building=dormitory, a housing amenity)
 * is enough; a name match alone needs the name to begin with the residence phrase and no tag
 * that gives the element another purpose (a campus tag is allowed, see below).
 */
export function isStudentHousing(t: Record<string, string>, name: string): boolean {
  // A place mapped as closed, or named as a former residence, is not one any more.
  if (["disused", "abandoned", "demolished", "was:amenity", "disused:amenity", "abandoned:amenity"].some((k) => t[k])) return false;
  if (FORMER.test(name)) return false;
  if (t.building === "dormitory" || HOUSING_AMENITY.has(t.amenity ?? "")) return true;
  // Cités universitaires are often mapped as amenity=university; their name still says what they are.
  if (t.amenity && !CAMPUS_AMENITY.has(t.amenity)) return false;
  if (OTHER_PURPOSE_KEYS.some((k) => t[k])) return false;
  if (t.building && !HOUSING_BUILDING.has(t.building)) return false;
  return [name, t["name:fr"], t["name:ar"]].some((n) => n && STARTS_AS_RESIDENCE.test(n));
}

export function residenceFromOsm(e: OsmElement, fetchedAt: Date): RawResidence | null {
  const t = e.tags ?? {};
  const name = t.name ?? t["name:fr"] ?? t["name:ar"];
  if (!name) return null;
  if (!isStudentHousing(t, name)) return null;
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

/** Splits a bounding box into tiles of at most `step` degrees a side: a whole region in one query times out on public servers. */
export function tiles([south, west, north, east]: [number, number, number, number], step = 1): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  const rows = Math.max(1, Math.ceil((north - south) / step - 1e-9));
  const cols = Math.max(1, Math.ceil((east - west) / step - 1e-9));
  const round = (n: number) => Math.round(n * 1e4) / 1e4;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      out.push([
        round(south + ((north - south) * r) / rows),
        round(west + ((east - west) * c) / cols),
        round(south + ((north - south) * (r + 1)) / rows),
        round(west + ((east - west) * (c + 1)) / cols),
      ]);
    }
  }
  return out;
}

// `region` is the cursor of jobs saved before regions were split into tiles.
type Cursor = { tile: number } | { region: number };

export const osmOverpass: SourceAdapter = {
  key: "osm-overpass",
  label: "OpenStreetMap — Overpass API",
  description: "Résidences universitaires, internats, foyers et universités cartographiés dans OpenStreetMap (ODbL), région par région.",
  produces: ["residences", "universities"],
  async *discover(ctx, what) {
    const endpoints = COLLECTOR.overpassEndpoints();
    const regions = [...REGIONS].sort((a, b) => a.priority - b.priority).filter((r) => !ctx.scope.regionId || r.code === ctx.scope.regionId || r.slug === ctx.scope.regionId);
    const work = regions.flatMap((region) => {
      const parts = tiles(REGION_BBOX[region.code]);
      return parts.map((bbox, k) => ({ region, bbox, label: parts.length > 1 ? `${region.name} (zone ${k + 1}/${parts.length})` : region.name }));
    });
    const cursor = ctx.cursor as Cursor | null;
    const start = !cursor ? 0 : "tile" in cursor ? cursor.tile : Math.max(0, work.findIndex((w) => w.region === regions[cursor.region]));
    for (let i = start; i < work.length; i++) {
      const { bbox, label } = work[i];
      const query = what === "universities" ? universityQuery(bbox) : residenceQuery(bbox);
      let json: { elements?: OsmElement[] } | null = null;
      // An empty answer is kept only if no other server has data: some public servers answer
      // with an empty result while their database is incomplete.
      let empty: { elements?: OsmElement[] } | null = null;
      let lastError = "";
      // Public servers come and go: when none answers, wait a little and go round them once more.
      for (let round = 0; round < 2 && !json && !(round > 0 && empty); round++) {
        if (round > 0) {
          if (Date.now() + RETRY_PAUSE_MS + 60_000 > ctx.deadline) break;
          await new Promise((r) => setTimeout(r, RETRY_PAUSE_MS));
        }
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
              } else if (!parsed.elements?.length) {
                empty ??= parsed;
                continue;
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
      }
      json ??= empty;
      if (!json) throw new FetchError(`Aucun serveur Overpass n'a répondu pour ${label} (${lastError})`, "NETWORK", true);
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
      ctx.log.info(`${label} : ${n} éléments OpenStreetMap retenus sur ${json.elements?.length ?? 0} reçus`);
      yield { kind: "checkpoint", cursor: { tile: i + 1 } satisfies Cursor, done: i + 1, total: work.length };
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
