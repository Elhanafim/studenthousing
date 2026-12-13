import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import {
  getAdminStats,
  getAllListings,
  getAllUsers,
  approveListing,
  rejectListing,
  deleteListing,
  approveUserIdentity,
  deleteUser,
} from "@/lib/actions/admin";
import Image from "next/image";
import Link from "next/link";
import {
  Building, CheckCircle, XCircle, MapPin, User,
  ShieldCheck, Users, MessageSquare, LayoutDashboard, Trash2,
  AlertCircle, Clock, Radar, Database, Layers, Copy, Building2, ListChecks,
} from "lucide-react";
import CollecteOverview from "@/components/admin/collector/CollecteOverview";
import SourcesTab from "@/components/admin/collector/SourcesTab";
import SourceDetail from "@/components/admin/collector/SourceDetail";
import ExternalListingsTab from "@/components/admin/collector/ExternalListingsTab";
import ExternalListingDetail from "@/components/admin/collector/ExternalListingDetail";
import DuplicatesTab from "@/components/admin/collector/DuplicatesTab";
import { ResidencesTab, ResidenceDetail } from "@/components/admin/collector/ResidencesTab";
import JobsTab from "@/components/admin/collector/JobsTab";

export const dynamic = "force-dynamic";
// Collection runs started from this page continue after the response (see src/lib/actions/collector.ts).
export const maxDuration = 300;
export const metadata = { title: "Administration | Bayt-Talib" };

type StatusFilter = "all" | "pending" | "active" | "rejected";

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string; status?: string; id?: string; page?: string; level?: string;
    availability?: string; sourceId?: string; cityId?: string; q?: string;
  }>;
}) {
  const session = await auth();
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (!userId) redirect("/auth/signin");

  const dbUser = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });

  if (dbUser?.role !== "ADMIN") {
    redirect("/?error=403");
  }

  const params = await searchParams;
  const activeTab = params.tab ?? "overview";
  const statusFilter = (params.status ?? "all") as StatusFilter;

  // The platform tabs read their data here; each collection tab reads its own.
  const platformTab = activeTab === "overview" || activeTab === "listings" || activeTab === "users";
  const [statsResult, listingsResult, usersResult] = platformTab
    ? await Promise.all([
        getAdminStats(),
        getAllListings(statusFilter === "all" ? undefined : statusFilter),
        getAllUsers(),
      ])
    : [{}, {}, {}];

  const stats = "totalUsers" in statsResult ? statsResult : null;
  const listings = "listings" in listingsResult ? (listingsResult.listings ?? []) : [];
  const users = "users" in usersResult ? (usersResult.users ?? []) : [];

  const statusLabel: Record<string, { label: string; cls: string }> = {
    active:   { label: "Actif",     cls: "bg-mint-50 text-mint" },
    pending:  { label: "En attente", cls: "bg-sand text-warning" },
    rejected: { label: "Rejeté",   cls: "bg-rose-50 text-danger" },
  };

  function getListingStatus(l: { isActive: boolean; isVerified: boolean }) {
    if (!l.isActive) return "rejected";
    if (!l.isVerified) return "pending";
    return "active";
  }

  const TABS = [
    { id: "overview",  label: "Vue d'ensemble",    icon: LayoutDashboard },
    { id: "listings",  label: "Annonces",           icon: Building },
    { id: "users",     label: "Utilisateurs",       icon: Users },
  ];

  const COLLECTION_TABS = [
    { id: "collecte",   label: "Pilotage",           icon: Radar },
    { id: "sources",    label: "Sources",            icon: Database },
    { id: "imported",   label: "Annonces importées", icon: Layers },
    { id: "duplicates", label: "Doublons",           icon: Copy },
    { id: "residences", label: "Résidences",         icon: Building2 },
    { id: "jobs",       label: "Tâches",             icon: ListChecks },
  ];

  const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
    { value: "all",      label: "Toutes" },
    { value: "pending",  label: "En attente" },
    { value: "active",   label: "Actives" },
    { value: "rejected", label: "Rejetées" },
  ];

  return (
    <div className="min-h-screen bg-surface flex">
      {/* Sidebar */}
      <aside className="hidden lg:flex flex-col w-60 bg-white border-r border-line-soft p-4 sticky top-0 h-screen">
        <div className="mb-8 px-2">
          <span className="font-display text-lg font-bold text-ink">Bayt-Talib</span>
          <p className="text-xs text-danger font-semibold mt-0.5">Administration</p>
        </div>
        <nav className="space-y-1 flex-1 overflow-y-auto">
          {[...TABS, ...COLLECTION_TABS].map(({ id, label, icon: Icon }) => (
            <div key={id}>
              {id === COLLECTION_TABS[0].id && (
                <p className="px-3 pt-4 pb-1 text-xs font-semibold text-ink-soft uppercase tracking-wider">Collecte</p>
              )}
              <Link
                href={`/admin?tab=${id}`}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  activeTab === id
                    ? "bg-brand-50 text-brand-700"
                    : "text-ink-soft hover:bg-cloud hover:text-ink"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {label}
              </Link>
            </div>
          ))}
        </nav>
        <Link href="/" className="flex items-center gap-2 px-3 py-2 text-xs text-ink-soft hover:text-ink-soft mt-4">
          ← Retour au site
        </Link>
      </aside>

      {/* Main */}
      <div className="flex-1 min-w-0">
        {/* Mobile tabs */}
        <div className="lg:hidden flex gap-1 border-b border-line-soft bg-white px-4 py-2 overflow-x-auto">
          {[...TABS, ...COLLECTION_TABS].map(({ id, label }) => (
            <Link
              key={id}
              href={`/admin?tab=${id}`}
              className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                activeTab === id ? "bg-brand-600 text-white" : "text-ink-soft hover:bg-cloud"
              }`}
            >
              {label}
            </Link>
          ))}
        </div>

        <div className="max-w-6xl mx-auto px-4 py-8">

          {/* ── OVERVIEW ── */}
          {activeTab === "overview" && stats && (
            <div>
              <h1 className="text-2xl font-bold text-ink mb-6">Vue d&apos;ensemble</h1>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-8">
                {[
                  { label: "Utilisateurs totaux",      value: stats.totalUsers,    icon: Users,         color: "text-majorelle",  bg: "bg-chaouen" },
                  { label: "Annonces actives",          value: stats.totalListings, icon: Building,      color: "text-mint", bg: "bg-mint-50" },
                  { label: "Annonces en attente",       value: stats.pendingListings, icon: AlertCircle, color: "text-warning", bg: "bg-sand" },
                  { label: "Messages envoyés",          value: stats.totalMessages, icon: MessageSquare, color: "text-majorelle",bg: "bg-chaouen" },
                  { label: "Nouveaux utilisateurs (7j)", value: stats.newUsers,     icon: User,          color: "text-terracotta",  bg: "bg-rose-50" },
                  { label: "Nouvelles annonces (7j)",   value: stats.newListings,   icon: Clock,         color: "text-warning",bg: "bg-sand" },
                ].map(({ label, value, icon: Icon, color, bg }) => (
                  <div key={label} className="bg-white rounded-2xl ring-1 ring-line-soft p-5">
                    <div className={`w-10 h-10 ${bg} rounded-xl flex items-center justify-center mb-3`}>
                      <Icon className={`w-5 h-5 ${color}`} />
                    </div>
                    <div className={`text-3xl font-bold ${color} mb-1`}>{value}</div>
                    <div className="text-xs text-ink-soft">{label}</div>
                  </div>
                ))}
              </div>

              {(stats.pendingListings ?? 0) > 0 && (
                <div className="bg-sand border border-sand-200 rounded-2xl p-5 flex items-center gap-4">
                  <AlertCircle className="w-6 h-6 text-warning shrink-0" />
                  <div className="flex-1">
                    <p className="font-semibold text-warning">
                      {stats.pendingListings ?? 0} annonce{(stats.pendingListings ?? 0) > 1 ? "s" : ""} en attente de vérification
                    </p>
                  </div>
                  <Link href="/admin?tab=listings&status=pending" className="shrink-0 px-4 py-2 bg-warning text-white text-sm font-semibold rounded-xl hover:bg-warning/90 transition-colors">
                    Vérifier
                  </Link>
                </div>
              )}
            </div>
          )}

          {/* ── LISTINGS ── */}
          {activeTab === "listings" && (
            <div>
              <h1 className="text-2xl font-bold text-ink mb-6">Gestion des annonces</h1>

              {/* Filters */}
              <div className="flex gap-2 mb-6 flex-wrap">
                {STATUS_FILTERS.map(({ value, label }) => (
                  <Link
                    key={value}
                    href={`/admin?tab=listings&status=${value}`}
                    className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors ${
                      statusFilter === value
                        ? "bg-brand-600 text-white"
                        : "bg-white text-ink-soft border border-line-soft hover:bg-cloud"
                    }`}
                  >
                    {label}
                  </Link>
                ))}
              </div>

              {listings.length === 0 ? (
                <div className="bg-white rounded-2xl ring-1 ring-line-soft p-12 text-center">
                  <CheckCircle className="w-10 h-10 text-mint/40 mx-auto mb-3" />
                  <p className="text-ink-soft">Aucune annonce dans cette catégorie.</p>
                </div>
              ) : (
                <div className="bg-white rounded-2xl ring-1 ring-line-soft overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-cloud border-b border-line-soft">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-semibold text-ink-soft uppercase tracking-wider">Annonce</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-ink-soft uppercase tracking-wider hidden md:table-cell">Ville</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-ink-soft uppercase tracking-wider hidden lg:table-cell">Propriétaire</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-ink-soft uppercase tracking-wider hidden lg:table-cell">Date</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-ink-soft uppercase tracking-wider">Statut</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-ink-soft uppercase tracking-wider">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line-soft">
                      {listings.map((listing) => {
                        const st = getListingStatus(listing);
                        const sc = statusLabel[st];
                        const img = listing.images[0]?.url;
                        return (
                          <tr key={listing.id} className={`hover:bg-cloud transition-colors ${st === "pending" ? "bg-sand/30" : ""}`}>
                            <td className="px-6 py-4">
                              <div className="flex items-center gap-3">
                                <div className="relative w-10 h-10 rounded-lg overflow-hidden bg-cloud shrink-0">
                                  {img ? <Image src={img} alt={listing.title} fill className="object-cover" sizes="40px" /> : <Building className="w-4 h-4 text-line m-auto" />}
                                </div>
                                <Link href={`/listings/${listing.id}`} target="_blank" className="font-medium text-ink hover:text-brand-600 truncate max-w-[140px] block">
                                  {listing.title}
                                </Link>
                              </div>
                            </td>
                            <td className="px-4 py-4 text-ink-soft hidden md:table-cell">
                              <div className="flex items-center gap-1">
                                <MapPin className="w-3 h-3" /> {listing.city}
                              </div>
                            </td>
                            <td className="px-4 py-4 hidden lg:table-cell">
                              <div className="text-xs">
                                <p className="font-medium text-ink">{listing.host.name}</p>
                                <p className="text-ink-soft">{listing.host.email}</p>
                              </div>
                            </td>
                            <td className="px-4 py-4 text-ink-soft text-xs hidden lg:table-cell">
                              {new Date(listing.createdAt).toLocaleDateString("fr-MA")}
                            </td>
                            <td className="px-4 py-4">
                              <span className={`text-[11px] font-semibold px-2 py-1 rounded-full ${sc.cls}`}>{sc.label}</span>
                            </td>
                            <td className="px-4 py-4">
                              <div className="flex gap-1.5 flex-wrap">
                                {st !== "active" && (
                                  <form action={async () => { "use server"; await approveListing(listing.id); }}>
                                    <button type="submit" className="flex items-center gap-1 px-2.5 py-1.5 bg-mint-50 text-mint rounded-lg text-xs font-semibold hover:bg-mint-50 transition-colors">
                                      <CheckCircle className="w-3 h-3" /> Approuver
                                    </button>
                                  </form>
                                )}
                                {st !== "rejected" && (
                                  <form action={async () => { "use server"; await rejectListing(listing.id); }}>
                                    <button type="submit" className="flex items-center gap-1 px-2.5 py-1.5 bg-rose-50 text-danger rounded-lg text-xs font-semibold hover:bg-rose transition-colors">
                                      <XCircle className="w-3 h-3" /> Rejeter
                                    </button>
                                  </form>
                                )}
                                <form action={async () => { "use server"; await deleteListing(listing.id); }}>
                                  <button type="submit" className="flex items-center gap-1 px-2.5 py-1.5 bg-cloud text-ink-soft rounded-lg text-xs font-semibold hover:bg-line-soft transition-colors">
                                    <Trash2 className="w-3 h-3" /> Supprimer
                                  </button>
                                </form>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ── USERS ── */}
          {activeTab === "users" && (
            <div>
              <h1 className="text-2xl font-bold text-ink mb-6">Gestion des utilisateurs</h1>

              {users.length === 0 ? (
                <div className="bg-white rounded-2xl ring-1 ring-line-soft p-12 text-center">
                  <Users className="w-10 h-10 text-line-soft mx-auto mb-3" />
                  <p className="text-ink-soft">Aucun utilisateur trouvé.</p>
                </div>
              ) : (
                <div className="bg-white rounded-2xl ring-1 ring-line-soft overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-cloud border-b border-line-soft">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-semibold text-ink-soft uppercase tracking-wider">Utilisateur</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-ink-soft uppercase tracking-wider hidden md:table-cell">Rôle</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-ink-soft uppercase tracking-wider hidden lg:table-cell">Inscription</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-ink-soft uppercase tracking-wider">Statut</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-ink-soft uppercase tracking-wider">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line-soft">
                      {users.map((u) => (
                        <tr key={u.id} className="hover:bg-cloud transition-colors">
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-3">
                              <div className="w-9 h-9 bg-brand-100 rounded-full flex items-center justify-center text-brand-600 font-bold text-sm shrink-0">
                                {u.name?.charAt(0)?.toUpperCase() ?? "?"}
                              </div>
                              <div>
                                <p className="font-medium text-ink">{u.name}</p>
                                <p className="text-xs text-ink-soft">{u.email}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-4 hidden md:table-cell">
                            <span className="text-xs font-semibold px-2 py-1 rounded-full bg-cloud text-ink">
                              {u.role === "HOST" ? "Hôte" : "Étudiant"}
                            </span>
                          </td>
                          <td className="px-4 py-4 text-ink-soft text-xs hidden lg:table-cell">
                            {new Date(u.createdAt).toLocaleDateString("fr-MA")}
                          </td>
                          <td className="px-4 py-4">
                            <div className="flex flex-col gap-1">
                              <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full w-fit ${
                                u.emailVerified ? "bg-mint-50 text-mint" : "bg-sand text-warning"
                              }`}>
                                {u.emailVerified ? "Email vérifié" : "Email non vérifié"}
                              </span>
                              {u.isVerified && (
                                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full w-fit bg-chaouen text-majorelle">
                                  Profil vérifié
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-4">
                            <div className="flex gap-1.5 flex-wrap">
                              {!u.isVerified && (
                                <form action={async () => { "use server"; await approveUserIdentity(u.id); }}>
                                  <button type="submit" className="flex items-center gap-1 px-2.5 py-1.5 bg-chaouen text-majorelle rounded-lg text-xs font-semibold hover:bg-chaouen-200 transition-colors">
                                    <ShieldCheck className="w-3 h-3" /> Vérifier
                                  </button>
                                </form>
                              )}
                              <form action={async () => { "use server"; await deleteUser(u.id); }}>
                                <button type="submit" className="flex items-center gap-1 px-2.5 py-1.5 bg-rose-50 text-danger rounded-lg text-xs font-semibold hover:bg-rose transition-colors">
                                  <Trash2 className="w-3 h-3" /> Supprimer
                                </button>
                              </form>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ── COLLECTION ENGINE ── */}
          {activeTab === "collecte" && <CollecteOverview />}
          {activeTab === "sources" && (params.id ? <SourceDetail id={params.id} /> : <SourcesTab status={params.status ?? "all"} />)}
          {activeTab === "imported" && (params.id ? <ExternalListingDetail id={params.id} /> : <ExternalListingsTab filters={params} />)}
          {activeTab === "duplicates" && <DuplicatesTab status={params.status} page={params.page} />}
          {activeTab === "residences" && (params.id ? <ResidenceDetail id={params.id} /> : <ResidencesTab status={params.status} page={params.page} />)}
          {activeTab === "jobs" && <JobsTab status={params.status} level={params.level} page={params.page} />}

        </div>
      </div>
    </div>
  );
}
