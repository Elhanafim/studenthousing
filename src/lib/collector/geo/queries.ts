// Search queries for the discovery agent, generated from the geography: every
// university city (and, for the largest, their student neighbourhoods) in French,
// Arabic and English, in the regions' priority order. Pure: the same input always
// gives the same list, so a job can resume from an index.

import { CITIES, REGIONS, type CitySeed } from "./morocco";
import { STUDENT_NEIGHBORHOODS } from "./neighborhoods";

export type QueryLanguage = "fr" | "ar" | "en";
export type QueryKind = "room" | "colocation" | "studio" | "residence";
export type SearchQuery = { q: string; lang: QueryLanguage; kind: QueryKind; city: string; neighborhood?: string };

const CITY_TEMPLATES: Record<QueryLanguage, { kind: QueryKind; t: string }[]> = {
  fr: [
    { kind: "room", t: "chambre à louer étudiant {city}" },
    { kind: "colocation", t: "colocation étudiant {city}" },
    { kind: "studio", t: "studio meublé étudiant {city}" },
    { kind: "residence", t: "résidence étudiante privée {city}" },
  ],
  ar: [
    { kind: "room", t: "غرفة للكراء للطلبة في {city}" },
    { kind: "colocation", t: "كراء شقة مشتركة للطلبة {city}" },
    { kind: "residence", t: "سكن طلابي {city}" },
  ],
  en: [
    { kind: "room", t: "student room for rent {city}" },
    { kind: "residence", t: "student accommodation {city} Morocco" },
  ],
};

const NEIGHBORHOOD_TEMPLATES: Record<QueryLanguage, { kind: QueryKind; t: string }[]> = {
  fr: [{ kind: "room", t: "chambre étudiant {neighborhood} {city}" }],
  ar: [{ kind: "room", t: "غرفة للطلبة {neighborhood} {city}" }],
  en: [],
};

/** English names where they differ from the French ones, without accents otherwise. */
const ENGLISH_NAMES: Record<string, string> = {
  Fès: "Fez",
  Tanger: "Tangier",
  Meknès: "Meknes",
  Tétouan: "Tetouan",
  Salé: "Sale",
  Kénitra: "Kenitra",
  Laâyoune: "Laayoune",
};

export function englishName(city: string): string {
  return ENGLISH_NAMES[city] ?? city.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

function nameIn(c: CitySeed, lang: QueryLanguage): string {
  return lang === "ar" ? c.nameAr : lang === "en" ? englishName(c.name) : c.name;
}

export type QueryOptions = {
  /** City names to cover (as in geo/morocco.ts). Default: every university city. */
  cities?: string[];
  languages?: QueryLanguage[];
  kinds?: QueryKind[];
  /** Add neighbourhood-level queries for the cities that have student neighbourhoods. */
  neighborhoods?: boolean;
};

export function buildSearchQueries(opts: QueryOptions = {}): SearchQuery[] {
  const languages = opts.languages ?? ["fr", "ar", "en"];
  const kinds = opts.kinds ? new Set(opts.kinds) : null;
  const order = new Map(REGIONS.map((r) => [r.code, r.priority]));
  const wanted = opts.cities ? new Set(opts.cities) : null;
  const cities = CITIES.filter((c) => (wanted ? wanted.has(c.name) : c.university)).sort(
    (a, b) => (order.get(a.region) ?? 99) - (order.get(b.region) ?? 99),
  );
  const out: SearchQuery[] = [];
  const seen = new Set<string>();
  const push = (q: SearchQuery) => {
    const key = q.q.toLowerCase();
    if (seen.has(key) || (kinds && !kinds.has(q.kind))) return;
    seen.add(key);
    out.push(q);
  };
  for (const c of cities) {
    for (const lang of languages) {
      for (const { kind, t } of CITY_TEMPLATES[lang]) push({ q: t.replace("{city}", nameIn(c, lang)), lang, kind, city: c.name });
    }
    if (opts.neighborhoods !== false) {
      for (const n of STUDENT_NEIGHBORHOODS.filter((x) => x.city === c.name)) {
        for (const lang of languages) {
          for (const { kind, t } of NEIGHBORHOOD_TEMPLATES[lang]) {
            push({ q: t.replace("{neighborhood}", lang === "ar" ? n.nameAr : n.name).replace("{city}", nameIn(c, lang)), lang, kind, city: c.name, neighborhood: n.name });
          }
        }
      }
    }
  }
  return out;
}
