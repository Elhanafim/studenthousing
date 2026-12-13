// The official website of a residence operator. Reads only what the operator publishes
// about its own residences: structured data, business contacts, explicitly stated
// monthly prices, facilities, gender policy and application procedure.

import { z } from "zod";
import type { RawResidence, RawRoomType, SourceAdapter } from "./types";
import { contactLinks, htmlToText, jsonLd, metaTags, pageTitle } from "../extract/html";
import { residenceFromJsonLd } from "../extract/structured";
import { classify } from "../normalize/category";
import { parsePrice } from "../normalize/price";
import { fold } from "../normalize/text";
import { RobotsDisallowedError } from "../http/source-http";

export const residenceSiteConfig = z.object({
  residences: z
    .array(
      z.object({
        externalId: z.string().min(1).max(100),
        name: z.string().min(2).max(200).optional(),
        city: z.string().min(2).max(80),
        pages: z.array(z.string().url()).min(1).max(10),
      }),
    )
    .min(1)
    .max(50),
  allowedHosts: z.array(z.string()).optional(),
});

const ROOM_PRICE =
  /(studio|chambre[^\n.;:]{0,40}|single|double|individuelle|partag[ée]e|appartement[^\n.;:]{0,30})[^\n]{0,80}?(\d[\d\s.,]{2,8})\s*(?:dh|dhs|mad|dirhams?|درهم)\s*(?:ttc\s*)?(?:\/|par|per|في)\s*(?:mois|month|الشهر|شهر)/gi;

export function roomPricesFromText(text: string, url: string): RawRoomType[] {
  const out: RawRoomType[] = [];
  for (const m of text.matchAll(ROOM_PRICE)) {
    const name = m[1].replace(/\s+/g, " ").trim();
    const p = parsePrice(`${m[2]} DH`);
    if (!p) continue;
    const n = fold(name);
    const kind: RawRoomType["kind"] = /studio/.test(n) ? "STUDIO" : /double/.test(n) ? "DOUBLE" : /partag/.test(n) ? "SHARED" : /appartement/.test(n) ? "APARTMENT" : /single|individuel/.test(n) ? "SINGLE" : "OTHER";
    if (!out.some((r) => r.name.toLowerCase() === name.toLowerCase() && r.monthlyPrice === p.amount)) {
      out.push({ kind, name: name.charAt(0).toUpperCase() + name.slice(1), monthlyPrice: p.amount, sourceUrl: url });
    }
    if (out.length >= 20) break;
  }
  return out;
}

export function genderFromText(text: string): { policy: RawResidence["genderPolicy"]; phrase: string } | null {
  const t = fold(text);
  const girls = "(pavillons?|batiments?|blocs?|ailes?) (pour |des )?(les )?(jeunes )?(filles|etudiantes)";
  const boys = "(pavillons?|batiments?|blocs?|ailes?) (pour |des )?(les )?garcons";
  const rules: [RegExp, NonNullable<RawResidence["genderPolicy"]>][] = [
    // "7 pavillons filles, 1 pavillon garçons": both kinds of building are stated.
    [new RegExp(`${girls}\\b.{0,80}\\b${boys}\\b|${boys}\\b.{0,80}\\b${girls}\\b`), "SEPARATE_BUILDINGS"],
    [/(batiments?|blocs?|ailes?|pavillons?) (separes|distincts) (pour )?(les )?(filles|garcons|etudiantes)/, "SEPARATE_BUILDINGS"],
    [/residence (reservee|destinee) (aux|pour les) (filles|jeunes filles|etudiantes)|residence (feminine|pour filles)|reservee aux etudiantes/, "FEMALE_ONLY"],
    [/residence (reservee|destinee) (aux|pour les) (garcons|etudiants de sexe masculin)|residence masculine/, "MALE_ONLY"],
    [/residence mixte|logement mixte|mixed residence/, "MIXED"],
  ];
  for (const [re, policy] of rules) {
    const m = t.match(re);
    if (m) return { policy, phrase: m[0] };
  }
  return null;
}

export function studentOnlyFromText(text: string): boolean {
  return /(reservee?s? (exclusivement )?aux etudiant|exclusivement (aux|pour les) etudiant|uniquement (aux|pour les) etudiant|reserve aux etudiant)/.test(fold(text));
}

function procedureFromText(text: string): string | null {
  const lines = text.split("\n").filter((l) => /r[ée]servation|inscription|dossier|candidature|pi[èe]ces? (à fournir|requises)|حجز|التسجيل/i.test(l) && l.length > 30);
  const joined = lines.slice(0, 4).join(" ").trim();
  return joined ? joined.slice(0, 800) : null;
}

export const residenceWebsite: SourceAdapter = {
  key: "residence-website",
  label: "Site officiel d'une résidence",
  description: "Lit les pages publiques désignées du site d'un exploitant de résidence (données structurées, contacts professionnels, prix mensuels affichés).",
  produces: ["residences"],
  configSchema: residenceSiteConfig,
  samplePaths: (source) => {
    const cfg = residenceSiteConfig.safeParse(source.config);
    return cfg.success ? cfg.data.residences.flatMap((r) => r.pages.map((p) => new URL(p).pathname)) : ["/"];
  },
  async *discover(ctx) {
    const cfg = residenceSiteConfig.parse(ctx.source.config);
    const start = (ctx.cursor as { index?: number } | null)?.index ?? 0;
    for (let i = start; i < cfg.residences.length; i++) {
      const r = cfg.residences[i];
      const now = new Date();
      const merged: RawResidence = { externalId: r.externalId, name: r.name ?? "", url: r.pages[0], location: { city: r.city }, fetchedAt: now, facilities: [], roomTypes: [] };
      const texts: string[] = [];
      for (const page of r.pages) {
        let html: string;
        try {
          const res = await ctx.http.get(page);
          if (res.status !== 200) {
            ctx.log.warn(`Page non disponible (HTTP ${res.status})`, undefined, page);
            continue;
          }
          html = res.text();
        } catch (err) {
          if (err instanceof RobotsDisallowedError) {
            ctx.log.warn("Page interdite par robots.txt : ignorée", undefined, page);
            continue;
          }
          throw err;
        }
        const ld = residenceFromJsonLd(jsonLd(html), page, now);
        const meta = metaTags(html);
        const text = htmlToText(html);
        texts.push(text);
        if (ld) {
          merged.name ||= ld.name ?? "";
          merged.description ??= ld.description ?? null;
          merged.location = { ...ld.location, ...merged.location, city: r.city };
          merged.email ??= ld.email ?? null;
          merged.phone ??= ld.phone ?? null;
          merged.website ??= ld.website ?? null;
          merged.facilities = [...new Set([...(merged.facilities ?? []), ...(ld.facilities ?? [])])];
          merged.roomTypes = [...(merged.roomTypes ?? []), ...(ld.roomTypes ?? [])];
          merged.images = [...(merged.images ?? []), ...(ld.images ?? [])];
        }
        merged.name ||= meta["og:site_name"] ?? meta["og:title"] ?? pageTitle(html) ?? "";
        merged.description ??= meta["og:description"] ?? meta.description ?? null;
        const contacts = contactLinks(html);
        merged.email ??= contacts.emails[0] ?? null;
        merged.phone ??= contacts.phones[0] ?? null;
        merged.website ??= new URL(page).origin;
        merged.roomTypes = [...(merged.roomTypes ?? []), ...roomPricesFromText(text, page)];
        const gender = genderFromText(text);
        if (gender && !merged.genderPolicy) {
          merged.genderPolicy = gender.policy;
          merged.genderPolicySource = page;
        }
      }
      if (!texts.length) continue;
      const all = texts.join("\n");
      merged.studentOnly = studentOnlyFromText(all) || null;
      merged.studentOriented = /etudiant|student|طالب/.test(fold(all)) || null;
      merged.applicationProcedure = procedureFromText(all);
      const cls = classify(merged.name, all);
      merged.facilities = [...new Set([...(merged.facilities ?? []), ...cls.amenities])];
      merged.kindHint = "residence etudiante";
      merged.attribution = `Site officiel : ${new URL(r.pages[0]).hostname}`;
      if (merged.name) yield { kind: "residence", item: merged };
      yield { kind: "checkpoint", cursor: { index: i + 1 }, done: i + 1, total: cfg.residences.length };
    }
  },
};
