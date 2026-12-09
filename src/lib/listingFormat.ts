export const TYPE_LABELS: Record<string, string> = {
  ROOM: "Chambre",
  STUDIO: "Studio",
  APARTMENT: "Appartement",
  COLIVING: "Coliving",
  HOMESTAY: "Chez l'habitant",
};

export const TYPE_OPTIONS = [
  { value: "ROOM", label: "Chambre" },
  { value: "STUDIO", label: "Studio" },
  { value: "APARTMENT", label: "Appartement" },
  { value: "COLIVING", label: "Coliving" },
  { value: "HOMESTAY", label: "Chez l'habitant" },
] as const;

export const LISTING_TYPE_LABELS: Record<string, string> = {
  COLOC: "Colocation",
  SUBLEASE: "Sous-location",
  CESSION: "Cession de chambre",
  STANDARD: "",
};

export function formatMAD(value: number) {
  return `${Math.round(value).toLocaleString("fr-FR").replace(/ /g, " ")} MAD`;
}

// Dates are formatted in UTC: day-only values (availability) are stored at UTC
// midnight, and a fixed zone keeps server and browser output identical.
export function formatShortDate(date: Date | string) {
  return new Date(date)
    .toLocaleDateString("fr-FR", { day: "2-digit", month: "short", timeZone: "UTC" })
    .replace(".", "")
    .toUpperCase();
}

/** "1er septembre 2026", "15 octobre 2026". */
export function formatLongDate(date: Date | string) {
  const d = new Date(date);
  const text = d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return d.getUTCDate() === 1 ? text.replace(/^1 /, "1er ") : text;
}

/** "DISPO. MAINTENANT" or "DÈS LE 01 SEPT" — mirrors the reference's availability meta. */
export function availabilityLabel(availableFrom: Date | string | null | undefined) {
  if (!availableFrom) return "Dispo. maintenant";
  const d = new Date(availableFrom);
  if (d.getTime() <= Date.now()) return "Dispo. maintenant";
  return `Dès le ${formatShortDate(d)}`;
}

export function averageRating(reviews: { rating: number }[] | undefined) {
  if (!reviews || reviews.length === 0) return null;
  const avg = reviews.reduce((s, r) => s + r.rating, 0) / reviews.length;
  return { value: Math.round(avg * 10) / 10, count: reviews.length };
}

export function plural(n: number, one: string, many: string) {
  return `${n.toLocaleString("fr-FR")} ${n > 1 ? many : one}`;
}
