// The admin sidebar's entries, shared by /admin and /admin/discovered-listings.

import {
  Building, Building2, Copy, Database, LayoutDashboard, Layers, ListChecks, Radar, Users, History, type LucideIcon,
} from "lucide-react";

export type AdminNavItem = { id: string; label: string; icon: LucideIcon; href: string };

export const PLATFORM_NAV: AdminNavItem[] = [
  { id: "overview", label: "Vue d'ensemble", icon: LayoutDashboard, href: "/admin?tab=overview" },
  { id: "listings", label: "Annonces", icon: Building, href: "/admin?tab=listings" },
  { id: "users", label: "Utilisateurs", icon: Users, href: "/admin?tab=users" },
];

export const COLLECTION_NAV: AdminNavItem[] = [
  { id: "collecte", label: "Pilotage", icon: Radar, href: "/admin?tab=collecte" },
  { id: "sources", label: "Sources", icon: Database, href: "/admin?tab=sources" },
  { id: "discovered", label: "Annonces découvertes", icon: Layers, href: "/admin/discovered-listings" },
  { id: "sessions", label: "Sessions de découverte", icon: History, href: "/admin/discovered-listings/sessions" },
  { id: "duplicates", label: "Doublons", icon: Copy, href: "/admin?tab=duplicates" },
  { id: "residences", label: "Résidences", icon: Building2, href: "/admin?tab=residences" },
  { id: "jobs", label: "Tâches", icon: ListChecks, href: "/admin?tab=jobs" },
];
