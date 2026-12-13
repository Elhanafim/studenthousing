// The draft workflow of the discovery agent, as pure functions (no database access):
// what changed at the source, which fields an administrator corrected, what state a
// fresh draft goes to, and the checks a draft must pass before it is published.
// Collection itself never publishes: only src/lib/collector/publication.ts does, on an
// administrator's request or under the automatic-publication setting an administrator
// controls, and the database refuses publication without an administrator.

import type { AvailabilityStatus, ComplianceDecision, DraftStatus, ListingOrigin, PublicationMode } from "@prisma/client";

// ── Changes made at the source ──────────────────────────────────────────────

/** Fields students see. A change to one of them on an existing advertisement is recorded. */
export const TRACKED_FIELDS = [
  "title", "description", "type", "isColocation", "furnished", "price", "currency", "pricePeriod", "priceMonthly",
  "deposit", "agencyFee", "additionalCharges", "utilitiesIncluded", "bedrooms", "bathrooms", "sizeM2",
  "cityId", "neighborhoodName", "address", "publishedAt", "availableFrom", "amenities", "imageCount",
] as const;
export type TrackedField = (typeof TRACKED_FIELDS)[number];
export type FieldChange = { from: unknown; to: unknown };

function comparable(v: unknown): unknown {
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return [...v].map(String).sort().join("|");
  if (v === undefined) return null;
  return v;
}

/** The tracked fields whose value differs. Long texts are reported by length, not copied twice. */
export function diffListing(before: Partial<Record<TrackedField, unknown>>, after: Partial<Record<TrackedField, unknown>>): Record<string, FieldChange> {
  const out: Record<string, FieldChange> = {};
  for (const f of TRACKED_FIELDS) {
    if (!(f in after)) continue;
    const a = comparable(before[f]);
    const b = comparable(after[f]);
    if (a === b) continue;
    if (f === "description") {
      out[f] = { from: typeof a === "string" ? `${a.length} caractères` : null, to: typeof b === "string" ? `${b.length} caractères` : null };
    } else {
      out[f] = { from: a ?? null, to: b ?? null };
    }
  }
  return out;
}

/**
 * Where a draft goes when its source changes it. Anything not yet decided is assessed
 * again; a decision (published, rejected, archived) stands, and the change is recorded
 * for the administrator to see.
 */
export function statusAfterSourceChange(current: DraftStatus): DraftStatus {
  return current === "PUBLISHED" || current === "REJECTED" || current === "ARCHIVED" ? current : "DRAFT_CREATED";
}

// ── Administrator corrections ───────────────────────────────────────────────

/** Fields an administrator may correct. Their corrections survive later collection runs. */
export const OVERRIDABLE_FIELDS = [
  "title", "type", "isColocation", "furnished", "priceMonthly", "deposit", "agencyFee", "utilitiesIncluded",
  "bedrooms", "bathrooms", "sizeM2", "cityId", "regionId", "cityName", "neighborhoodName", "publishedAt", "availableFrom",
] as const;
export type OverridableField = (typeof OVERRIDABLE_FIELDS)[number];

/** Stored in ExternalListing.adminOverrides. Dates are ISO strings. */
export type AdminOverrides = Partial<Record<OverridableField, unknown>> & {
  /** Set when an administrator confirmed the facts against the original advertisement. */
  factsCheckedAt?: string;
  factsCheckedBy?: string;
};

const DATE_FIELDS = new Set<string>(["publishedAt", "availableFrom"]);

export function readOverrides(v: unknown): AdminOverrides {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as AdminOverrides) : {};
}

/** Puts the administrator's values back over freshly collected data. */
export function applyOverrides<T extends Record<string, unknown>>(data: T, overrides: AdminOverrides): T {
  const out: Record<string, unknown> = { ...data };
  for (const f of OVERRIDABLE_FIELDS) {
    if (!(f in overrides)) continue;
    const v = overrides[f];
    out[f] = DATE_FIELDS.has(f) && typeof v === "string" ? new Date(v) : v;
  }
  return out as T;
}

// ── Assessment of a new draft ───────────────────────────────────────────────

export type SourceFacts = {
  complianceDecision: ComplianceDecision;
  isActive: boolean;
};

export type AssessInput = {
  origin: ListingOrigin;
  title: string;
  cityId: string | null;
  priceMonthly: number | null;
  source: SourceFacts;
};

export type Assessment = { status: Extract<DraftStatus, "PENDING_REVIEW" | "NEEDS_CORRECTION" | "PERMISSION_PENDING">; reason: string | null };

/** The source permits reuse of what the collector read (approved and active). */
export function sourcePermitsReuse(source: SourceFacts): boolean {
  return source.complianceDecision === "APPROVED" && source.isActive;
}

/** State of a draft once collection, duplicate detection and freshness are done. */
export function assessDraft(d: AssessInput): Assessment {
  const missing: string[] = [];
  if (!d.title || d.title.trim().length < 5) missing.push("titre absent");
  if (!d.cityId) missing.push("ville non identifiée");
  if (d.priceMonthly == null) missing.push("loyer mensuel absent ou hors de la fourchette plausible");
  if (missing.length) return { status: "NEEDS_CORRECTION", reason: `À compléter : ${missing.join(", ")}.` };
  if (d.origin !== "COLLECTOR" || !sourcePermitsReuse(d.source)) {
    return {
      status: "PERMISSION_PENDING",
      reason: "La source n'autorise pas la reprise de son contenu : publication possible seulement en carte de découverte (titre, faits vérifiés par un administrateur, lien vers l'original).",
    };
  }
  return { status: "PENDING_REVIEW", reason: null };
}

// ── Publication checks ──────────────────────────────────────────────────────

export type CheckLevel = "ok" | "warn" | "block";
export type CheckItem = { key: string; label: string; level: CheckLevel; detail: string };
export type Checklist = { mode: PublicationMode; items: CheckItem[]; canPublish: boolean; warnings: number };

export type ChecklistInput = {
  draftStatus: DraftStatus;
  origin: ListingOrigin;
  title: string;
  canonicalUrl: string;
  cityId: string | null;
  priceMonthly: number | null;
  availabilityStatus: AvailabilityStatus;
  lastVerifiedAt: Date | null;
  publishedAt: Date | null;
  completenessScore: number;
  imagesTotal: number;
  imagesReusable: number;
  adminOverrides: AdminOverrides;
  source: SourceFacts & { name: string };
  pendingDuplicates: number;
  publishedInGroup: string[]; // titles of other published advertisements of the same property
  unreviewedChanges: number;
};

const DAY = 86_400_000;
const GONE: AvailabilityStatus[] = ["UNAVAILABLE", "REMOVED", "EXPIRED"];

/** The publication modes this draft may use. A full listing needs a source that permits reuse. */
export function allowedModes(d: { origin: ListingOrigin; source: SourceFacts }): PublicationMode[] {
  return d.origin === "COLLECTOR" && sourcePermitsReuse(d.source) ? ["FULL_LISTING", "DISCOVERY_CARD"] : ["DISCOVERY_CARD"];
}

export function defaultMode(d: { origin: ListingOrigin; source: SourceFacts }): PublicationMode {
  return allowedModes(d)[0];
}

/**
 * Every check a draft must pass before it is published in `mode`. `automatic`: the
 * checks of automatic publication (settings.ts, "autoPublish"): facts not confirmed by
 * a person are a warning instead of a block, and a property already public through
 * another advertisement is a block, so the site never shows the same place twice.
 */
export function publicationChecklist(d: ChecklistInput, mode: PublicationMode, now = new Date(), opts: { automatic?: boolean } = {}): Checklist {
  const items: CheckItem[] = [];
  const add = (key: string, label: string, level: CheckLevel, detail: string) => items.push({ key, label, level, detail });

  if (d.draftStatus === "PUBLISHED") add("status", "Statut", "block", "Déjà publiée.");
  else if (d.draftStatus === "REJECTED" || d.draftStatus === "ARCHIVED") add("status", "Statut", "block", "Rejetée ou archivée : restaurez-la avant de la publier.");
  else if (d.draftStatus === "DISCOVERED" || d.draftStatus === "COLLECTING") add("status", "Statut", "warn", "Seule l'adresse de l'annonce est connue : vérifiez et complétez les faits.");
  else add("status", "Statut", "ok", "Brouillon prêt à être examiné.");

  add("title", "Informations obligatoires", d.title.trim().length >= 5 ? "ok" : "block", d.title.trim().length >= 5 ? "Titre présent." : "Titre absent ou trop court.");
  add("location", "Localisation", d.cityId ? "ok" : "block", d.cityId ? "Ville identifiée." : "Ville non identifiée : corrigez-la.");
  if (d.priceMonthly != null) add("price", "Prix", "ok", "Loyer mensuel connu.");
  else if (mode === "FULL_LISTING") add("price", "Prix", "block", "Loyer mensuel absent.");
  else add("price", "Prix", "warn", "Loyer mensuel absent : la carte affichera « Loyer non indiqué ».");

  const urlOk = /^https?:\/\/[^\s]+$/i.test(d.canonicalUrl);
  add("source", "Source d'origine", urlOk ? "ok" : "block", urlOk ? `Lien vers ${d.source.name}.` : "Lien vers l'annonce d'origine invalide.");

  if (GONE.includes(d.availabilityStatus)) {
    add("availability", "Disponibilité", "block", "L'annonce n'est plus disponible à la source.");
  } else if (d.availabilityStatus === "AVAILABLE" || d.availabilityStatus === "PROBABLY_AVAILABLE") {
    add("availability", "Disponibilité", "ok", "En ligne à la dernière vérification.");
  } else if (d.lastVerifiedAt && now.getTime() - d.lastVerifiedAt.getTime() < 7 * DAY) {
    add("availability", "Disponibilité", "ok", "Vérifiée ces 7 derniers jours.");
  } else {
    add("availability", "Disponibilité", "warn", "Disponibilité non vérifiée : ouvrez l'original pour la confirmer.");
  }

  if (!d.publishedAt) add("date", "Date de publication", "warn", "Date de publication inconnue (la date de découverte n'en tient pas lieu).");
  else if (now.getTime() - d.publishedAt.getTime() > 30 * DAY) add("date", "Date de publication", "warn", "Publiée à la source il y a plus de 30 jours.");
  else add("date", "Date de publication", "ok", "Publiée à la source ces 30 derniers jours.");

  const reuse = mode === "FULL_LISTING" ? allowedModes(d).includes("FULL_LISTING") : true;
  add(
    "content",
    "Réutilisation du contenu",
    reuse ? "ok" : "block",
    mode === "DISCOVERY_CARD"
      ? "Carte de découverte : seuls le titre, les faits vérifiés et le lien sont publiés."
      : reuse
        ? "Source approuvée : texte et photos selon sa politique."
        : "La source n'autorise pas la reprise de son contenu : publiez une carte de découverte.",
  );

  const hiddenImages = d.imagesTotal - d.imagesReusable;
  if (mode === "DISCOVERY_CARD" || d.imagesTotal === 0) {
    add("images", "Droits sur les photos", "ok", d.imagesTotal ? "Aucune photo publiée sur une carte de découverte." : "Aucune photo.");
  } else {
    add(
      "images",
      "Droits sur les photos",
      hiddenImages > 0 ? "warn" : "ok",
      hiddenImages > 0 ? `${hiddenImages} photo(s) sans autorisation de réutilisation ne seront pas affichées.` : `${d.imagesReusable} photo(s) autorisée(s).`,
    );
  }

  if (mode === "DISCOVERY_CARD") {
    const checked = !!d.adminOverrides.factsCheckedAt;
    if (checked) add("facts", "Faits vérifiés", "ok", "Faits confirmés par un administrateur sur l'annonce d'origine.");
    else if (opts.automatic) add("facts", "Faits vérifiés", "warn", "Faits lus par l'agent, non confirmés par une personne.");
    else add("facts", "Faits vérifiés", "block", "Confirmez les faits sur l'annonce d'origine (formulaire « Corriger »).");
  }

  if (d.publishedInGroup.length) {
    add("duplicates", "Doublons", opts.automatic ? "block" : "warn", `Le même logement est déjà publié : ${d.publishedInGroup.slice(0, 3).join(" ; ")}.`);
  }
  else if (d.pendingDuplicates) add("duplicates", "Doublons", "warn", `${d.pendingDuplicates} doublon(s) possible(s) à examiner.`);
  else add("duplicates", "Doublons", "ok", "Aucun doublon en attente.");

  if (d.unreviewedChanges) add("changes", "Modifications à la source", "warn", `${d.unreviewedChanges} modification(s) non examinée(s).`);

  add("quality", "Qualité de l'annonce", d.completenessScore >= 40 ? "ok" : "warn", `Complétude ${d.completenessScore} %.`);

  const warnings = items.filter((i) => i.level === "warn").length;
  return { mode, items, canPublish: !items.some((i) => i.level === "block"), warnings };
}

// ── Labels ──────────────────────────────────────────────────────────────────

export const DRAFT_STATUS_LABEL: Record<DraftStatus, string> = {
  DISCOVERED: "Découverte",
  COLLECTING: "Collecte en cours",
  DRAFT_CREATED: "Brouillon créé",
  PENDING_REVIEW: "Prête pour revue",
  NEEDS_CORRECTION: "À corriger",
  PERMISSION_PENDING: "Autorisation en attente",
  APPROVED: "Approuvée",
  PUBLISHED: "Publiée",
  REJECTED: "Rejetée",
  ARCHIVED: "Archivée",
};

export const ORIGIN_LABEL: Record<ListingOrigin, string> = {
  COLLECTOR: "Collecte (source approuvée)",
  SEARCH_LEAD: "Moteur de recherche (source non contactée)",
  MANUAL: "Saisie par un administrateur",
};

export const MODE_LABEL: Record<PublicationMode, string> = {
  FULL_LISTING: "Annonce complète",
  DISCOVERY_CARD: "Carte de découverte",
};

/** States in which an advertisement is still waiting for an administrator. */
export const UNPUBLISHED_DRAFT_STATES: DraftStatus[] = [
  "DISCOVERED", "COLLECTING", "DRAFT_CREATED", "PENDING_REVIEW", "NEEDS_CORRECTION", "PERMISSION_PENDING", "APPROVED",
];
