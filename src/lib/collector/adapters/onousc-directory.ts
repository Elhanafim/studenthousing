// The public directory of the ONOUSC (Office national des œuvres universitaires sociales
// et culturelles): its network of cités universitaires and its list of private student
// residences and Dar Taliba / Dar Talib. Each table row is read as facts only: city,
// name, gender, address, switchboard phone and the services the office lists.

import { z } from "zod";
import type { RawResidence, SourceAdapter } from "./types";
import type { HousingSource } from "@prisma/client";
import { decodeEntities, htmlTables, type HtmlTable } from "../extract/html";
import { fold, slugify } from "../normalize/text";
import { RobotsDisallowedError } from "../http/source-http";

export const ONOUSC_PAGES = [
  "https://www.onousc.ma/reseaux-des-cites-universitaires",
  "https://www.onousc.ma/residences-privees-et-dour-attaliba",
];

export const onouscConfig = z.object({ pages: z.array(z.string().url()).min(1).max(5).optional(), allowedHosts: z.array(z.string()).optional() });

const ATTRIBUTION = "ONOUSC — Office national des œuvres universitaires sociales et culturelles (onousc.ma)";

const COLUMNS = {
  city: /^ville$/,
  cite: /^cite$/,
  residence: /^residence$/,
  gender: /^genre$/,
  address: /^adresse$/,
  phone: /^tel(ephone)?$/,
  services: /^services?$/,
  sector: /^secteur$/,
} as const;

/** Service labels of the ONOUSC table, as facility keys of the directory. */
const SERVICES: [RegExp, string][] = [
  [/^restauration$/, "restaurant"],
  [/^cafeteria$/, "cafeteria"],
  [/^wi ?fi$/, "wifi"],
  [/^salle d internet$/, "internet_room"],
  [/^salle d etude$/, "study_room"],
  [/^bibliotheque$/, "library"],
  [/^terrain de sport$/, "sports_field"],
  [/^centre medical$/, "medical_center"],
];

function pagesOf(source: Pick<HousingSource, "config">): string[] {
  const cfg = onouscConfig.safeParse(source.config ?? {});
  return (cfg.success && cfg.data.pages) || ONOUSC_PAGES;
}

/** The label as published, with its typography tidied: "Agadir- Annexe", "Chaâbi <Souss>". */
export function tidyLabel(label: string): string {
  return label
    .replace(/\s*<\s*/g, " « ")
    .replace(/\s*>/g, " »")
    .replace(/(\S)«/g, "$1 «")
    .replace(/»(?=\S)/g, "» ")
    .replace(/\s+-\s*|\s*-\s+/g, " – ")
    .replace(/\s+/g, " ")
    .trim();
}

function genderOf(value: string): RawResidence["genderPolicy"] {
  const g = fold(value);
  const girls = /\bfilles\b/.test(g);
  const boys = /\bgarcons\b/.test(g);
  if (girls && boys) return "MIXED";
  if (girls) return "FEMALE_ONLY";
  if (boys) return "MALE_ONLY";
  return null;
}

function servicesOf(cellHtml: string): string[] {
  const out = new Set<string>();
  for (const m of cellHtml.matchAll(/\btitle\s*=\s*"([^"]*)"/gi)) {
    const label = fold(decodeEntities(m[1]));
    const hit = SERVICES.find(([re]) => re.test(label));
    if (hit) out.add(hit[1]);
  }
  return [...out].sort();
}

/** The residences of one ONOUSC table; a table without a city and a name column gives none. */
export function residencesFromOnouscTable(table: HtmlTable, page: string, fetchedAt: Date): RawResidence[] {
  const col = (re: RegExp) => table.headers.findIndex((h) => re.test(fold(h)));
  const city = col(COLUMNS.city);
  const cite = col(COLUMNS.cite);
  const name = cite >= 0 ? cite : col(COLUMNS.residence);
  if (city < 0 || name < 0) return [];
  const network = cite >= 0;
  const [gender, address, phone, services, sector] = [COLUMNS.gender, COLUMNS.address, COLUMNS.phone, COLUMNS.services, COLUMNS.sector].map(col);
  const ids = new Map<string, number>();
  const out: RawResidence[] = [];
  for (const row of table.rows) {
    const cell = (i: number) => (i >= 0 ? (row.cells[i] ?? "").trim() : "");
    const cityName = cell(city);
    const label = tidyLabel(cell(name));
    if (!cityName || !label) continue;
    const sectorValue = cell(sector);
    const folded = fold(label);
    const residenceName = network && !/^cite\b/.test(folded) ? `Cité universitaire ${label}` : label;
    const kindHint = network || /^cite\b/.test(folded)
      ? "cite universitaire"
      : fold(sectorValue) === "public" && /^dar\b/.test(folded)
        ? "foyer"
        : "residence etudiante";
    const baseId = `${network ? "cite" : "residence"}:${slugify(cityName)}:${slugify(label)}`;
    const seen = (ids.get(baseId) ?? 0) + 1;
    ids.set(baseId, seen);
    const addressValue = cell(address);
    const genderPolicy = gender >= 0 ? genderOf(cell(gender)) : null;
    out.push({
      externalId: seen > 1 ? `${baseId}-${seen}` : baseId,
      url: page,
      name: residenceName,
      kindHint,
      location: { city: cityName, address: addressValue.length >= 4 ? addressValue : null },
      phone: cell(phone) || null,
      facilities: services >= 0 ? servicesOf(row.html[services] ?? "") : [],
      genderPolicy,
      genderPolicySource: genderPolicy ? page : null,
      studentOriented: true,
      attribution: ATTRIBUTION,
      fetchedAt,
      data: sectorValue ? { secteur: sectorValue } : undefined,
    });
  }
  return out;
}

export function residencesFromOnouscPage(html: string, page: string, fetchedAt: Date): RawResidence[] {
  return htmlTables(html).flatMap((t) => residencesFromOnouscTable(t, page, fetchedAt));
}

export const onouscDirectory: SourceAdapter = {
  key: "onousc-directory",
  label: "Annuaire de l'ONOUSC",
  description: "Lit les tableaux publics de l'ONOUSC : le réseau des cités universitaires et la liste des résidences privées et Dar Taliba (ville, nom, genre, adresse, standard, services).",
  produces: ["residences"],
  configSchema: onouscConfig,
  samplePaths: (source) => pagesOf(source).map((p) => new URL(p).pathname),
  async *discover(ctx) {
    const pages = onouscConfig.parse(ctx.source.config ?? {}).pages ?? ONOUSC_PAGES;
    const start = (ctx.cursor as { index?: number } | null)?.index ?? 0;
    for (let i = start; i < pages.length; i++) {
      const page = pages[i];
      let html: string | null = null;
      try {
        const res = await ctx.http.get(page);
        if (res.status === 200) html = res.text();
        else ctx.log.warn(`Page non disponible (HTTP ${res.status})`, undefined, page);
      } catch (err) {
        if (!(err instanceof RobotsDisallowedError)) throw err;
        ctx.log.warn("Page interdite par robots.txt : ignorée", undefined, page);
      }
      if (html) {
        const items = residencesFromOnouscPage(html, page, ctx.now);
        if (!items.length) ctx.log.warn("Aucun tableau de cités ou de résidences reconnu : la page a peut-être changé", undefined, page);
        for (const item of items) yield { kind: "residence", item };
      }
      yield { kind: "checkpoint", cursor: { index: i + 1 }, done: i + 1, total: pages.length };
    }
  },
};
