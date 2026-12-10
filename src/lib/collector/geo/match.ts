// Finds the Moroccan city a piece of text refers to, in French, English or Arabic.

import { fold } from "../normalize/text";
import { CITIES, REGIONS, type CitySeed } from "./morocco";

type Needle = { needle: string; city: CitySeed };

let needles: Needle[] | null = null;

function buildNeedles(): Needle[] {
  const list: Needle[] = [];
  for (const city of CITIES) {
    const variants = new Set([city.name, city.nameAr, ...(city.aliases ?? [])].map(fold).filter(Boolean));
    for (const v of variants) list.push({ needle: v, city });
  }
  // Longest first, so "sidi slimane" wins over a shorter name inside it.
  return list.sort((a, b) => b.needle.length - a.needle.length);
}

function containsWord(haystack: string, needle: string): boolean {
  return ` ${haystack} `.includes(` ${needle} `);
}

export type CityMatch = { city: CitySeed; field: "location" | "text" };

/**
 * Looks for a city first in the location fields (address, locality), then in the
 * title/description. Names that are also ordinary words ("tata", "sale") only
 * count when they appear in a location field.
 */
export function matchCity(location: (string | null | undefined)[], text: (string | null | undefined)[] = []): CityMatch | null {
  needles ??= buildNeedles();
  const loc = fold(location.filter(Boolean).join(" "));
  if (loc) {
    for (const n of needles) if (containsWord(loc, n.needle)) return { city: n.city, field: "location" };
  }
  const body = fold(text.filter(Boolean).join(" "));
  if (body) {
    for (const n of needles) if (!n.city.ambiguous && containsWord(body, n.needle)) return { city: n.city, field: "text" };
  }
  return null;
}

export function cityByName(name: string): CitySeed | undefined {
  const f = fold(name);
  return CITIES.find((c) => fold(c.name) === f || fold(c.nameAr) === f || (c.aliases ?? []).some((a) => fold(a) === f));
}

export function regionOf(city: CitySeed) {
  return REGIONS.find((r) => r.code === city.region)!;
}
