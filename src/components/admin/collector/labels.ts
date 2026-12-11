// French labels and pill tones for the collection engine's states.

import type {
  AcquisitionMethod, AvailabilityStatus, CollectionJobStatus, CollectionJobType, ComplianceDecision,
  DuplicateConfidence, DuplicateStatus, GenderPolicy, HousingType, ImagePolicy, ContentPolicy, PermissionStatus,
  ResidenceKind, ResidenceVerification, ReviewStatus, RobotsStatus, SourceCategory, StudentClassification, TermsStatus,
  ApiAvailability, LogLevel,
} from "@prisma/client";
import type { Tone } from "../ui";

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

export const AVAILABILITY: Labeled<AvailabilityStatus> = {
  AVAILABLE: { label: "Disponible", tone: "success" },
  PROBABLY_AVAILABLE: { label: "Probablement disponible", tone: "success" },
  UNKNOWN: { label: "Inconnue", tone: "neutral" },
  UNAVAILABLE: { label: "Plus disponible", tone: "danger" },
  REMOVED: { label: "Retirée", tone: "danger" },
  EXPIRED: { label: "Expirée", tone: "neutral" },
  PENDING_VERIFICATION: { label: "À vérifier", tone: "warning" },
};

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
  UNVERIFIED: { label: "Non vérifiée", tone: "neutral" },
  AUTO_CHECKED: { label: "Contrôle automatique", tone: "info" },
  ADMIN_VERIFIED: { label: "Vérifiée", tone: "success" },
  PROVIDER_CONFIRMED: { label: "Confirmée par l'établissement", tone: "success" },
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

export const METHOD: Record<AcquisitionMethod, string> = {
  OFFICIAL_API: "API officielle",
  OPEN_DATA_API: "API de données ouvertes",
  PARTNER_FEED: "Flux partenaire",
  RSS: "Flux RSS",
  SITEMAP: "Sitemap",
  JSON_LD: "Données structurées (JSON-LD)",
  HTML: "Pages HTML",
  MANUAL: "Manuelle (pas de collecte)",
};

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

export const HOUSING_TYPE: Record<HousingType, string> = {
  ROOM: "Chambre",
  STUDIO: "Studio",
  APARTMENT: "Appartement",
  COLIVING: "Coliving",
  HOMESTAY: "Chez l'habitant",
};

export const RESIDENCE_KIND: Record<ResidenceKind, string> = {
  PRIVATE_STUDENT_RESIDENCE: "Résidence étudiante privée",
  PUBLIC_UNIVERSITY_RESIDENCE: "Cité universitaire publique",
  UNIVERSITY_CAMPUS_HOUSING: "Logement sur campus",
  FOYER: "Foyer",
  INTERNAT: "Internat",
  COLIVING: "Coliving",
  OTHER: "Autre",
};

export const STUDENT_CLASS: Record<StudentClassification, string> = {
  STUDENT_ONLY_CONFIRMED: "Réservée aux étudiants (confirmé)",
  STUDENT_ORIENTED: "Orientée étudiants",
  NOT_CONFIRMED: "Public non confirmé",
};

export const GENDER: Record<GenderPolicy, string> = {
  MIXED: "Mixte",
  FEMALE_ONLY: "Filles uniquement",
  MALE_ONLY: "Garçons uniquement",
  SEPARATE_BUILDINGS: "Bâtiments séparés",
  NOT_SPECIFIED: "Non précisé",
};

export function formatPrice(v: number | null | undefined): string {
  if (v == null) return "—";
  return `${Math.round(v).toLocaleString("fr-MA")} MAD`;
}
