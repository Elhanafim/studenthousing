// Similarity signals between two advertisements. Pure functions: tested in isolation.

import { createHash } from "node:crypto";
import { haversineM } from "../geo/distance";
import { fold, tokens } from "../normalize/text";

function hash64(token: string): bigint {
  return createHash("sha1").update(token).digest().readBigUInt64BE(0);
}

/** 64-bit SimHash over word shingles (pairs), as 16 hex characters. Null for very short texts. */
export function simhash(text: string | null | undefined): string | null {
  const words = tokens(text);
  if (words.length < 4) return null;
  const weights = new Array<number>(64).fill(0);
  const features = new Map<string, number>();
  for (let i = 0; i < words.length; i++) {
    const f = i + 1 < words.length ? `${words[i]} ${words[i + 1]}` : words[i];
    features.set(f, (features.get(f) ?? 0) + 1);
  }
  for (const [f, w] of features) {
    const h = hash64(f);
    for (let b = 0; b < 64; b++) weights[b] += (h >> BigInt(b)) & BigInt(1) ? w : -w;
  }
  let out = BigInt(0);
  for (let b = 0; b < 64; b++) if (weights[b] > 0) out |= BigInt(1) << BigInt(b);
  return out.toString(16).padStart(16, "0");
}

export function hamming(a: string, b: string): number {
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let n = 0;
  while (x) {
    n += Number(x & BigInt(1));
    x >>= BigInt(1);
  }
  return n;
}

export function jaccard(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const A = new Set(a);
  const B = new Set(b);
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  return inter / (A.size + B.size - inter);
}

export type DedupeRow = {
  id: string;
  sourceId: string;
  sourceListingId: string | null;
  cityId: string | null;
  title: string;
  description: string | null;
  fingerprint: string | null;
  priceMonthly: number | null;
  type: string | null;
  bedrooms: number | null;
  sizeM2: number | null;
  neighborhoodName: string | null;
  lat: number | null;
  lng: number | null;
  geoPrecision: string | null;
  contactHash: string | null;
  imageSha: string[];
  imageDhash: string[];
};

export type Signal = { key: string; weight: number; detail?: string };

const UNIT_WORDS = new Set(["dh", "dhs", "mad", "dirhams", "dirham", "mois", "month", "m2", "m²", "euros", "eur", "prix", "درهم", "الشهر"]);
/** Title words without numbers, currencies and units: prices are compared separately. */
function titleWords(title: string): string[] {
  return tokens(title).filter((t) => !/^\d+$/.test(t) && !UNIT_WORDS.has(t));
}

function containsWord(text: string, word: string): boolean {
  return ` ${text} `.includes(` ${word} `);
}

/** Score in [0, 1] and the signals behind it. Different cities never match. */
export function compare(a: DedupeRow, b: DedupeRow, priceTolerance = 0.12): { score: number; signals: Signal[] } {
  const signals: Signal[] = [];
  if (!a.cityId || a.cityId !== b.cityId) return { score: 0, signals: [{ key: "city", weight: 0, detail: "villes différentes ou inconnues" }] };
  if (a.sourceId === b.sourceId && a.sourceListingId && a.sourceListingId === b.sourceListingId) {
    return { score: 1, signals: [{ key: "same_source_id", weight: 1 }] };
  }

  if (a.contactHash && a.contactHash === b.contactHash) signals.push({ key: "same_contact", weight: 0.3 });

  // Text: the stronger of the fingerprint distance and the word overlap of the descriptions.
  let text: Signal | null = null;
  if (a.fingerprint && b.fingerprint) {
    const d = hamming(a.fingerprint, b.fingerprint);
    if (d <= 3) text = { key: "text_near_identical", weight: 0.35, detail: `distance ${d}` };
    else if (d <= 8) text = { key: "text_similar", weight: 0.2, detail: `distance ${d}` };
  }
  const da = tokens(a.description);
  const db = tokens(b.description);
  if (da.length >= 8 && db.length >= 8) {
    const jd = jaccard(da, db);
    const w = jd >= 0.8 ? 0.35 : jd >= 0.6 ? 0.3 : jd >= 0.45 ? 0.15 : 0;
    if (w && (!text || w > text.weight)) text = { key: "description_overlap", weight: w, detail: jd.toFixed(2) };
  }
  if (text) signals.push(text);

  const j = jaccard(titleWords(a.title), titleWords(b.title));
  if (j >= 0.8) signals.push({ key: "title_same", weight: 0.2, detail: j.toFixed(2) });
  else if (j >= 0.5) signals.push({ key: "title_close", weight: 0.1, detail: j.toFixed(2) });

  if (a.priceMonthly != null && b.priceMonthly != null) {
    const diff = Math.abs(a.priceMonthly - b.priceMonthly) / Math.max(a.priceMonthly, b.priceMonthly);
    if (diff <= priceTolerance) signals.push({ key: "price_close", weight: 0.15, detail: `${Math.round(diff * 100)} %` });
    else if (diff > 0.3) signals.push({ key: "price_far", weight: -0.35, detail: `${Math.round(diff * 100)} %` });
  }

  if (a.type && b.type) signals.push(a.type === b.type ? { key: "same_type", weight: 0.05 } : { key: "type_differs", weight: -0.3 });
  if (a.bedrooms != null && b.bedrooms != null) {
    signals.push(a.bedrooms === b.bedrooms ? { key: "same_bedrooms", weight: 0.05 } : { key: "bedrooms_differ", weight: -0.25 });
  }
  if (a.sizeM2 && b.sizeM2) {
    const d = Math.abs(a.sizeM2 - b.sizeM2) / Math.max(a.sizeM2, b.sizeM2);
    if (d <= 0.05) signals.push({ key: "same_size", weight: 0.1 });
    else if (d > 0.25) signals.push({ key: "size_differs", weight: -0.2 });
  }
  if (a.neighborhoodName && b.neighborhoodName) {
    if (fold(a.neighborhoodName) === fold(b.neighborhoodName)) signals.push({ key: "same_neighborhood", weight: 0.1 });
    else signals.push({ key: "neighborhood_differs", weight: -0.2 });
  } else {
    // One side names the neighbourhood only in its text.
    const [named, other] = a.neighborhoodName ? [a, b] : [b, a];
    const n = fold(named.neighborhoodName);
    if (n.length >= 3 && containsWord(fold(`${other.title} ${other.description ?? ""}`), n)) {
      signals.push({ key: "same_neighborhood", weight: 0.1, detail: "nommé dans le texte" });
    }
  }
  if (a.lat != null && a.lng != null && b.lat != null && b.lng != null && a.geoPrecision === "EXACT" && b.geoPrecision === "EXACT") {
    const d = haversineM({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng });
    if (d <= 150) signals.push({ key: "same_location", weight: 0.15, detail: `${Math.round(d)} m` });
    else if (d > 2_000) signals.push({ key: "far_apart", weight: -0.4, detail: `${Math.round(d)} m` });
  }

  const shaShared = a.imageSha.some((h) => b.imageSha.includes(h));
  if (shaShared) signals.push({ key: "same_photo", weight: 0.4 });
  else if (a.imageDhash.some((x) => b.imageDhash.some((y) => hamming(x, y) <= 4))) {
    signals.push({ key: "similar_photo", weight: 0.3 });
  }

  const score = Math.max(0, Math.min(1, signals.reduce((s, x) => s + x.weight, 0)));
  return { score: Math.round(score * 100) / 100, signals };
}

export function confidenceOf(score: number, high: number, medium: number): "HIGH" | "MEDIUM" | "LOW" {
  return score >= high ? "HIGH" : score >= medium ? "MEDIUM" : "LOW";
}
