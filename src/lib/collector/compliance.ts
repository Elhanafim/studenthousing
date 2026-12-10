// Source compliance. A source may be collected from only when its compliance decision
// is APPROVED, and that decision is recomputed here, from the stored review, before
// every run. A database CHECK constraint also refuses isActive = true without approval.
//
// PROHIBITED_DOMAINS is the hard stop: whatever an admin enters, these domains can
// never be activated. Each entry records why (reviewed 2026-12-10, see
// docs/collector/SOURCES.md). The way to integrate one of them is a written
// agreement or an official API: remove the entry in a reviewed code change, with
// the agreement as evidence.

import type { HousingSource } from "@prisma/client";

export const PROHIBITED_DOMAINS: Record<string, string> = {
  "avito.ma": "Accès automatisé refusé par le site (HTTP 403, protection anti-robots) ; aucune API publique. Partenariat requis.",
  "mubawab.ma": "Les CGU interdisent l'extraction et l'« aspiration » du contenu des bases de données.",
  "agenz.ma": "Les CGU interdisent d'extraire toute donnée du site sans autorisation écrite préalable.",
  "sarouty.ma": "Les CGU interdisent de reprendre les documents du site sur un autre portail sans consentement préalable.",
  "marocannonces.com": "robots.txt interdit tout le site aux robots génériques (User-agent: * / Disallow: /).",
  "housinganywhere.com": "Les CGV interdisent les robots, crawlers et le scraping.",
  "yakeey.com": "Accès automatisé bloqué par le site (HTTP 403).",
  "facebook.com": "Réseau social : contenus derrière authentification, groupes privés ; usage limité à la découverte manuelle.",
  "instagram.com": "Réseau social : contenus derrière authentification ; usage limité à la découverte manuelle.",
  "tiktok.com": "Réseau social : usage limité à la découverte manuelle.",
  "x.com": "Réseau social : usage limité à la découverte manuelle.",
  "twitter.com": "Réseau social : usage limité à la découverte manuelle.",
  "linkedin.com": "Réseau social : contenus derrière authentification.",
  "whatsapp.com": "Messagerie privée.",
  "t.me": "Messagerie : groupes et canaux non destinés à l'extraction.",
  "telegram.org": "Messagerie : groupes et canaux non destinés à l'extraction.",
};

export function registrableDomain(hostOrUrl: string): string {
  let host = hostOrUrl.trim().toLowerCase();
  try {
    if (host.includes("://")) host = new URL(host).hostname;
  } catch {
    /* keep as is */
  }
  host = host.replace(/^www\./, "").replace(/\.$/, "");
  return host;
}

export function prohibitedReason(hostOrUrl: string): string | null {
  const host = registrableDomain(hostOrUrl);
  for (const [domain, reason] of Object.entries(PROHIBITED_DOMAINS)) {
    if (host === domain || host.endsWith(`.${domain}`)) return reason;
  }
  return null;
}

const CRAWL_METHODS = new Set(["HTML", "JSON_LD", "SITEMAP", "RSS"]);

export type ComplianceInput = Pick<
  HousingSource,
  | "domain" | "websiteUrl" | "category" | "acquisitionMethod" | "adapterKey" | "permissionStatus" | "permissionEvidence"
  | "robotsStatus" | "termsStatus" | "contentPolicy" | "imagePolicy"
>;

export type ComplianceResult = { decision: "APPROVED" | "BLOCKED" | "PENDING_REVIEW"; reasons: string[] };

/** Pure function: the decision that follows from a source's recorded review. */
export function evaluateCompliance(s: ComplianceInput, adapterExists: (key: string) => boolean): ComplianceResult {
  const blocked: string[] = [];
  const pending: string[] = [];

  const prohibited = prohibitedReason(s.domain) ?? prohibitedReason(s.websiteUrl);
  if (prohibited) blocked.push(`Source interdite : ${prohibited}`);
  if (s.permissionStatus === "DENIED") blocked.push("Autorisation refusée par la source.");
  const granted = s.permissionStatus === "GRANTED";
  if (granted && !s.permissionEvidence?.trim()) pending.push("Autorisation indiquée sans preuve (référence de l'accord, date, contact).");
  if (s.termsStatus === "PROHIBITS" && !granted) blocked.push("Les conditions d'utilisation interdisent la collecte automatisée.");
  const crawls = CRAWL_METHODS.has(s.acquisitionMethod);
  if (crawls && s.robotsStatus === "DISALLOWED") blocked.push("robots.txt interdit les pages à collecter.");
  if (s.acquisitionMethod === "MANUAL") blocked.push("Source manuelle : aucune collecte automatique.");

  if (s.permissionStatus === "UNKNOWN") pending.push("Statut d'autorisation non déterminé.");
  if (s.termsStatus === "NOT_REVIEWED") pending.push("Conditions d'utilisation non examinées.");
  if (crawls && (s.robotsStatus === "UNKNOWN" || s.robotsStatus === "UNREACHABLE")) pending.push("robots.txt non vérifié ou injoignable.");
  if (s.permissionStatus === "NOT_REQUIRED") {
    const official = ["RESIDENCE_OPERATOR", "UNIVERSITY", "PUBLIC_INSTITUTION"].includes(s.category);
    if (!official) pending.push("« Autorisation non requise » ne vaut que pour le site officiel d'un établissement.");
    if (s.contentPolicy === "FULL") pending.push("Reprise intégrale du texte sans accord ni licence ouverte.");
    if (s.imagePolicy === "STORE") pending.push("Copie des photos sans accord ni licence ouverte.");
  }
  if (s.contentPolicy === "FULL" && !granted && s.permissionStatus !== "OPEN_LICENSE") {
    pending.push("Le texte intégral demande un accord ou une licence ouverte.");
  }
  if (s.imagePolicy === "STORE" && !granted && s.permissionStatus !== "OPEN_LICENSE") {
    pending.push("La copie des photos demande un accord ou une licence ouverte.");
  }
  if (!s.adapterKey || !adapterExists(s.adapterKey)) pending.push("Aucun adaptateur de collecte pour cette source.");

  if (blocked.length) return { decision: "BLOCKED", reasons: blocked };
  if (pending.length) return { decision: "PENDING_REVIEW", reasons: pending };
  return { decision: "APPROVED", reasons: ["Revue complète : autorisation, conditions et robots.txt compatibles avec la collecte."] };
}

export class ComplianceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ComplianceError";
  }
}
