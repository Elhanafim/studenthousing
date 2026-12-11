// Reads a rent out of free text: "2 500 DH/mois", "2.500 MAD", "1500dhs", "٢٥٠٠ درهم",
// "3000 dirhams par mois", "120 € / semaine". Returns null rather than guessing.

import { asciiDigits } from "./text";

export type PricePeriod = "MONTH" | "WEEK" | "DAY" | "YEAR";
export type ParsedPrice = { amount: number; currency: string; period: PricePeriod | null; monthly: number | null };

const CURRENCY = String.raw`(?:mad|dhs?|dirhams?|drh|dh\.|درهم|دراهم|eur|euros?|€|usd|\$)`;
const NUMBER = String.raw`(\d{1,3}(?:[ .  ,]\d{3})+|\d+)(?:[.,](\d{1,2}))?`;
const PERIODS: [RegExp, PricePeriod][] = [
  // "/" is not a word character: "\b/" would never match "DH / mois".
  [/(?:\bpar|\/|\bper|\ba|à)\s*(?:mois|month|mo)\b|\bmensuel|\bmonthly|شهري|في الشهر|للشهر|\/\s*شهر/i, "MONTH"],
  [/(?:\bpar|\/|\bper)\s*(?:semaine|week|sem)\b|hebdo|weekly|أسبوع/i, "WEEK"],
  [/(?:\bpar|\/|\bper)\s*(?:nuit|jour|night|day)\b|nightly|ليلة|يوم/i, "DAY"],
  [/(?:\bpar|\/|\bper)\s*(?:an|année|year)\b|annuel|yearly|سنوي/i, "YEAR"],
];

function toNumber(intPart: string, decimals?: string): number {
  const digits = intPart.replace(/[ .  ,]/g, "");
  return Number(decimals ? `${digits}.${decimals}` : digits);
}

function currencyCode(raw: string): string {
  const r = raw.toLowerCase();
  if (r.includes("eur") || r.includes("€")) return "EUR";
  if (r.includes("usd") || r.includes("$")) return "USD";
  if (/^\s*(?:mad|dhs?|dirhams?|drh|dh\.?|درهم|دراهم)\s*$/i.test(raw)) return "MAD";
  // An ISO code we do not convert (GBP, CAD…): kept, so no MAD rent is derived from it.
  const iso = raw.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(iso) ? iso : "MAD";
}

export function toMonthly(amount: number, period: PricePeriod | null): number | null {
  switch (period) {
    case "MONTH":
    case null:
      return amount;
    case "WEEK":
      return Math.round((amount * 52) / 12);
    case "YEAR":
      return Math.round(amount / 12);
    case "DAY":
      return null; // nightly prices are holiday lets, not student rents
  }
}

/** Plausible monthly rents for student accommodation in Morocco, in MAD. */
export const MONTHLY_RENT_RANGE = { min: 300, max: 40_000 } as const;

/**
 * `currencyHint` is the currency the source states in a separate field (JSON-LD
 * priceCurrency, a feed's currency). It applies to a bare amount; a currency written
 * next to the amount in the text wins. With neither, the amount is taken as MAD.
 */
export function parsePrice(
  input: string | number | null | undefined,
  periodHint?: string | null,
  currencyHint?: string | null,
): ParsedPrice | null {
  if (input == null) return null;
  const stated = currencyHint?.trim() ? currencyCode(currencyHint) : "MAD";
  if (typeof input === "number") {
    if (!Number.isFinite(input) || input <= 0) return null;
    const period = periodFrom(periodHint ?? "");
    return { amount: input, currency: stated, period, monthly: stated === "MAD" ? toMonthly(input, period) : null };
  }
  const text = asciiDigits(input).replace(/\s+/g, " ");
  const re = new RegExp(String.raw`(?:${CURRENCY}\s*${NUMBER})|(?:${NUMBER}\s*${CURRENCY})`, "i");
  const m = text.match(re);
  let amount: number | null = null;
  let currency = "MAD";
  if (m) {
    if (m[1]) amount = toNumber(m[1], m[2]);
    else if (m[3]) amount = toNumber(m[3], m[4]);
    currency = currencyCode(m[0]);
  } else {
    // A bare number is only accepted when it is the whole value (a "price" field).
    const bare = text.trim().match(new RegExp(String.raw`^${NUMBER}$`));
    if (bare) {
      amount = toNumber(bare[1], bare[2]);
      currency = stated;
    }
  }
  if (amount == null || !Number.isFinite(amount) || amount <= 0) return null;
  const period = periodFrom(`${text} ${periodHint ?? ""}`);
  return { amount, currency, period, monthly: currency === "MAD" ? toMonthly(amount, period) : null };
}

function periodFrom(text: string): PricePeriod | null {
  for (const [re, p] of PERIODS) if (re.test(text)) return p;
  return null;
}

/** Monthly MAD rent, or null when it is not a plausible student rent. */
export function plausibleMonthlyRent(p: ParsedPrice | null): number | null {
  if (!p || p.monthly == null || p.currency !== "MAD") return null;
  return p.monthly >= MONTHLY_RENT_RANGE.min && p.monthly <= MONTHLY_RENT_RANGE.max ? Math.round(p.monthly) : null;
}
