// French wording for the collector's states, shared by the public pages and the back office.

import type { AcquisitionMethod, AvailabilityStatus, GenderPolicy, ResidenceKind, ResidenceVerification, RoomKind, StudentClassification } from "@prisma/client";

export const AVAILABILITY_LABEL: Record<AvailabilityStatus, string> = {
  AVAILABLE: "Disponible",
  PROBABLY_AVAILABLE: "Probablement disponible",
  UNKNOWN: "Disponibilité inconnue",
  UNAVAILABLE: "Plus disponible",
  REMOVED: "Retirée",
  EXPIRED: "Expirée",
  PENDING_VERIFICATION: "À vérifier",
};

export const RESIDENCE_KIND_LABEL: Record<ResidenceKind, string> = {
  PRIVATE_STUDENT_RESIDENCE: "Résidence étudiante privée",
  PUBLIC_UNIVERSITY_RESIDENCE: "Cité universitaire publique",
  UNIVERSITY_CAMPUS_HOUSING: "Logement sur campus",
  FOYER: "Foyer",
  INTERNAT: "Internat",
  COLIVING: "Coliving",
  OTHER: "Autre",
};

export const STUDENT_CLASS_LABEL: Record<StudentClassification, string> = {
  STUDENT_ONLY_CONFIRMED: "Réservée aux étudiants (confirmé)",
  STUDENT_ORIENTED: "Orientée étudiants",
  NOT_CONFIRMED: "Public non confirmé",
};

export const GENDER_LABEL: Record<GenderPolicy, string> = {
  MIXED: "Mixte",
  FEMALE_ONLY: "Filles uniquement",
  MALE_ONLY: "Garçons uniquement",
  SEPARATE_BUILDINGS: "Bâtiments séparés",
  NOT_SPECIFIED: "Non précisé",
};

export const RESIDENCE_VERIFICATION_LABEL: Record<ResidenceVerification, string> = {
  UNVERIFIED: "Non vérifiée",
  AUTO_CHECKED: "Contrôle automatique",
  ADMIN_VERIFIED: "Vérifiée",
  PROVIDER_CONFIRMED: "Confirmée par l'établissement",
};

export const ROOM_KIND_LABEL: Record<RoomKind, string> = {
  SINGLE: "Chambre individuelle",
  DOUBLE: "Chambre double",
  SHARED: "Chambre partagée",
  STUDIO: "Studio",
  APARTMENT: "Appartement",
  PREMIUM: "Chambre premium",
  OTHER: "Autre",
};

/** Facility keys stored by the collector, in French. Unknown keys are shown as stored. */
export const FACILITY_LABEL: Record<string, string> = {
  wifi: "Wi-Fi",
  internet: "Internet",
  security_24h: "Sécurité 24 h/24",
  laundry: "Laverie",
  restaurant: "Restaurant",
  cafeteria: "Cafétéria",
  study_room: "Salle d'étude",
  accessibility: "Accessible en fauteuil roulant",
  gym: "Salle de sport",
  parking: "Parking",
  kitchen: "Cuisine",
  air_conditioning: "Climatisation",
  heating: "Chauffage",
  cleaning: "Ménage",
  security: "Sécurité",
  balcony: "Balcon ou terrasse",
  elevator: "Ascenseur",
  private_bathroom: "Salle de bain privée",
  library: "Bibliothèque",
  medical_center: "Centre médical",
  sports_field: "Terrain de sport",
  internet_room: "Salle d'internet",
};

export const METHOD_LABEL: Record<AcquisitionMethod, string> = {
  OFFICIAL_API: "API officielle",
  OPEN_DATA_API: "API de données ouvertes",
  PARTNER_FEED: "Flux partenaire",
  RSS: "Flux RSS",
  SITEMAP: "Sitemap",
  JSON_LD: "Données structurées (JSON-LD)",
  HTML: "Pages HTML",
  MANUAL: "Manuelle (pas de collecte)",
};
