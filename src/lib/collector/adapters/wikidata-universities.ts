// Universities and higher-education institutions of Morocco from the Wikidata Query
// Service (CC0). One query per run; the result is small (about a hundred items).

import type { RawUniversity, SourceAdapter } from "./types";

const ENDPOINT = "https://query.wikidata.org/sparql";

// Instances of "higher education institution" (Q38723) or any subclass, located in Morocco.
// The optimizer hint keeps the subclass walk after the country filter (the query otherwise times out).
export const UNIVERSITY_QUERY = `SELECT DISTINCT ?item ?itemLabel ?arLabel ?coord ?website ?cityLabel ?short ?typeLabel WHERE {
  hint:Query hint:optimizer "None" .
  ?item wdt:P17 wd:Q1028 .
  ?item wdt:P31 ?type .
  ?type wdt:P279* wd:Q38723 .
  FILTER NOT EXISTS { ?item wdt:P576 [] }
  OPTIONAL { ?item wdt:P625 ?coord }
  OPTIONAL { ?item wdt:P856 ?website }
  OPTIONAL { ?item wdt:P131 ?city }
  OPTIONAL { ?item wdt:P1813 ?short FILTER(LANG(?short) IN ("fr", "en", "mul")) }
  OPTIONAL { ?item rdfs:label ?arLabel FILTER(LANG(?arLabel) = "ar") }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "fr,en,ar". }
}`;

type Binding = Record<string, { value: string } | undefined>;

export function parsePoint(wkt: string | undefined): { lat: number; lng: number } | null {
  const m = wkt?.match(/Point\(([-\d.]+) ([-\d.]+)\)/);
  return m ? { lng: Number(m[1]), lat: Number(m[2]) } : null;
}

/** Public or private only when Wikidata's own type says so (e.g. "université publique"); never guessed from the name. */
export function kindOf(types: string[]): RawUniversity["kind"] {
  const t = types.join(" | ").toLowerCase();
  const priv = /privée|private|privé/.test(t);
  const pub = /publique|public /.test(`${t} `);
  if (priv && !pub) return "PRIVATE";
  if (pub && !priv) return "PUBLIC";
  return "UNKNOWN";
}

export function universitiesFromSparql(json: { results?: { bindings?: Binding[] } }): RawUniversity[] {
  const byItem = new Map<string, { b: Binding; types: Set<string> }>();
  for (const b of json.results?.bindings ?? []) {
    const id = b.item?.value;
    if (!id) continue;
    const entry = byItem.get(id) ?? { b, types: new Set<string>() };
    if (b.typeLabel?.value) entry.types.add(b.typeLabel.value);
    if (!entry.b.coord && b.coord) entry.b = { ...entry.b, coord: b.coord };
    if (!entry.b.cityLabel && b.cityLabel) entry.b = { ...entry.b, cityLabel: b.cityLabel };
    byItem.set(id, entry);
  }
  const out: RawUniversity[] = [];
  for (const [id, { b, types }] of byItem) {
    const qid = id.split("/").pop()!;
    const name = b.itemLabel?.value ?? "";
    const point = parsePoint(b.coord?.value);
    out.push({
      externalId: qid,
      wikidataId: qid,
      name,
      nameAr: b.arLabel?.value ?? null,
      shortName: b.short?.value ?? null,
      kind: kindOf([...types]),
      cityName: b.cityLabel?.value && !/^Q\d+$/.test(b.cityLabel.value) ? b.cityLabel.value : null,
      lat: point?.lat ?? null,
      lng: point?.lng ?? null,
      website: b.website?.value ?? null,
      attribution: "Wikidata (CC0)",
    });
  }
  return out;
}

export const wikidataUniversities: SourceAdapter = {
  key: "wikidata-universities",
  label: "Wikidata — établissements d'enseignement supérieur",
  description: "Requête SPARQL officielle de Wikidata (licence CC0). Alimente la liste des universités et écoles.",
  produces: ["universities"],
  async *discover(ctx) {
    const url = `${ENDPOINT}?query=${encodeURIComponent(UNIVERSITY_QUERY)}`;
    const res = await ctx.http.get(url, { headers: { accept: "application/sparql-results+json" }, timeoutMs: 65_000 });
    if (res.status !== 200) throw new Error(`Wikidata a répondu HTTP ${res.status}`);
    const items = universitiesFromSparql(JSON.parse(res.text()));
    ctx.log.info(`${items.length} établissements reçus de Wikidata`);
    let done = 0;
    for (const item of items) {
      yield { kind: "university", item };
      done++;
    }
    yield { kind: "checkpoint", cursor: null, done, total: items.length };
  },
  async test(ctx) {
    const res = await ctx.http.get(`${ENDPOINT}?query=${encodeURIComponent("SELECT ?x WHERE { wd:Q1028 wdt:P36 ?x }")}`, {
      headers: { accept: "application/sparql-results+json" },
    });
    return [`Point d'accès SPARQL : HTTP ${res.status}`];
  },
};
