// Availability state machine. One answer never removes an advertisement: a page has to
// be gone on several checks spread over at least two days, and network errors never
// change the status (they only make it UNKNOWN after many attempts).

import type { AvailabilityStatus } from "@prisma/client";
import { COLLECTOR } from "./config";
import type { VerifyResult } from "./adapters/types";
import { htmlToText } from "./extract/html";
import { fold } from "./normalize/text";
import { FetchError, RobotsDisallowedError, type SourceHttp } from "./http/source-http";
import { ComplianceError } from "./compliance";
import { DeadlineError } from "./http/throttle";

export type VerifyState = {
  availabilityStatus: AvailabilityStatus;
  consecutiveGoneChecks: number;
  goneSince: Date | null;
  consecutiveErrorChecks: number;
};

export type VerifyTransition = VerifyState & {
  availabilityReason: string;
  lastVerifiedAt: Date | null;
  nextVerificationAt: Date | null;
  changed: boolean;
};

const HOUR = 3_600_000;

export function applyVerification(prev: VerifyState, r: VerifyResult, now: Date, verifyIntervalMinutes: number): VerifyTransition {
  const v = COLLECTOR.verification;
  const next = (ms: number) => new Date(now.getTime() + ms);
  let out: VerifyTransition;

  switch (r.outcome) {
    case "OK": {
      let status: AvailabilityStatus = prev.availabilityStatus;
      let reason: string;
      if (r.availableHint) {
        status = "AVAILABLE";
        reason = "La source indique que le logement est disponible.";
      } else if (prev.availabilityStatus === "AVAILABLE") {
        reason = "Annonce toujours en ligne ; disponibilité indiquée par la source lors d'une vérification précédente.";
      } else if (prev.availabilityStatus === "UNAVAILABLE" || prev.availabilityStatus === "EXPIRED") {
        // Taken off the market once: only the source can say it is back.
        reason = "Annonce toujours en ligne, mais la source l'a indiquée comme non disponible.";
      } else {
        status = "PROBABLY_AVAILABLE";
        reason = "Annonce en ligne et sans mention de location lors de la dernière vérification.";
      }
      out = {
        availabilityStatus: status,
        availabilityReason: reason,
        consecutiveGoneChecks: 0,
        goneSince: null,
        consecutiveErrorChecks: 0,
        lastVerifiedAt: now,
        nextVerificationAt: next(verifyIntervalMinutes * 60_000),
        changed: false,
      };
      break;
    }
    case "RENTED":
      out = {
        ...prev,
        availabilityStatus: "UNAVAILABLE",
        availabilityReason: `La source indique que le logement n'est plus disponible (${r.reason}).`,
        consecutiveErrorChecks: 0,
        lastVerifiedAt: now,
        nextVerificationAt: next(7 * 24 * HOUR),
        changed: false,
      };
      break;
    case "EXPIRED":
      out = {
        ...prev,
        availabilityStatus: "EXPIRED",
        availabilityReason: `La source indique que l'annonce a expiré (${r.reason}).`,
        consecutiveErrorChecks: 0,
        lastVerifiedAt: now,
        nextVerificationAt: null,
        changed: false,
      };
      break;
    case "GONE": {
      const gone = prev.consecutiveGoneChecks + 1;
      const since = prev.goneSince ?? now;
      const removed = gone >= v.goneChecksBeforeRemoved && now.getTime() - since.getTime() >= v.goneMinSpanMs;
      out = {
        availabilityStatus: removed ? "REMOVED" : prev.availabilityStatus,
        availabilityReason: removed
          ? `Annonce introuvable sur la source lors de ${gone} vérifications depuis le ${since.toLocaleDateString("fr-FR")}.`
          : `Annonce introuvable lors de la dernière vérification (${gone}/${v.goneChecksBeforeRemoved}) ; nouvelle vérification prévue.`,
        consecutiveGoneChecks: gone,
        goneSince: since,
        consecutiveErrorChecks: 0,
        lastVerifiedAt: now,
        nextVerificationAt: removed ? null : next(24 * HOUR),
        changed: false,
      };
      break;
    }
    case "ROBOTS_BLOCKED":
      out = {
        ...prev,
        availabilityReason: "Vérification impossible : robots.txt interdit désormais cette page.",
        lastVerifiedAt: null,
        nextVerificationAt: next(7 * 24 * HOUR),
        changed: false,
      };
      break;
    case "ERROR":
    default: {
      const errors = prev.consecutiveErrorChecks + 1;
      const unknown = errors >= v.errorChecksBeforeUnknown && prev.availabilityStatus !== "REMOVED" && prev.availabilityStatus !== "EXPIRED";
      out = {
        ...prev,
        availabilityStatus: unknown ? "UNKNOWN" : prev.availabilityStatus,
        availabilityReason: unknown
          ? `Source injoignable lors de ${errors} vérifications successives.`
          : `Vérification impossible (${r.reason}) ; nouvel essai prévu.`,
        consecutiveErrorChecks: errors,
        lastVerifiedAt: null,
        nextVerificationAt: next(Math.min(48, 6 * errors) * HOUR),
        changed: false,
      };
    }
  }
  out.changed = out.availabilityStatus !== prev.availabilityStatus;
  return out;
}

// Conservative markers: a sentence a site writes about the advertisement itself.
const RENTED = [
  /\b(ce logement|cette annonce|ce bien|l'appartement|le studio|la chambre) (est|a ete) (deja )?(loue|louee|reserve|reservee)\b/,
  /\bdeja (loue|louee)\b/,
  /\bn est plus disponible\b/,
  /\bno longer available\b/,
  /\b(has been|already) (rented|let|taken)\b/,
  /تم (الكراء|الايجار|كراء)/,
  /لم يعد متاحا/,
];
const EXPIRED = [/\bannonce (a )?expire/, /\bcette annonce (a ete|est) (supprimee|desactivee|retiree)\b/, /\blisting (has )?expired\b/, /انتهت صلاحيه الاعلان/];

export function detectMarkers(html: string): { outcome: "RENTED" | "EXPIRED"; marker: string } | null {
  const text = fold(htmlToText(html).slice(0, 200_000)).replace(/’/g, " ");
  for (const re of EXPIRED) {
    const m = text.match(re);
    if (m) return { outcome: "EXPIRED", marker: m[0] };
  }
  for (const re of RENTED) {
    const m = text.match(re);
    if (m) return { outcome: "RENTED", marker: m[0] };
  }
  return null;
}

/** Re-reads an advertisement page and classifies the answer. */
export async function genericVerify(http: SourceHttp, url: string): Promise<VerifyResult> {
  try {
    const res = await http.get(url);
    if (res.status === 404 || res.status === 410) return { outcome: "GONE", httpStatus: res.status, reason: `HTTP ${res.status}` };
    if (res.status >= 500 || res.status === 429) return { outcome: "ERROR", httpStatus: res.status, reason: `HTTP ${res.status}` };
    if (res.status >= 400) return { outcome: "ERROR", httpStatus: res.status, reason: `HTTP ${res.status}` };
    const original = new URL(url);
    const final = new URL(res.url);
    if (res.redirects.length > 0 && (final.pathname === "/" || final.pathname.split("/").filter(Boolean).length < original.pathname.split("/").filter(Boolean).length - 1)) {
      return { outcome: "GONE", httpStatus: res.status, reason: "redirigée vers une page générale" };
    }
    const marker = detectMarkers(res.text());
    if (marker) return { outcome: marker.outcome, httpStatus: res.status, reason: `« ${marker.marker} »` };
    return { outcome: "OK", httpStatus: res.status, reason: "page en ligne" };
  } catch (err) {
    if (err instanceof RobotsDisallowedError) return { outcome: "ROBOTS_BLOCKED", reason: "robots.txt" };
    if (err instanceof DeadlineError || err instanceof ComplianceError) throw err;
    if (err instanceof FetchError) return { outcome: "ERROR", reason: err.code };
    throw err;
  }
}
