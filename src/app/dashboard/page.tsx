import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import {
  PlusCircle, MapPin, Building2, CheckCircle, Clock,
  Search, MessageSquare, Calendar,
  LayoutDashboard, Heart, BookOpen, Settings, AlertCircle,
} from "lucide-react";
import type { Metadata } from "next";
import { AWAITING_HOST_STATUSES } from "@/lib/utils/bookings";
import { formatMAD } from "@/lib/listingFormat";
import { resendVerificationEmail } from "@/lib/actions/verification";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Tableau de bord" };

const TYPE_LABELS: Record<string, string> = {
  ROOM: "Chambre", STUDIO: "Studio", APARTMENT: "Appartement",
  COLIVING: "Coliving", HOMESTAY: "Chez l'habitant",
};

const STATUS_CONFIG: Record<string, { label: string; cls: string }> = {
  INQUIRY:             { label: "Demande envoyée",       cls: "bg-chaouen text-majorelle" },
  APPLICATION_SENT:    { label: "Demande envoyée",       cls: "bg-chaouen text-majorelle" },
  PENDING_HOST_REVIEW: { label: "En cours d'examen",     cls: "bg-sand text-warning" },
  ACCEPTED:            { label: "Acceptée",              cls: "bg-accent-100 text-accent-700" },
  REJECTED:            { label: "Refusée",               cls: "bg-rose-50 text-danger" },
  BOOKED:              { label: "Réservé",               cls: "bg-brand-100 text-brand-700" },
};

// Second line of the email-confirmation banner, by ?verify=… outcome
// (set by /api/auth/verify-email and the resend action).
const VERIFY_BANNER_TEXT: Record<string, string> = {
  sent: "Un nouveau lien vient de vous être envoyé. Il est valable 24 heures. Pensez à vérifier vos spams.",
  cooldown: "Un lien vient d'être envoyé. Patientez une minute avant d'en demander un autre. Pensez à vérifier vos spams.",
  failed: "L'envoi a échoué. Réessayez dans quelques instants.",
  expired: "Ce lien de confirmation a expiré : demandez-en un nouveau.",
  invalid: "Ce lien de confirmation n'est plus valide : demandez-en un nouveau.",
};

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { verify } = await searchParams;
  const verifyStatus = typeof verify === "string" ? verify : "";
  const session = await auth();
  if (!session?.user) redirect("/auth/signin");

  const user = session.user as { id: string; name?: string | null; email?: string | null };

  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { role: true, name: true, isVerified: true, university: true, email: true, emailVerified: true },
  });

  const isHost = dbUser?.role === "HOST";

  const [listings, tenantBookings, unreadMessages, visitCount] = await Promise.all([
    isHost
      ? prisma.listing.findMany({ where: { hostId: user.id }, include: { images: { take: 1 } }, orderBy: { createdAt: "desc" } })
      : Promise.resolve([]),
    !isHost
      ? prisma.bookingRequest.findMany({
          where: { tenantId: user.id },
          include: { listing: { include: { images: { take: 1 } } } },
          orderBy: { updatedAt: "desc" },
          take: 5,
        })
      : Promise.resolve([]),
    prisma.message.count({ where: { receiverId: user.id, isRead: false } }),
    isHost
      ? prisma.visitSlot.count({ where: { hostId: user.id, date: { gte: new Date() } } })
      : prisma.visitSlot.count({ where: { bookedByUserId: user.id, date: { gte: new Date() } } }),
  ]);

  // Requests waiting for the host to accept or refuse them
  const pendingBookings = isHost
    ? await prisma.bookingRequest.count({ where: { hostId: user.id, status: { in: AWAITING_HOST_STATUSES } } })
    : 0;

  const todayLabel = new Date().toLocaleDateString("fr-FR", {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Casablanca",
  });
  const today = todayLabel.charAt(0).toUpperCase() + todayLabel.slice(1);

  const sidebarLinks = [
    { href: "/dashboard",              label: "Tableau de bord",    icon: LayoutDashboard },
    { href: "/dashboard/bookings",     label: "Mes demandes",       icon: Calendar },
    { href: "/dashboard/visits",       label: "Mes visites",        icon: Clock },
    { href: "/dashboard/listings",     label: "Mes annonces",       icon: Building2 },
    { href: "/dashboard/favorites",    label: "Mes favoris",        icon: Heart },
    { href: "/dashboard/messages",     label: "Messagerie",         icon: MessageSquare },
    { href: "/dashboard/settings",     label: "Mon profil",         icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-surface">
      <div className="max-w-7xl mx-auto px-4 py-8">
        <div className="flex gap-8">

          {/* ── Sidebar ──────────────────────────────────────────── */}
          <aside className="hidden lg:block w-60 shrink-0">
            <nav className="bg-white rounded-2xl ring-1 ring-line-soft p-3 sticky top-24" aria-label="Navigation du tableau de bord">
              {sidebarLinks.map(({ href, label, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-ink-soft hover:text-ink hover:bg-cloud transition-colors group"
                >
                  <Icon className="w-4 h-4 text-ink-soft group-hover:text-brand-600 transition-colors shrink-0" aria-hidden="true" />
                  {label}
                  {label === "Messagerie" && unreadMessages > 0 && (
                    <span className="ml-auto text-[10px] font-bold bg-brand-600 text-white w-5 h-5 rounded-full flex items-center justify-center">
                      {unreadMessages > 9 ? "9+" : unreadMessages}
                    </span>
                  )}
                  {label === "Mes demandes" && pendingBookings > 0 && (
                    <span className="ml-auto text-[10px] font-bold bg-terracotta text-white w-5 h-5 rounded-full flex items-center justify-center">
                      {pendingBookings}
                    </span>
                  )}
                </Link>
              ))}
            </nav>
          </aside>

          {/* ── Main ─────────────────────────────────────────────── */}
          <main className="flex-1 min-w-0">
            {/* Header */}
            <div className="flex items-start justify-between mb-8">
              <div>
                <h1 className="text-2xl font-semibold text-ink">
                  Bonjour, {user.name?.split(" ")[0] ?? "là"} 👋
                </h1>
                <p className="text-ink-soft text-sm mt-0.5">{today}</p>
              </div>
              {isHost && (
                <Link href="/publish"
                  className="flex items-center gap-2 px-4 py-2 brand-gradient text-white text-sm font-semibold rounded-xl hover:shadow-md transition-shadow">
                  <PlusCircle className="w-4 h-4" /> Nouvelle annonce
                </Link>
              )}
            </div>

            {/* Email confirmation */}
            {dbUser && !dbUser.emailVerified && (
              <div role="status" className="bg-sand border border-sand-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center gap-4 mb-8">
                <div className="flex items-start gap-4 flex-1 min-w-0">
                  <AlertCircle className="w-6 h-6 text-warning shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="font-semibold text-warning">Confirmez votre adresse email</p>
                    <p className="text-sm text-warning mt-0.5">
                      {Object.prototype.hasOwnProperty.call(VERIFY_BANNER_TEXT, verifyStatus)
                        ? VERIFY_BANNER_TEXT[verifyStatus]
                        : <>Cliquez sur le lien envoyé à <strong className="break-all">{dbUser.email}</strong> pour contacter des hôtes, envoyer des demandes et publier des annonces. Pas reçu ? Pensez à vérifier vos spams.</>}
                    </p>
                  </div>
                </div>
                <form action={resendVerificationEmail} className="shrink-0 sm:ml-auto">
                  <button type="submit" className="px-4 py-2 bg-warning text-white text-sm font-semibold rounded-xl hover:bg-warning/90 transition-colors">
                    Renvoyer le lien
                  </button>
                </form>
              </div>
            )}
            {dbUser?.emailVerified && verifyStatus === "success" && (
              <p role="status" className="mb-8 flex items-center gap-2 rounded-2xl border border-mint/20 bg-mint-50 p-4 text-sm text-mint">
                <CheckCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                Adresse email confirmée. Toutes les fonctionnalités sont désormais disponibles.
              </p>
            )}

            {/* Stats */}
            {(() => {
              const stats: { label: string; value: string | number; icon: React.ElementType }[] = isHost ? [
                { label: "Annonces publiées",    value: listings.length,                          icon: Building2 },
                { label: "Annonces actives",     value: listings.filter((l) => l.isActive).length, icon: CheckCircle },
                { label: "Visites planifiées",   value: visitCount,                               icon: Calendar },
                { label: "Messages non lus",     value: unreadMessages,                           icon: MessageSquare },
              ] : [
                { label: "Demandes",             value: tenantBookings.length,  icon: BookOpen },
                { label: "Visites planifiées",   value: visitCount,             icon: Calendar },
                { label: "Messages non lus",     value: unreadMessages,         icon: MessageSquare },
              ];
              return (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
              {stats.map(({ label, value, icon: Icon }) => (
                <div key={label} className="bg-white rounded-2xl ring-1 ring-line-soft p-5">
                  <div className="w-9 h-9 bg-brand-50 rounded-lg flex items-center justify-center mb-3">
                    <Icon className="w-4 h-4 text-brand-600" aria-hidden="true" />
                  </div>
                  <div className="text-2xl font-semibold text-ink">{value}</div>
                  <div className="text-xs text-ink-soft mt-0.5">{label}</div>
                </div>
              ))}
            </div>
              );
            })()}

            {/* ── HOST: listings table ── */}
            {isHost && (
              <div className="bg-white rounded-2xl ring-1 ring-line-soft overflow-hidden mb-6">
                <div className="flex items-center justify-between px-6 py-4 border-b border-line-soft">
                  <h2 className="font-semibold text-ink">Mes annonces</h2>
                  <Link href="/publish" className="text-xs font-medium text-brand-600 hover:underline flex items-center gap-1">
                    <PlusCircle className="w-3.5 h-3.5" /> Ajouter
                  </Link>
                </div>
                {listings.length === 0 ? (
                  <div className="text-center py-16">
                    <Building2 className="w-10 h-10 text-line-soft mx-auto mb-3" aria-hidden="true" />
                    <p className="text-ink-soft text-sm">Aucune annonce publiée.</p>
                    <Link href="/publish" className="inline-flex mt-4 px-5 py-2 brand-gradient text-white text-sm font-semibold rounded-xl">
                      Publier une annonce
                    </Link>
                  </div>
                ) : (
                  <div className="divide-y divide-line-soft">
                    {listings.map((l) => (
                      <div key={l.id} className="flex items-center gap-4 px-6 py-4 hover:bg-cloud transition-colors">
                        <div className="relative w-14 h-14 rounded-xl overflow-hidden bg-cloud shrink-0">
                          {l.images[0] ? (
                            <Image src={l.images[0].url} alt={l.title} fill className="object-cover" sizes="56px" />
                          ) : (
                            <Building2 className="w-6 h-6 text-line m-auto" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-ink text-sm truncate">{l.title}</p>
                          <div className="flex items-center gap-1 text-xs text-ink-soft mt-0.5">
                            <MapPin className="w-3 h-3" aria-hidden="true" />
                            {l.neighborhood ? `${l.neighborhood}, ` : ""}{l.city}
                            <span className="mx-1 text-line">·</span>
                            {TYPE_LABELS[l.type] ?? l.type}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm font-semibold text-ink">{formatMAD(l.price)}</div>
                          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                            l.isVerified ? "bg-accent-100 text-accent-700" : "bg-sand text-warning"
                          }`}>
                            {l.isVerified ? "Vérifié" : "En attente"}
                          </span>
                        </div>
                        <Link href={`/listings/${l.id}`}
                          className="shrink-0 px-3 py-1.5 rounded-lg border border-line-soft text-xs font-medium text-ink-soft hover:bg-cloud transition-colors">
                          Voir
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ── STUDENT: bookings table ── */}
            {!isHost && (
              <>
                {/* Demandes */}
                <div className="bg-white rounded-2xl ring-1 ring-line-soft overflow-hidden mb-6">
                  <div className="flex items-center justify-between px-6 py-4 border-b border-line-soft">
                    <h2 className="font-semibold text-ink">Mes dernières demandes</h2>
                    <Link href="/dashboard/bookings" className="text-xs font-medium text-brand-600 hover:underline">
                      Tout voir →
                    </Link>
                  </div>

                  {tenantBookings.length === 0 ? (
                    <div className="text-center py-14">
                      <Search className="w-10 h-10 text-line-soft mx-auto mb-3" aria-hidden="true" />
                      <p className="text-ink-soft text-sm mb-4">Aucune demande pour l&apos;instant.</p>
                      <Link href="/search" className="inline-flex px-5 py-2 brand-gradient text-white text-sm font-semibold rounded-xl">
                        Chercher un logement
                      </Link>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-xs font-semibold text-ink-soft uppercase tracking-wider bg-cloud">
                            <th className="px-4 py-3 text-left sm:px-6">Logement</th>
                            <th className="px-4 py-3 text-left hidden md:table-cell">Ville</th>
                            <th className="px-4 py-3 text-left hidden md:table-cell">Type</th>
                            <th className="px-4 py-3 text-left">Statut</th>
                            <th className="px-4 py-3 text-left hidden lg:table-cell">Date</th>
                            <th className="px-4 py-3 text-left hidden sm:table-cell">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line-soft">
                          {tenantBookings.map((b) => {
                            const sc = STATUS_CONFIG[b.status];
                            return (
                              <tr key={b.id} className="hover:bg-cloud transition-colors">
                                <td className="px-4 py-4 sm:px-6">
                                  <div className="flex items-center gap-3">
                                    <div className="relative w-10 h-10 rounded-lg overflow-hidden bg-cloud shrink-0">
                                      {b.listing.images[0] ? (
                                        <Image src={b.listing.images[0].url} alt={b.listing.title} fill className="object-cover" sizes="40px" />
                                      ) : (
                                        <Building2 className="w-4 h-4 text-line m-auto" />
                                      )}
                                    </div>
                                    <Link href={`/listings/${b.listing.id}`} className="font-medium text-ink truncate max-w-[120px] sm:max-w-[140px] hover:underline">{b.listing.title}</Link>
                                  </div>
                                </td>
                                <td className="px-4 py-4 text-ink-soft hidden md:table-cell">{b.listing.city}</td>
                                <td className="px-4 py-4 text-ink-soft hidden md:table-cell">{TYPE_LABELS[b.listing.type]}</td>
                                <td className="px-4 py-4">
                                  <span className={`whitespace-nowrap text-[11px] font-semibold px-2 py-0.5 rounded-full ${sc.cls}`}>
                                    {sc.label}
                                  </span>
                                </td>
                                <td className="px-4 py-4 text-ink-soft text-xs hidden lg:table-cell">
                                  {new Date(b.updatedAt).toLocaleDateString("fr-MA")}
                                </td>
                                <td className="px-4 py-4 hidden sm:table-cell">
                                  <Link href={`/listings/${b.listing.id}`}
                                    className="px-3 py-1.5 rounded-lg border border-line-soft text-xs font-medium text-ink-soft hover:bg-cloud transition-colors">
                                    Voir
                                  </Link>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Quick actions */}
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                  {[
                    { href: "/search",              label: "Chercher un logement", icon: Search,        color: "bg-brand-50 text-brand-600" },
                    { href: "/dashboard/messages",  label: "Messagerie",           icon: MessageSquare, color: "bg-cloud text-ink-soft" },
                    { href: "/dashboard/settings",  label: "Mon profil",           icon: Settings,      color: "bg-sand text-warning" },
                  ].map(({ href, label, icon: Icon, color }) => (
                    <Link key={href} href={href}
                      className="bg-white rounded-xl ring-1 ring-line-soft p-4 flex items-center gap-3 hover:shadow-md transition-shadow">
                      <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${color}`}>
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <span className="text-sm font-medium text-ink">{label}</span>
                    </Link>
                  ))}
                </div>
              </>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
