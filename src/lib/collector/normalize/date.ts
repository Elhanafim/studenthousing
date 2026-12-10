// Publication dates. A date comes only from what the source states (structured data,
// a timestamp, a "il y a 3 jours" label); the moment we fetched a page is never used
// as a publication date. Relative labels are resolved against the fetch time and
// marked APPROXIMATE.

import { asciiDigits, fold } from "./text";

export type DatePrecision = "EXACT" | "DAY" | "APPROXIMATE";
export type ParsedDate = { date: Date; precision: DatePrecision };

const MONTHS: Record<string, number> = {
  janvier: 0, janv: 0, january: 0, jan: 0, fevrier: 1, fevr: 1, fev: 1, february: 1, feb: 1, mars: 2, march: 2, mar: 2,
  avril: 3, avr: 3, april: 3, apr: 3, mai: 4, may: 4, juin: 5, june: 5, jun: 5, juillet: 6, juil: 6, july: 6, jul: 6,
  aout: 7, august: 7, aug: 7, septembre: 8, sept: 8, sep: 8, september: 8, octobre: 9, oct: 9, october: 9,
  novembre: 10, nov: 10, november: 10, decembre: 11, dec: 11, december: 11,
  // Arabic (Maghreb and Mashriq month names), folded
  يناير: 0, فبراير: 1, مارس: 2, ابريل: 3, ماي: 4, مايو: 4, يونيو: 5, يوليوز: 6, يوليو: 6, غشت: 7, اغسطس: 7, شتنبر: 8, سبتمبر: 8,
  اكتوبر: 9, نونبر: 10, نوفمبر: 10, دجنبر: 11, ديسمبر: 11,
};

const MIN_YEAR = 2000;

function plausible(d: Date, now: Date): boolean {
  return !Number.isNaN(d.getTime()) && d.getUTCFullYear() >= MIN_YEAR && d.getTime() <= now.getTime() + 36 * 3600_000;
}

/** ISO 8601 / RFC 2822 timestamps from structured data, feeds and HTTP headers. */
export function parseMachineDate(value: unknown, now = new Date()): ParsedDate | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  if (typeof value === "number") {
    const ms = value < 1e12 ? value * 1000 : value; // seconds or milliseconds
    const d = new Date(ms);
    return plausible(d, now) ? { date: d, precision: "EXACT" } : null;
  }
  const s = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(`${s}T00:00:00Z`);
    return plausible(d, now) ? { date: d, precision: "DAY" } : null;
  }
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(s)) {
    const d = new Date(s.replace(" ", "T"));
    return plausible(d, now) ? { date: d, precision: "EXACT" } : null;
  }
  if (/^(?:[A-Za-z]{3}, )?\d{1,2} [A-Za-z]{3} \d{4} \d{2}:\d{2}/.test(s)) {
    const d = new Date(s); // RFC 2822 (RSS pubDate, HTTP dates)
    return plausible(d, now) ? { date: d, precision: "EXACT" } : null;
  }
  return null;
}

/** Dates written for people: "12/10/2026", "12 décembre 2026", "il y a 3 jours", "منذ يومين". */
export function parseHumanDate(input: string | null | undefined, fetchedAt: Date): ParsedDate | null {
  if (!input) return null;
  const machine = parseMachineDate(input, fetchedAt);
  if (machine) return machine;
  const s = fold(asciiDigits(input));

  // Relative labels
  // \b is ASCII-only in JavaScript: Arabic words need Unicode-aware boundaries.
  const word = (alts: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${alts})(?![\\p{L}\\p{N}])`, "u");
  if (word("avant hier").test(s)) return relative(fetchedAt, 2, "DAY");
  if (word("aujourd hui|today|اليوم").test(s)) return relative(fetchedAt, 0, "DAY");
  if (word("hier|yesterday|امس|البارحه").test(s)) return relative(fetchedAt, 1, "DAY");
  const rel = s.match(/(?:il y a|ago|depuis|منذ|قبل)?\s*(\d{1,3})\s*(minutes?|mins?|min|heures?|hours?|h|jours?|days?|j|semaines?|weeks?|sem|mois|months?|دقيقه|دقائق|ساعه|ساعات|يوم|ايام|اسبوع|اسابيع|شهر|اشهر)(?![\p{L}\p{N}])/u);
  if (rel && /(il y a|ago|depuis|منذ|قبل)/.test(s)) {
    const n = Number(rel[1]);
    const unit = rel[2];
    if (/^(min|dqyq|دقيق|دقا)/.test(unit) || unit.startsWith("min")) return relativeMs(fetchedAt, n * 60_000);
    if (/^(h|heure|hour|ساع)/.test(unit)) return relativeMs(fetchedAt, n * 3_600_000);
    // "3 days ago" is 72 hours before the page was read, not midnight three days back.
    if (/^(j|jour|day|يوم|ايام)/.test(unit)) return relativeMs(fetchedAt, n * DAY_MS);
    if (/^(sem|week|اسبوع|اسابيع)/.test(unit)) return relativeMs(fetchedAt, n * 7 * DAY_MS);
    if (/^(mois|month|شهر|اشهر)/.test(unit)) return relativeMs(fetchedAt, n * 30 * DAY_MS);
  }
  if (/منذ يومين|قبل يومين/.test(input)) return relativeMs(fetchedAt, 2 * DAY_MS);

  // dd/mm/yyyy or dd-mm-yyyy (Moroccan sites use day-first)
  const dmY = s.match(/\b(\d{1,2})[ /.-](\d{1,2})[ /.-](\d{4})\b/);
  if (dmY) {
    const [d, m, y] = [Number(dmY[1]), Number(dmY[2]) - 1, Number(dmY[3])];
    return fromParts(y, m, d, fetchedAt);
  }
  // 12 décembre 2026 / 12 dec. 2026 / 12 دجنبر 2026
  const named = s.match(/\b(\d{1,2})(?:er)?\s+([\p{L}]+)\s+(\d{4})\b/u);
  if (named && MONTHS[named[2]] !== undefined) return fromParts(Number(named[3]), MONTHS[named[2]], Number(named[1]), fetchedAt);
  return null;
}

function fromParts(y: number, m: number, d: number, now: Date): ParsedDate | null {
  if (m < 0 || m > 11 || d < 1 || d > 31) return null;
  const date = new Date(Date.UTC(y, m, d));
  if (date.getUTCDate() !== d) return null;
  return plausible(date, now) ? { date, precision: "DAY" } : null;
}

function relative(from: Date, days: number, precision: DatePrecision): ParsedDate {
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate() - days));
  return { date: d, precision };
}

const DAY_MS = 86_400_000;

function relativeMs(from: Date, ms: number): ParsedDate {
  return { date: new Date(from.getTime() - ms), precision: "APPROXIMATE" };
}
