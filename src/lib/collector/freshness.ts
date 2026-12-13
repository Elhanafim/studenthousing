// Freshness buckets and the sentence that explains each label to students.

import type { FreshnessBucket } from "@prisma/client";
import { COLLECTOR } from "./config";

export function freshnessBucket(publishedAt: Date | null | undefined, now = new Date()): FreshnessBucket {
  if (!publishedAt) return "UNKNOWN";
  const hours = (now.getTime() - publishedAt.getTime()) / 3_600_000;
  const t = COLLECTOR.freshnessHours;
  if (hours <= t.H24) return "H24";
  if (hours <= t.D3) return "D3";
  if (hours <= t.D7) return "D7";
  if (hours <= t.D15) return "D15";
  if (hours <= t.D30) return "D30";
  return "OLDER";
}

export const FRESHNESS_LABELS: Record<FreshnessBucket, string> = {
  H24: "Publiée il y a moins de 24 h",
  D3: "Publiée ces 3 derniers jours",
  D7: "Publiée cette semaine",
  D15: "Publiée ces 15 derniers jours",
  D30: "Publiée ce mois-ci",
  OLDER: "Publiée il y a plus de 30 jours",
  UNKNOWN: "Date de publication inconnue",
};

/** Filter value → minimum publication date. */
export const RECENT_FILTERS: Record<string, number> = { "1": 1, "3": 3, "7": 7, "15": 15, "30": 30 };

const fmt = (d: Date) => d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Casablanca" });

/** Why a listing carries its freshness label, in one sentence. */
export function freshnessReason(l: {
  publishedAt: Date | null;
  publishedAtSource: string | null;
  publishedAtPrecision: string | null;
  firstSeenAt: Date;
  sourceName: string;
}): string {
  if (!l.publishedAt) {
    return `${l.sourceName} n'indique pas de date de publication. L'annonce a été repérée le ${fmt(l.firstSeenAt)}, ce qui ne dit pas quand elle a été publiée.`;
  }
  const approx = l.publishedAtPrecision === "APPROXIMATE";
  const how =
    l.publishedAtSource === "RELATIVE_TEXT"
      ? "d'après la mention de durée affichée sur l'annonce"
      : l.publishedAtSource === "PAGE_TEXT"
        ? "d'après la date affichée sur l'annonce"
        : "d'après la date fournie par la source";
  return `${approx ? "Publiée vers le" : "Publiée le"} ${fmt(l.publishedAt)}, ${how} (${l.sourceName}).`;
}
