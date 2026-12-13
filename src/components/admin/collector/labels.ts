// French labels and pill tones for the collection engine's states.

import type {
  AvailabilityStatus, CollectionJobStatus, CollectionJobType, ComplianceDecision, DraftStatus, SessionStatus,
  DuplicateConfidence, DuplicateStatus, HousingType, ImagePolicy, ContentPolicy, PermissionStatus,
  ResidenceVerification, ReviewStatus, RobotsStatus, SourceCategory, TermsStatus,
  ApiAvailability, LogLevel,
} from "@prisma/client";
import type { Tone } from "../ui";
import { AVAILABILITY_LABEL, GENDER_LABEL, METHOD_LABEL, RESIDENCE_KIND_LABEL, RESIDENCE_VERIFICATION_LABEL, STUDENT_CLASS_LABEL } from "@/lib/collector/labels";
import { TYPE_LABELS } from "@/lib/listingFormat";
import { DRAFT_STATUS_LABEL } from "@/lib/collector/drafts";

type Labeled<T extends string> = Record<T, { label: string; tone: Tone }>;

export const DECISION: Labeled<ComplianceDecision> = {
  APPROVED: { label: "Approuvée", tone: "success" },
  PENDING_REVIEW: { label: "En revue", tone: "warning" },
  BLOCKED: { label: "Bloquée", tone: "danger" },
};

export const REVIEW: Labeled<ReviewStatus> = {
  PENDING: { label: "En attente", tone: "warning" },
  APPROVED: { label: "Publiée", tone: "success" },
  REJECTED: { label: "Rejetée", tone: "danger" },
};

const AVAILABILITY_TONE: Record<AvailabilityStatus, Tone> = {
  AVAILABLE: "success",
  PROBABLY_AVAILABLE: "success",
  UNKNOWN: "neutral",
  UNAVAILABLE: "danger",
  REMOVED: "danger",
  EXPIRED: "neutral",
  PENDING_VERIFICATION: "warning",
};
export const AVAILABILITY = Object.fromEntries(
  (Object.keys(AVAILABILITY_TONE) as AvailabilityStatus[]).map((k) => [k, { label: AVAILABILITY_LABEL[k], tone: AVAILABILITY_TONE[k] }]),
) as Labeled<AvailabilityStatus>;

export const JOB_STATUS: Labeled<CollectionJobStatus> = {
  QUEUED: { label: "En file", tone: "info" },
  RUNNING: { label: "En cours", tone: "warning" },
  SUCCEEDED: { label: "Réussie", tone: "success" },
  FAILED: { label: "Échouée", tone: "danger" },
  CANCELLED: { label: "Annulée", tone: "neutral" },
};

export const JOB_TYPE: Record<CollectionJobType, string> = {
  DISCOVER_LISTINGS: "Collecte d'annonces",
  DISCOVER_RESIDENCES: "Collecte de résidences",
  SYNC_UNIVERSITIES: "Synchronisation des universités",
  VERIFY_LISTINGS: "Vérification d'annonces",
  DEDUPE: "Dédoublonnage",
  RERANK: "Recalcul du classement",
  REVIEW_STALE: "Revue des anciennes annonces",
  TEST_SOURCE: "Test de source",
  REFRESH_COMPLIANCE: "Revue de conformité",
  DISCOVER_SOURCES: "Recherche de nouvelles sources",
  DISCOVER_LEADS: "Recherche d'annonces (moteur de recherche)",
  COLLECT_URL: "Lecture d'annonces repérées",
  COLLECT_IMAGES: "Téléchargement des photos autorisées",
  CAPTURE_SCREENSHOTS: "Capture d'écran par l'agent",
};

export const DUP_STATUS: Labeled<DuplicateStatus> = {
  PENDING: { label: "À examiner", tone: "warning" },
  AUTO_LINKED: { label: "Regroupées automatiquement", tone: "info" },
  CONFIRMED: { label: "Confirmées", tone: "success" },
  REJECTED: { label: "Séparées", tone: "neutral" },
};

export const DUP_CONFIDENCE: Labeled<DuplicateConfidence> = {
  HIGH: { label: "Élevée", tone: "success" },
  MEDIUM: { label: "Moyenne", tone: "warning" },
  LOW: { label: "Faible", tone: "neutral" },
};

export const RESIDENCE_VERIFICATION: Labeled<ResidenceVerification> = {
  UNVERIFIED: { label: RESIDENCE_VERIFICATION_LABEL.UNVERIFIED, tone: "neutral" },
  AUTO_CHECKED: { label: RESIDENCE_VERIFICATION_LABEL.AUTO_CHECKED, tone: "info" },
  ADMIN_VERIFIED: { label: RESIDENCE_VERIFICATION_LABEL.ADMIN_VERIFIED, tone: "success" },
  PROVIDER_CONFIRMED: { label: RESIDENCE_VERIFICATION_LABEL.PROVIDER_CONFIRMED, tone: "success" },
};

export const LOG_LEVEL: Labeled<LogLevel> = {
  DEBUG: { label: "Debug", tone: "neutral" },
  INFO: { label: "Info", tone: "info" },
  WARN: { label: "Alerte", tone: "warning" },
  ERROR: { label: "Erreur", tone: "danger" },
};

export const CATEGORY: Record<SourceCategory, string> = {
  MARKETPLACE: "Place de marché",
  CLASSIFIEDS: "Petites annonces",
  AGENCY: "Agence",
  AGGREGATOR: "Agrégateur",
  RESIDENCE_OPERATOR: "Opérateur de résidence",
  UNIVERSITY: "Université",
  PUBLIC_INSTITUTION: "Institution publique",
  OPEN_DATA: "Données ouvertes",
  PARTNER_FEED: "Flux partenaire",
  SOCIAL_MEDIA: "Réseau social",
  MANUAL: "Manuelle",
};

export const METHOD = METHOD_LABEL;

export const PERMISSION: Record<PermissionStatus, string> = {
  GRANTED: "Accord écrit",
  OPEN_LICENSE: "Licence ouverte",
  NOT_REQUIRED: "Non requise (site officiel)",
  UNKNOWN: "Non déterminée",
  DENIED: "Refusée",
};

export const ROBOTS: Record<RobotsStatus, string> = {
  ALLOWED: "Autorise",
  PARTIAL: "Autorise en partie",
  DISALLOWED: "Interdit",
  NOT_APPLICABLE: "Sans objet (API)",
  UNREACHABLE: "Injoignable",
  UNKNOWN: "Non vérifié",
};

export const TERMS: Record<TermsStatus, string> = {
  PERMITS: "Autorisent",
  SILENT: "Muettes",
  PROHIBITS: "Interdisent",
  NOT_REVIEWED: "Non examinées",
  NOT_APPLICABLE: "Sans objet",
};

export const API_AVAILABILITY: Record<ApiAvailability, string> = {
  OFFICIAL_PUBLIC: "API publique officielle",
  PARTNER_ONLY: "Réservée aux partenaires",
  NONE: "Aucune API",
  UNKNOWN: "Non déterminée",
};

export const CONTENT: Record<ContentPolicy, string> = {
  FULL: "Texte intégral",
  EXCERPT: "Extrait (280 caractères) et lien",
  FACTS_ONLY: "Faits seulement et lien",
  LINK_ONLY: "Titre et lien seulement",
};

export const IMAGES: Record<ImagePolicy, string> = {
  STORE: "Copie autorisée",
  HOTLINK: "Affichées depuis la source",
  NONE: "Jamais affichées",
};

export const HOUSING_TYPE = TYPE_LABELS as Record<HousingType, string>;

export const RESIDENCE_KIND = RESIDENCE_KIND_LABEL;

export const STUDENT_CLASS = STUDENT_CLASS_LABEL;

export const GENDER = GENDER_LABEL;

export function formatPrice(v: number | null | undefined): string {
  if (v == null) return "—";
  return `${Math.round(v).toLocaleString("fr-MA")} MAD`;
}

export const DRAFT: Labeled<DraftStatus> = {
  DISCOVERED: { label: DRAFT_STATUS_LABEL.DISCOVERED, tone: "info" },
  COLLECTING: { label: DRAFT_STATUS_LABEL.COLLECTING, tone: "info" },
  DRAFT_CREATED: { label: DRAFT_STATUS_LABEL.DRAFT_CREATED, tone: "info" },
  PENDING_REVIEW: { label: DRAFT_STATUS_LABEL.PENDING_REVIEW, tone: "warning" },
  NEEDS_CORRECTION: { label: DRAFT_STATUS_LABEL.NEEDS_CORRECTION, tone: "warning" },
  PERMISSION_PENDING: { label: DRAFT_STATUS_LABEL.PERMISSION_PENDING, tone: "warning" },
  APPROVED: { label: DRAFT_STATUS_LABEL.APPROVED, tone: "info" },
  PUBLISHED: { label: DRAFT_STATUS_LABEL.PUBLISHED, tone: "success" },
  REJECTED: { label: DRAFT_STATUS_LABEL.REJECTED, tone: "danger" },
  ARCHIVED: { label: DRAFT_STATUS_LABEL.ARCHIVED, tone: "neutral" },
};

export const SESSION_STATUS: Labeled<SessionStatus> = {
  RUNNING: { label: "En cours", tone: "warning" },
  PAUSED: { label: "En pause", tone: "neutral" },
  ASSESSING: { label: "Analyse des brouillons", tone: "info" },
  COMPLETED: { label: "Terminée", tone: "success" },
  CANCELLED: { label: "Annulée", tone: "neutral" },
};

export const CHECK_LEVEL: Record<"ok" | "warn" | "block", { label: string; tone: Tone }> = {
  ok: { label: "Conforme", tone: "success" },
  warn: { label: "Avertissement", tone: "warning" },
  block: { label: "Bloquant", tone: "danger" },
};

export { ORIGIN_LABEL as ORIGIN, MODE_LABEL as MODE } from "@/lib/collector/drafts";
