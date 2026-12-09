"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { LucideIcon } from "lucide-react";
import {
  ArrowLeft,
  ArrowUpDown,
  BadgeCheck,
  Bath,
  BedDouble,
  Calendar,
  CalendarCheck,
  Car,
  Check,
  CheckCircle,
  ChevronDown,
  CookingPot,
  FileText,
  GraduationCap,
  Heart,
  LampDesk,
  Loader2,
  MapPin,
  MessageSquare,
  Ruler,
  Share2,
  ShieldCheck,
  Snowflake,
  Star,
  Sofa,
  Sun,
  Thermometer,
  Tv,
  UserCheck,
  Users,
  WashingMachine,
  Wifi,
} from "lucide-react";
import type { BookingStatus } from "@prisma/client";
import BookingPanel from "@/components/bookings/BookingPanel";
import Gallery from "@/components/listings/Gallery";
import VerificationBadge from "@/components/shared/VerificationBadge";
import { LogoMark } from "@/components/brand/Logo";
import { toggleFavorite } from "@/lib/actions/favorites";
import { bookVisitSlot } from "@/lib/actions/visits";
import { LISTING_TYPE_LABELS, TYPE_LABELS, averageRating, formatLongDate, formatMAD } from "@/lib/listingFormat";

const MiniMap = dynamic(() => import("@/components/search/SearchMap"), {
  ssr: false,
  loading: () => <div className="skeleton h-full w-full" />,
});

export type ListingDetail = {
  id: string;
  title: string;
  description: string;
  type: string;
  listingType: string;
  city: string;
  neighborhood: string;
  price: number;
  size: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  isFurnished: boolean;
  amenities: unknown;
  availableFrom: Date | null;
  availableTo: Date | null;
  minDuration: number;
  isStudentHost: boolean;
  safetyFeatures: unknown;
  houseRules: unknown;
  isVerified: boolean;
  hostId: string;
  createdAt: Date;
  images: { url: string }[];
  videos: { url: string }[];
  reviews: { rating: number }[];
  host: {
    id: string;
    name: string | null;
    isVerified: boolean;
    identityVerified: boolean;
    phoneVerified: boolean;
    emailVerified: boolean;
    createdAt: Date;
    responseTimeAvg: number | null;
    about: string | null;
  };
  counts: { favorites: number; interested: number };
};

export type VisitSlotOption = { id: string; date: Date | string; durationMinutes: number };

// Visits take place in Morocco: print every date in Moroccan time, so the
// server render and the browser render produce the same text.
function formatVisitDate(date: Date | string): string {
  const d = new Date(date);
  const day = d.toLocaleDateString("fr-MA", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Casablanca" });
  const time = d.toLocaleTimeString("fr-MA", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Casablanca" });
  return `${day} à ${time}`;
}

const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

function amenityIcon(label: string): LucideIcon {
  const l = label.toLowerCase();
  if (l.includes("wifi") || l.includes("internet") || l.includes("fibre")) return Wifi;
  if (l.includes("cuisine") || l.includes("four") || l.includes("frigo") || l.includes("réfrig")) return CookingPot;
  if (l.includes("lave") || l.includes("machine")) return WashingMachine;
  if (l.includes("bureau")) return LampDesk;
  if (l.includes("chauff")) return Thermometer;
  if (l.includes("clim")) return Snowflake;
  if (l.includes("balcon") || l.includes("terrasse") || l.includes("jardin")) return Sun;
  if (l.includes("parking") || l.includes("garage")) return Car;
  if (l.includes("ascenseur")) return ArrowUpDown;
  if (l.includes("tv") || l.includes("télé")) return Tv;
  if (l.includes("meubl") || l.includes("canap")) return Sofa;
  if (l.includes("lit")) return BedDouble;
  return Check;
}

const KIND_TEXT: Record<string, string> = {
  COLOC: "Colocation : vous partagez le logement avec l'hôte ou d'autres étudiants.",
  SUBLEASE: "Sous-location : l'hôte libère son logement pour une période définie.",
  CESSION: "Cession de chambre : vous reprenez la chambre de l'hôte, qui quitte le logement.",
};

const TABS = [
  { id: "apercu", label: "Aperçu" },
  { id: "regles", label: "Règles" },
  { id: "prix", label: "Prix" },
  { id: "emplacement", label: "Emplacement" },
  { id: "hote", label: "Hôte" },
  { id: "reserver", label: "Comment réserver" },
];

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="card-raised scroll-mt-36 p-6 sm:p-8">
      <h2 className="mb-6 text-xl font-medium">{title}</h2>
      {children}
    </section>
  );
}

function ChipList({ items, icon }: { items: string[]; icon?: (s: string) => LucideIcon }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((item) => {
        const Icon = icon ? icon(item) : Check;
        return (
          <li key={item} className="chip">
            <Icon className="h-4 w-4" aria-hidden="true" />
            {item}
          </li>
        );
      })}
    </ul>
  );
}

function PerkRow({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: React.ReactNode }) {
  return (
    <details className="group py-2">
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl py-1 [&::-webkit-details-marker]:hidden">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line-soft bg-white">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <span className="flex-1 text-[15px]">{title}</span>
        <ChevronDown className="h-5 w-5 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <p className="pb-2 pl-[52px] pt-1 text-sm leading-relaxed text-ink-soft">{children}</p>
    </details>
  );
}

export default function ListingDetailClient({
  listing,
  currentUser,
  existingBooking,
  favorited,
  map,
  visitSlots,
  myVisit,
}: {
  listing: ListingDetail;
  currentUser: { id: string; role: string } | null;
  existingBooking: { id: string; status: BookingStatus } | null;
  favorited: boolean;
  map: { lat: number; lng: number; precision: "area" | "city" } | null;
  /** Open visit slots the host offers for this listing */
  visitSlots: VisitSlotOption[];
  /** The visit the current user already booked here, if one is coming up */
  myVisit: VisitSlotOption | null;
}) {
  const router = useRouter();
  const [isFav, setIsFav] = useState(favorited);
  const [favCount, setFavCount] = useState(listing.counts.favorites);
  const [copied, setCopied] = useState(false);
  const [showAllAmenities, setShowAllAmenities] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [, startTransition] = useTransition();
  const [currentTab, setCurrentTab] = useState(TABS[0].id);
  const bookingRef = useRef<HTMLDivElement>(null);
  const [bookingSeen, setBookingSeen] = useState(false);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [visitError, setVisitError] = useState("");
  const [isBookingVisit, startBookingVisit] = useTransition();

  // The mobile booking bar steps aside once the booking card is on screen or scrolled past.
  useEffect(() => {
    const node = bookingRef.current;
    if (!node) return;
    const io = new IntersectionObserver(([e]) => setBookingSeen(e.isIntersecting || e.boundingClientRect.top < 0));
    io.observe(node);
    return () => io.disconnect();
  }, []);

  // Underline the tab of the section being read.
  useEffect(() => {
    const visible = new Set<string>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) visible.add(e.target.id);
          else visible.delete(e.target.id);
        }
        const first = TABS.find((t) => visible.has(t.id));
        if (first) setCurrentTab(first.id);
      },
      { rootMargin: "-140px 0px -55% 0px" },
    );
    for (const t of TABS) {
      const section = document.getElementById(t.id);
      if (section) io.observe(section);
    }
    return () => io.disconnect();
  }, []);

  const amenities = strings(listing.amenities);
  const safety = strings(listing.safetyFeatures);
  const rules = strings(listing.houseRules);
  const rating = averageRating(listing.reviews);
  const typeLabel = TYPE_LABELS[listing.type] ?? listing.type;
  const kind = LISTING_TYPE_LABELS[listing.listingType];
  const hostName = listing.host.name ?? "Votre hôte";
  const videoUrl = listing.videos.map((v) => v.url).find((u) => u.startsWith("https://"));
  const isOwner = currentUser?.id === listing.hostId;
  const signInHref = `/auth/signin?callbackUrl=${encodeURIComponent(`/listings/${listing.id}`)}`;
  const canBookVisit = currentUser?.role === "STUDENT" && !isOwner;
  const threadHref = `/dashboard/messages?threadId=${encodeURIComponent(`${listing.hostId}__${listing.id}`)}`;

  const onBookVisit = () => {
    if (!selectedSlotId) return;
    setVisitError("");
    startBookingVisit(async () => {
      const result = await bookVisitSlot(selectedSlotId);
      setSelectedSlotId(null);
      // On success the action revalidates this page. On failure the slot list
      // may be stale (another student took the slot): fetch it again.
      if (result.error) {
        setVisitError(result.error);
        router.refresh();
      }
    });
  };
  const availability = listing.availableFrom
    ? `Disponible dès le ${formatLongDate(listing.availableFrom)}`
    : "Disponible maintenant";

  const onFavorite = () => {
    if (!currentUser) {
      router.push(signInHref);
      return;
    }
    const next = !isFav;
    setIsFav(next);
    setFavCount((c) => c + (next ? 1 : -1));
    startTransition(async () => {
      const res = await toggleFavorite(listing.id);
      if (res.error) {
        setIsFav(!next);
        setFavCount((c) => c + (next ? -1 : 1));
      }
    });
  };

  const onShare = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: listing.title, url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      /* the user closed the share sheet */
    }
  };

  const facts = [
    typeLabel,
    listing.bedrooms ? (
      <>
        <strong>{listing.bedrooms}</strong> chambre{listing.bedrooms > 1 ? "s" : ""}
      </>
    ) : null,
    listing.bathrooms ? (
      <>
        <strong>{listing.bathrooms}</strong> salle{listing.bathrooms > 1 ? "s" : ""} de bain
      </>
    ) : null,
    listing.size ? (
      <>
        <strong>{listing.size}</strong> m²
      </>
    ) : null,
  ].filter(Boolean);

  const details = [
    { label: "Type de logement", value: typeLabel },
    kind ? { label: "Formule", value: kind } : null,
    { label: "Meublé", value: listing.isFurnished ? "Oui" : "Non" },
    listing.size ? { label: "Surface", value: `${listing.size} m²` } : null,
    listing.bedrooms ? { label: "Chambres", value: String(listing.bedrooms) } : null,
    listing.bathrooms ? { label: "Salles de bain", value: String(listing.bathrooms) } : null,
    { label: "Durée minimale", value: `${listing.minDuration} mois` },
    { label: "Disponible dès", value: listing.availableFrom ? formatLongDate(listing.availableFrom) : "Maintenant" },
    listing.availableTo ? { label: "Disponible jusqu'au", value: formatLongDate(listing.availableTo) } : null,
  ].filter((d): d is { label: string; value: string } => !!d);

  return (
    <div className="bg-white">
      <div className="container-page pb-20 pt-6">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_400px] xl:gap-10">
          {/* ── Main column ─────────────────────────── */}
          <div className="min-w-0">
            <Link href="/search" className="mb-4 inline-flex items-center gap-2 text-[15px] font-normal hover:underline hover:underline-offset-4">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Voir tous les logements
            </Link>

            <Gallery
              images={listing.images.map((i) => i.url)}
              title={listing.title}
              verified={listing.isVerified}
              mapAnchor="#emplacement"
              videoUrl={videoUrl}
            />

            <div className="px-1 pt-8 sm:px-6">
              <h1 className="text-2xl font-light leading-snug sm:text-[26px]">{listing.title}</h1>
              <p className="mt-2 text-lg text-ink">
                {facts.map((f, i) => (
                  <span key={i}>
                    {i > 0 && <span className="mx-1.5" aria-hidden="true">·</span>}
                    {f}
                  </span>
                ))}
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-[15px] text-ink-soft">
                <MapPin className="h-4 w-4" aria-hidden="true" />
                {[listing.neighborhood, listing.city].filter(Boolean).join(", ")}
              </p>

              <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-[15px]">
                {favCount > 0 && (
                  <li className="flex items-center gap-1.5">
                    <Heart className="h-4 w-4 fill-ink" aria-hidden="true" /> {favCount} fois en favori
                  </li>
                )}
                {listing.counts.interested > 0 && (
                  <li className="flex items-center gap-1.5">
                    <Users className="h-4 w-4" aria-hidden="true" /> {listing.counts.interested} demande
                    {listing.counts.interested > 1 ? "s" : ""} de location
                  </li>
                )}
                {rating && (
                  <li className="flex items-center gap-1.5">
                    <Star className="h-4 w-4 fill-saffron text-saffron" aria-hidden="true" /> {rating.value.toLocaleString("fr-FR")}/5 ·{" "}
                    {rating.count} avis
                  </li>
                )}
                <li className="flex items-center gap-1.5">
                  <Calendar className="h-4 w-4" aria-hidden="true" /> Publiée le {formatLongDate(listing.createdAt)}
                </li>
              </ul>

              <div className="mt-8 space-y-6">
                <div className="flex gap-4">
                  <span className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border ${listing.isVerified ? "border-terracotta" : "border-line"}`}>
                    <LogoMark className="h-6 w-6" />
                    {listing.isVerified && (
                      <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-terracotta text-white">
                        <Check className="h-3 w-3" aria-hidden="true" />
                      </span>
                    )}
                  </span>
                  <div>
                    <p className="text-[17px] font-normal">
                      {listing.isVerified ? "Annonce vérifiée par l'équipe Bayt-Talib" : "Vérification en cours"}
                    </p>
                    <p className="mt-1 text-[15px] text-ink-soft">
                      {listing.isVerified
                        ? "Nous avons contrôlé l'identité de l'hôte, l'adresse et les photos pour que vous trouviez exactement ce qui est annoncé."
                        : "Notre équipe examine cette annonce. Visitez toujours le logement avant de vous engager."}
                    </p>
                    <Link href="/guarantees" className="link-underline mt-1 inline-block text-[15px]">
                      Comment nous vérifions
                    </Link>
                  </div>
                </div>
                {(kind || listing.isStudentHost) && (
                  <div className="flex gap-4">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-rose">
                      <GraduationCap className="h-5 w-5 text-majorelle" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-[17px] font-normal">{listing.isStudentHost ? "Proposé par un hôte étudiant" : kind}</p>
                      <p className="mt-1 text-[15px] text-ink-soft">
                        {KIND_TEXT[listing.listingType] ?? "Cette annonce est publiée par un étudiant qui partage ou libère son logement."}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Sticky tabs */}
            <nav aria-label="Sections de l'annonce" className="sticky top-[72px] z-20 -mx-5 mt-10 border-b border-line-soft bg-white px-5 lg:mx-0 lg:px-0">
              <ul className="no-scrollbar flex gap-6 overflow-x-auto">
                {TABS.map((t) => (
                  <li key={t.id}>
                    <a
                      href={`#${t.id}`}
                      aria-current={currentTab === t.id ? "true" : undefined}
                      className={`block whitespace-nowrap border-b-2 py-4 text-[15px] ${
                        currentTab === t.id ? "border-ink font-normal" : "border-transparent text-ink-soft hover:border-line hover:text-ink"
                      }`}
                    >
                      {t.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>

            <div className="mt-8 space-y-8">
              <Section id="apercu" title="Ce que propose ce logement">
                {amenities.length > 0 && (
                  <>
                    <h3 className="mb-3 text-[17px] font-normal">Équipements</h3>
                    <ChipList items={showAllAmenities ? amenities : amenities.slice(0, 8)} icon={amenityIcon} />
                    {amenities.length > 8 && (
                      <button type="button" onClick={() => setShowAllAmenities((v) => !v)} className="link-underline mt-3 text-sm">
                        {showAllAmenities ? "Afficher moins" : `Tout afficher (${amenities.length})`}
                      </button>
                    )}
                  </>
                )}

                {safety.length > 0 && (
                  <>
                    <h3 className="mb-3 mt-8 text-[17px] font-normal">Sécurité</h3>
                    <ChipList items={safety} icon={() => ShieldCheck} />
                  </>
                )}

                <h3 className="mb-3 mt-8 text-[17px] font-normal">Détails</h3>
                <dl className="grid gap-x-8 gap-y-2 text-[15px] sm:grid-cols-2">
                  {details.map((d) => (
                    <div key={d.label} className="flex justify-between gap-4 border-b border-line-soft py-2">
                      <dt className="text-ink-soft">{d.label}</dt>
                      <dd className="text-right">{d.value}</dd>
                    </div>
                  ))}
                </dl>

                <h3 className="mb-3 mt-8 text-[17px] font-normal">Description</h3>
                <p className={`whitespace-pre-line text-[15px] leading-relaxed text-ink ${expanded ? "" : "line-clamp-4"}`}>
                  {listing.description || "Aucune description fournie."}
                </p>
                {listing.description.length > 280 && (
                  <button type="button" onClick={() => setExpanded((v) => !v)} className="mt-2 inline-flex items-center gap-1 text-sm underline underline-offset-4">
                    {expanded ? "Réduire" : "Lire la suite"}
                    <ChevronDown className={`h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`} aria-hidden="true" />
                  </button>
                )}
              </Section>

              <Section id="regles" title="Règles de la maison">
                {rules.length > 0 ? (
                  <ChipList items={rules} />
                ) : (
                  <p className="text-[15px] text-ink-soft">L&apos;hôte n&apos;a pas précisé de règles particulières. Posez-lui la question avant de réserver.</p>
                )}
                <h3 className="mb-2 mt-8 text-[17px] font-normal">Documents à préparer</h3>
                <p className="mb-3 text-[15px] text-ink-soft">Les hôtes les demandent souvent pour signer le bail. Ne les envoyez qu&apos;après la visite.</p>
                <ul className="flex flex-wrap gap-2">
                  {["CIN ou passeport", "Carte étudiante", "Attestation d'inscription", "Coordonnées du garant"].map((d) => (
                    <li key={d} className="chip">
                      <FileText className="h-4 w-4" aria-hidden="true" /> {d}
                    </li>
                  ))}
                </ul>
              </Section>

              <Section id="prix" title="Prix">
                <dl className="text-[15px]">
                  {[
                    ["Loyer mensuel", `${formatMAD(listing.price)}`],
                    ["Durée minimale", `${listing.minDuration} mois`],
                    ["Frais Bayt-Talib", "0 MAD — aucune commission"],
                    ["Paiement", "Directement à l'hôte, après signature du bail"],
                  ].map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-6 border-b border-line-soft py-3">
                      <dt className="text-ink-soft">{k}</dt>
                      <dd className="text-right">{v}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-4 rounded-xl bg-chaouen p-4 text-sm">
                  Ne versez jamais d&apos;argent avant d&apos;avoir visité le logement et signé un bail écrit.
                </p>
              </Section>

              <Section id="emplacement" title="Emplacement">
                <p className="mb-4 flex items-center gap-2 text-[15px]">
                  <MapPin className="h-4 w-4" aria-hidden="true" /> {[listing.neighborhood, listing.city].filter(Boolean).join(", ")}
                </p>
                {map && (
                  <div className="isolate h-72 overflow-hidden rounded-2xl">
                    <MiniMap
                      points={
                        map.precision === "area"
                          ? [{ id: listing.id, lat: map.lat, lng: map.lng, price: listing.price, title: listing.title }]
                          : []
                      }
                      cities={map.precision === "city" ? [{ city: listing.city, lat: map.lat, lng: map.lng, count: 1 }] : []}
                      activeId={listing.id}
                    />
                  </div>
                )}
                <p className="mt-3 text-sm text-ink-soft">
                  {map?.precision === "area"
                    ? "Position approximative, à quelques centaines de mètres près. L'hôte vous donne l'adresse exacte avant la visite."
                    : "Seule la ville est indiquée sur la carte. L'hôte vous donne l'adresse exacte avant la visite."}
                </p>
              </Section>

              <Section id="hote" title="Votre hôte">
                <div className="flex items-center gap-4">
                  <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-majorelle text-xl font-medium text-white">
                    {hostName.charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-[17px]">
                      {hostName}
                      <VerificationBadge
                        identityVerified={listing.host.identityVerified}
                        phoneVerified={listing.host.phoneVerified}
                        emailVerified={listing.host.emailVerified}
                      />
                    </p>
                    <p className="text-sm text-ink-soft">
                      {listing.isStudentHost ? "Hôte étudiant" : "Propriétaire"} · membre depuis {new Date(listing.host.createdAt).getFullYear()}
                      {listing.host.responseTimeAvg ? ` · répond en ~${Math.max(1, Math.round(listing.host.responseTimeAvg / 60))} h` : ""}
                    </p>
                  </div>
                </div>
                {listing.host.about && <p className="mt-4 whitespace-pre-line text-[15px] text-ink-soft">{listing.host.about}</p>}
                {currentUser?.id !== listing.hostId && (
                  <Link href={currentUser ? `/dashboard/messages?newTo=${listing.host.id}` : signInHref} className="btn btn-outline mt-6">
                    <MessageSquare className="h-4 w-4" aria-hidden="true" /> Contacter l&apos;hôte
                  </Link>
                )}
              </Section>

              <Section id="reserver" title="Comment réserver">
                <ol className="grid gap-6 sm:grid-cols-2">
                  {[
                    ["Visitez le logement", "Réservez un créneau de visite proposé par l'hôte. S'il n'en propose pas, envoyez votre demande, puis proposez-lui une date de visite depuis la messagerie."],
                    ["Envoyez une demande", "Choisissez votre date d'emménagement et la durée, puis présentez-vous à l'hôte."],
                    ["Recevez la réponse", "L'hôte lit votre demande et votre message, puis l'accepte ou la refuse."],
                    ["Signez le bail", "Vous réglez le loyer directement à l'hôte, une fois le contrat écrit signé."],
                  ].map(([t, d], i) => (
                    <li key={t} className="flex gap-4">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-rose text-sm font-medium text-majorelle">{i + 1}</span>
                      <div>
                        <p className="text-[15px] font-medium">{t}</p>
                        <p className="mt-1 text-sm text-ink-soft">{d}</p>
                      </div>
                    </li>
                  ))}
                </ol>

                <h3 className="mb-2 mt-8 text-[17px] font-normal">Créneaux de visite</h3>
                {myVisit ? (
                  <div className="rounded-2xl bg-mint-50 p-5 text-mint">
                    <div className="mb-2 flex items-center gap-2">
                      <CheckCircle className="h-5 w-5" aria-hidden="true" />
                      <span className="text-[15px] font-medium">Visite réservée</span>
                    </div>
                    <p className="text-sm text-ink">
                      Le {formatVisitDate(myVisit.date)} · {myVisit.durationMinutes} min. L&apos;hôte a été prévenu par message.
                    </p>
                    <Link href="/dashboard/visits" className="link-underline mt-3 inline-block text-sm text-ink">
                      Voir mes visites
                    </Link>
                  </div>
                ) : visitSlots.length === 0 ? (
                  <>
                    {visitError && (
                      <p role="alert" className="mb-3 rounded-xl bg-rose-50 px-4 py-3 text-sm text-danger">
                        {visitError}
                      </p>
                    )}
                    <p className="text-[15px] text-ink-soft">
                      {isOwner ? (
                        <>
                          Aucun créneau de visite n&apos;est proposé pour ce logement.
                          {currentUser?.role === "HOST" && (
                            <>
                              {" "}
                              <Link href="/dashboard/visits" className="link-underline text-ink">
                                Ajouter des créneaux
                              </Link>
                            </>
                          )}
                        </>
                      ) : (
                        <>
                          L&apos;hôte n&apos;a pas encore proposé de créneau de visite.
                          {(!currentUser || canBookVisit) && (
                            <>
                              {" "}
                              {existingBooking ? (
                                <Link href={threadHref} className="link-underline text-ink">
                                  Proposez-lui une date de visite depuis la messagerie
                                </Link>
                              ) : (
                                "Envoyez votre demande : vous pourrez ensuite lui proposer une date de visite depuis la messagerie."
                              )}
                            </>
                          )}
                        </>
                      )}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="mb-3 text-[15px] text-ink-soft">
                      {isOwner
                        ? "Les étudiants peuvent réserver ces créneaux. Chaque réservation vous est signalée par message."
                        : "Choisissez un créneau proposé par l'hôte. Il sera prévenu par message."}
                    </p>
                    <ul className="flex flex-wrap gap-2">
                      {visitSlots.map((slot) => {
                        const label = `${formatVisitDate(slot.date)} · ${slot.durationMinutes} min`;
                        if (!canBookVisit) {
                          return (
                            <li key={slot.id} className="chip">
                              {label}
                            </li>
                          );
                        }
                        const selected = selectedSlotId === slot.id;
                        return (
                          <li key={slot.id}>
                            <button
                              type="button"
                              aria-pressed={selected}
                              disabled={isBookingVisit}
                              onClick={() => {
                                setSelectedSlotId(slot.id);
                                setVisitError("");
                              }}
                              className={`chip ${selected ? "chip-active" : ""}`}
                            >
                              {label}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                    {isOwner ? (
                      currentUser?.role === "HOST" && (
                        <Link href="/dashboard/visits" className="link-underline mt-4 inline-block text-sm text-ink">
                          Gérer mes créneaux
                        </Link>
                      )
                    ) : !currentUser ? (
                      <p className="mt-4 text-sm text-ink-soft">
                        <Link href={signInHref} className="link-underline text-ink">
                          Connectez-vous
                        </Link>{" "}
                        pour réserver un créneau.
                      </p>
                    ) : !canBookVisit ? (
                      <p className="mt-4 text-sm text-ink-soft">Seuls les étudiants peuvent réserver une visite.</p>
                    ) : (
                      <div className="mt-4 space-y-3">
                        {visitError && (
                          <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-danger">
                            {visitError}
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={onBookVisit}
                          disabled={!selectedSlotId || isBookingVisit}
                          className="btn btn-primary"
                        >
                          {isBookingVisit ? (
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <CalendarCheck className="h-4 w-4" aria-hidden="true" />
                          )}
                          {isBookingVisit ? "Réservation…" : "Réserver ce créneau"}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </Section>
            </div>
          </div>

          {/* ── Sidebar ─────────────────────────────── */}
          <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
            <div id="reservation" ref={bookingRef} className="card-outline scroll-mt-24 p-6 sm:p-8">
              <span className="tag tag-rose normal-case tracking-normal">0 % de commission</span>
              <div className="mt-4 flex items-start justify-between gap-3">
                <p>
                  <span className="text-2xl font-medium">{formatMAD(listing.price)}</span>
                  <span className="text-ink-soft">/mois</span>
                </p>
                <div className="flex gap-2">
                  <button type="button" onClick={onShare} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-chaouen px-3 text-sm" aria-label="Partager l'annonce">
                    <Share2 className="h-4 w-4" aria-hidden="true" />
                    {copied && <span>Lien copié</span>}
                  </button>
                  <button
                    type="button"
                    onClick={onFavorite}
                    aria-pressed={isFav}
                    aria-label={isFav ? "Retirer des favoris" : "Ajouter aux favoris"}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-chaouen px-3 text-sm"
                  >
                    {favCount > 0 && <span>{favCount}</span>}
                    <Heart className={`h-4 w-4 ${isFav ? "fill-terracotta text-terracotta" : ""}`} aria-hidden="true" />
                  </button>
                </div>
              </div>
              <p className="mb-5 mt-1 text-sm text-ink-soft">
                {availability} · {listing.minDuration} mois minimum
              </p>
              <BookingPanel
                listingId={listing.id}
                hostId={listing.hostId}
                price={listing.price}
                currentUser={currentUser}
                existingBooking={existingBooking}
              />
            </div>

            <div className="card-outline p-6">
              <p className="eyebrow mb-2 text-ink">Avec ce logement</p>
              <div className="divide-y divide-transparent">
                {listing.isVerified && (
                  <PerkRow icon={BadgeCheck} title="Annonce vérifiée">
                    Identité de l&apos;hôte, adresse et photos contrôlées par notre équipe avant publication.
                  </PerkRow>
                )}
                {listing.host.identityVerified && (
                  <PerkRow icon={UserCheck} title="Hôte identifié">
                    {hostName} a fait vérifier sa pièce d&apos;identité auprès de Bayt-Talib.
                  </PerkRow>
                )}
                {listing.isFurnished && (
                  <PerkRow icon={Sofa} title="Logement meublé">
                    Lit, rangements et équipements de base : vous emménagez avec votre valise.
                  </PerkRow>
                )}
                {listing.bathrooms ? (
                  <PerkRow icon={Bath} title={`${listing.bathrooms} salle${listing.bathrooms > 1 ? "s" : ""} de bain`}>
                    Détails des équipements dans la section « Ce que propose ce logement ».
                  </PerkRow>
                ) : null}
                {listing.size ? (
                  <PerkRow icon={Ruler} title={`${listing.size} m²`}>
                    Surface déclarée par l&apos;hôte.
                  </PerkRow>
                ) : null}
              </div>
              <p className="eyebrow mb-2 mt-5 text-ink">Toujours avec Bayt-Talib</p>
              <PerkRow icon={ShieldCheck} title="La garantie Bayt-Talib">
                Rien à payer sur la plateforme, médiation en cas de litige et support du lundi au samedi.{" "}
                <Link href="/guarantees" className="link-underline text-ink">
                  En savoir plus
                </Link>
              </PerkRow>
              <PerkRow icon={Calendar} title="Visite avant engagement">
                Réservez un créneau de visite proposé par l&apos;hôte, ou proposez-lui une date de visite depuis la messagerie, et découvrez le logement avant de vous engager.
              </PerkRow>
            </div>
          </aside>
        </div>
      </div>

      {!isOwner && (
        <div
          inert={bookingSeen}
          className={`fixed inset-x-0 bottom-0 z-30 border-t border-line-soft bg-white px-5 py-3 transition-transform duration-200 lg:hidden ${
            bookingSeen ? "translate-y-full" : ""
          }`}
        >
          <div className="flex items-center justify-between gap-4">
            <p className="min-w-0">
              <span className="text-lg font-medium">{formatMAD(listing.price)}</span>
              <span className="text-sm text-ink-soft">/mois</span>
              <span className="block truncate text-xs text-ink-soft">{availability}</span>
            </p>
            <a href="#reservation" className="btn btn-primary shrink-0">
              {existingBooking ? "Ma demande" : "Réserver"}
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
