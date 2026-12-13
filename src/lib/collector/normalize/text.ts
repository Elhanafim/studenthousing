// Text helpers shared by every parser: accent/Arabic folding, digits, slugs.

const ARABIC_DIGITS: Record<string, string> = {
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
};

/** Replaces Arabic-Indic and Persian digits with ASCII digits. */
export function asciiDigits(s: string): string {
  return s.replace(/[٠-٩۰-۹]/g, (d) => ARABIC_DIGITS[d] ?? d);
}

/** Lower case, no Latin accents, Arabic letter variants folded, digits ASCII, single spaces. */
export function fold(input: string | null | undefined): string {
  if (!input) return "";
  return asciiDigits(input)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // Latin combining accents
    .replace(/[ً-ٰٟـ]/g, "") // Arabic diacritics and tatweel
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .toLowerCase()
    .replace(/['’`´]/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function slugify(input: string): string {
  const latin = fold(input).replace(/[^a-z0-9 ]/g, " ").trim().replace(/\s+/g, "-");
  return latin || "x";
}

/** Collapses whitespace and strips control characters; returns null for empty text. */
export function cleanText(input: unknown, maxLength = 20_000): string | null {
  if (typeof input !== "string") return null;
  const s = input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[ \t ]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
  if (!s) return null;
  return s.length > maxLength ? s.slice(0, maxLength) : s;
}

/** A short excerpt that ends on a word boundary. */
export function excerpt(input: string | null | undefined, max = 280): string | null {
  const s = cleanText(input ?? null);
  if (!s) return null;
  const flat = s.replace(/\n+/g, " ");
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trim()}…`;
}

/** Word tokens of folded text, without very short or very common words. */
const STOP = new Set([
  "a", "au", "aux", "avec", "dans", "de", "des", "du", "en", "et", "la", "le", "les", "l", "d", "pour", "par",
  "sur", "un", "une", "the", "and", "of", "in", "for", "to", "with", "في", "من", "على", "مع", "و",
]);
export function tokens(input: string | null | undefined): string[] {
  return fold(input).split(" ").filter((t) => t.length > 1 && !STOP.has(t));
}
