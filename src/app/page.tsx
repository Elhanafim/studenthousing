import Link from "next/link";
import { CalendarCheck, Check, ChevronDown, Home as HomeIcon, LifeBuoy, ShieldCheck, Wallet } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { LISTING_CARD_SELECT } from "@/lib/listingSelect";
import { MOROCCO_CITIES, POPULAR_STUDENT_CITIES } from "@/lib/moroccoCities";
import HeroSearch from "@/components/home/HeroSearch";
import CityCarousel from "@/components/home/CityCarousel";
import ListingCard from "@/components/listings/ListingCard";
import Faq, { type FaqItem } from "@/components/shared/Faq";
import { LogoMark } from "@/components/brand/Logo";
import {
  ApartmentArt,
  DoorArt,
  HeroScene,
  HomestayArt,
  MintTeaArt,
  OutlineCloud,
  PlaneArt,
  RoomArt,
  SafeDoorArt,
  StudioArt,
  TajineArt,
} from "@/components/illustrations";

export const dynamic = "force-dynamic";

const POPULAR = ["Rabat", "Casablanca", "Fès", "Marrakech", "Tanger"];

const WHY = [
  {
    title: "On vous accompagne",
    text: "Une question, un doute ? Notre équipe vous répond du lundi au samedi, de 9h à 19h, et intervient en cas de litige.",
    Art: MintTeaArt,
  },
  {
    title: "Toujours en sécurité",
    text: "Annonces examinées par notre équipe, badge « Vérifié » pour celles qui sont validées et aucun paiement avant la signature du bail.",
    Art: SafeDoorArt,
    link: { href: "/guarantees", label: "Découvrir nos garanties" },
  },
  {
    title: "Adapté à votre budget",
    text: "Chambres, studios et colocations à tous les prix, sans frais d'agence : 0 % de commission, pour vous comme pour l'hôte.",
    Art: TajineArt,
  },
  {
    title: "Où que vous soyez",
    text: "Comparez les quartiers, échangez avec l'hôte et envoyez votre demande en ligne, même avant d'arriver en ville.",
    Art: PlaneArt,
  },
];

const GUARANTEE = [
  { icon: ShieldCheck, title: "Des annonces vérifiées", text: "Notre équipe examine chaque annonce et l'identité de l'hôte ; le badge « Vérifié » signale celles qui sont validées." },
  { icon: Wallet, title: "Rien à payer avant le bail", text: "La plateforme ne vous demande aucun paiement : vous ne versez rien avant d'avoir signé un contrat écrit." },
  { icon: CalendarCheck, title: "Visitez avant de vous engager", text: "Réservez un créneau de visite ou demandez une visite depuis la messagerie, et découvrez le logement avant de vous décider." },
  { icon: LifeBuoy, title: "À vos côtés pendant votre séjour", text: "Un souci avec votre hôte ? Écrivez-nous : nous servons de médiateur en cas de litige." },
];

const TYPES = [
  { type: "ROOM", label: "Chambres", text: "Une chambre dans un logement partagé : l'option la plus économique pour démarrer dans une nouvelle ville.", Art: RoomArt },
  { type: "STUDIO", label: "Studios", text: "Votre espace à vous, avec coin cuisine et salle d'eau, idéal pour se concentrer sur ses études.", Art: StudioArt },
  { type: "APARTMENT", label: "Appartements", text: "Un appartement entier, à occuper seul ou entre amis de la même promo.", Art: ApartmentArt },
  { type: "HOMESTAY", label: "Chez l'habitant", text: "Vivre au sein d'une famille marocaine : repas partagés, darija au quotidien et accueil chaleureux.", Art: HomestayArt },
];

const FAQ: FaqItem[] = [
  { q: "Est-ce vraiment gratuit ?", a: "Oui. Aucun frais d'inscription, aucune commission sur les locations et aucun abonnement : Bayt-Talib est gratuit pour les étudiants comme pour les hôtes." },
  { q: "Comment les annonces sont-elles vérifiées ?", a: "Notre équipe examine chaque nouvelle annonce sous 24 à 48 h : identité de l'hôte, adresse, photos et informations fournies. Les annonces validées portent le badge « Vérifié », et le filtre « Hôtes vérifiés uniquement » masque les autres." },
  { q: "Puis-je visiter un logement avant de m'engager ?", a: "Oui. Sur la page de l'annonce, réservez l'un des créneaux de visite proposés par l'hôte. Sinon, envoyez-lui une demande de visite depuis la messagerie, avec la date et l'heure qui vous conviennent : il l'accepte ou la refuse." },
  { q: "Que contient une demande de location ?", a: "Votre date d'arrivée, la durée souhaitée et, si vous le voulez, un message de présentation. L'hôte voit aussi votre nom et votre université, puis accepte ou refuse votre demande. C'est gratuit et sans engagement." },
  { q: "Bayt-Talib gère-t-il les paiements ?", a: "Non. Le loyer et la caution se règlent directement entre l'étudiant et l'hôte, après la signature d'un bail écrit. Ne versez jamais d'argent avant d'avoir visité et signé." },
  { q: "Puis-je publier une annonce si je suis moi-même locataire ?", a: "Oui, pour une colocation, une sous-location ou une cession de chambre, à condition d'avoir l'accord écrit de votre propriétaire. Les conditions sont détaillées dans la charte des hôtes." },
  { q: "Que faire en cas de problème avec mon hôte ?", a: "Contactez notre support du lundi au samedi, de 9h à 19h. Nous examinons chaque signalement et servons de médiateur en cas de litige." },
];

export default async function Home() {
  const session = await auth();
  const userId = (session?.user as { id?: string } | undefined)?.id;

  const [recent, listingCount, studentCount, cityGroups, favorites] = await Promise.all([
    prisma.listing.findMany({
      where: { isActive: true },
      take: 6,
      orderBy: { createdAt: "desc" },
      select: LISTING_CARD_SELECT,
    }),
    prisma.listing.count({ where: { isActive: true } }),
    prisma.user.count({ where: { role: "STUDENT" } }),
    prisma.listing.groupBy({ by: ["city"], where: { isActive: true }, _count: { _all: true } }),
    userId ? prisma.favorite.findMany({ where: { userId }, select: { listingId: true } }) : Promise.resolve([]),
  ]);

  const countByCity = new Map(cityGroups.map((g) => [g.city, g._count._all]));
  const favSet = new Set(favorites.map((f) => f.listingId));
  const popularCities = POPULAR_STUDENT_CITIES.map((c) => ({ ...c, count: countByCity.get(c.city) ?? 0 }));
  const popularNames = new Set<string>(POPULAR_STUDENT_CITIES.map((c) => c.city));
  const otherCities = MOROCCO_CITIES.filter((c) => !popularNames.has(c));

  const stats = [
    { value: listingCount.toLocaleString("fr-FR"), label: listingCount > 1 ? "Logements en ligne" : "Logement en ligne" },
    { value: studentCount.toLocaleString("fr-FR"), label: studentCount > 1 ? "Étudiants inscrits" : "Étudiant inscrit" },
    { value: "0 %", label: "De commission" },
  ];

  return (
    <>
      {/* ── Hero ───────────────────────────────────────────── */}
      <section className="relative overflow-hidden bg-chaouen">
        <div className="container-page relative z-10 pb-56 pt-14 text-center md:pb-64 md:pt-16">
          <p className="mb-6 inline-flex items-center gap-2 text-sm text-majorelle">
            <span lang="ar" dir="rtl" className="font-arabic text-lg leading-none">مرحبا</span>
            <span aria-hidden="true">·</span>
            Marhba, bienvenue chez vous
          </p>
          <h1 className="display-1 mx-auto max-w-[760px]">Votre logement étudiant — simple, sûr, sans stress</h1>
          <p className="mx-auto mt-8 max-w-xl text-base text-ink-soft">
            Partout au Maroc, des hôtes vérifiés et l&apos;esprit tranquille.
          </p>
          <div className="mt-12">
            <HeroSearch />
          </div>
          <div className="mx-auto mt-6 max-w-[760px] text-left">
            <p className="eyebrow mb-3">Populaire en ce moment</p>
            <div className="flex flex-wrap gap-2">
              {POPULAR.map((c) => (
                <Link key={c} href={`/search?city=${encodeURIComponent(c)}`} className="chip">
                  {c}
                </Link>
              ))}
            </div>
          </div>
        </div>
        <HeroScene className="pointer-events-none absolute bottom-0 left-0 w-[300px] sm:w-[380px] lg:w-[460px]" />
        <OutlineCloud className="pointer-events-none absolute right-[9%] top-20 hidden w-24 md:block" />
        <OutlineCloud className="pointer-events-none absolute bottom-24 right-[16%] hidden w-16 lg:block" />
      </section>

      {/* ── Stats ──────────────────────────────────────────── */}
      <section className="bg-cloud py-10" aria-label="Bayt-Talib en chiffres">
        <div className="container-page grid gap-4 sm:grid-cols-3 sm:gap-6">
          {stats.map((s) => (
            <div key={s.label} className="rounded-3xl bg-white px-6 py-5 text-center">
              <p className="font-display text-[34px] font-light leading-tight">{s.value}</p>
              <p className="text-sm uppercase tracking-[0.02em]">{s.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── Why ────────────────────────────────────────────── */}
      <section className="py-20 md:py-24">
        <div className="mx-auto grid max-w-[1140px] gap-6 px-5 md:grid-cols-2">
          {WHY.map(({ title, text, Art, link }) => (
            <div key={title} className="card-outline flex flex-col items-center px-8 pb-8 pt-10 text-center">
              <h2 className="display-3">{title}</h2>
              <p className="mt-4 max-w-md text-[17px] leading-relaxed text-ink-soft">
                {text}{" "}
                {link && (
                  <Link href={link.href} className="link-underline text-ink">
                    {link.label}
                  </Link>
                )}
              </p>
              <Art className="mt-6 h-28 w-auto" />
            </div>
          ))}
        </div>
      </section>

      {/* ── Guarantee ──────────────────────────────────────── */}
      <section className="bg-chaouen py-20 md:py-24">
        <div className="mx-auto grid max-w-[1040px] items-center gap-14 px-5 lg:grid-cols-[1fr_0.9fr]">
          <div>
            <p className="eyebrow mb-3">Protection étudiant</p>
            <h2 className="display-3 max-w-md">Logez-vous l&apos;esprit tranquille avec la garantie Bayt-Talib</h2>
            <p className="mt-4 text-ink-soft">Incluse gratuitement, sans frais cachés.</p>
            <ul className="mt-8 space-y-6">
              {GUARANTEE.map(({ icon: Icon, title, text }) => (
                <li key={title} className="flex gap-4">
                  <span className="icon-disc">
                    <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="text-base font-medium">{title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-ink-soft">{text}</p>
                  </div>
                </li>
              ))}
            </ul>
            <Link href="/guarantees" className="link-underline mt-8 inline-block">
              Tout savoir sur la garantie Bayt-Talib
            </Link>
          </div>

          <div aria-hidden="true" className="rounded-4xl bg-rose p-6 sm:p-8">
            <div className="card-soft mr-8 flex items-center gap-3 p-4">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-majorelle-50 text-majorelle">
                <HomeIcon className="h-5 w-5" />
              </span>
              <div>
                <p className="text-[15px]">Studio à Agdal, Rabat</p>
                <span className="tag tag-sky mt-1 normal-case tracking-normal">Hôte vérifié</span>
              </div>
            </div>
            <div className="card-soft ml-8 mt-4 p-4">
              <p className="text-[15px] font-medium">Votre demande</p>
              <p className="mt-1 text-xs text-ink-soft">Demande transmise à l&apos;hôte. Rien à payer avant la signature du bail.</p>
              <div className="mt-3 grid grid-cols-3 gap-2 text-[11px] text-ink-soft">
                {["Demande", "Visite", "Bail signé"].map((step, i) => (
                  <div key={step}>
                    <div className={`mb-1.5 h-1 rounded-full ${i === 0 ? "bg-ink" : i === 1 ? "bg-gradient-to-r from-ink from-50% to-line-soft to-50%" : "bg-line-soft"}`} />
                    {step}
                  </div>
                ))}
              </div>
            </div>
            <div className="card-soft mr-6 mt-4 p-4">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white ring-1 ring-line-soft">
                  <LogoMark className="h-4 w-4" />
                </span>
                <p className="text-sm font-medium">Support Bayt-Talib</p>
                <span className="ml-auto text-xs text-ink-soft">maintenant</span>
              </div>
              <p className="mt-3 rounded-xl bg-cloud p-3 text-sm">Salam Yasmine ! Votre visite est confirmée samedi à 11h.</p>
            </div>
            <div className="mt-4 flex justify-end">
              <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-sm shadow-[var(--shadow-pill)]">
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-ink text-white">
                  <Check className="h-3 w-3" />
                </span>
                Incluse dans chaque demande
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ── Types ──────────────────────────────────────────── */}
      <section className="py-20 md:py-24">
        <div className="container-page">
          <h2 className="display-2 mb-12 text-center">Types de logements étudiants</h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {TYPES.map(({ type, label, text, Art }) => (
              <article key={type} className="card-outline relative p-3 pb-6 transition-shadow hover:shadow-[var(--shadow-card)]">
                <div className="overflow-hidden rounded-2xl border border-line-soft">
                  <Art className="block h-auto w-full" />
                </div>
                <div className="px-2">
                  <h3 className="mt-4">
                    <Link href={`/search?type=${type}`} className="tag tag-rose after:absolute after:inset-0 after:content-['']">
                      {label}
                    </Link>
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-ink-soft">{text}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ── Recent listings ───────────────────────────────── */}
      {recent.length > 0 && (
        <section className="pb-20 md:pb-24">
          <div className="container-page">
            <div className="mb-10 flex items-end justify-between gap-4">
              <h2 className="display-2">Les dernières annonces</h2>
              <Link href="/search" className="link-underline shrink-0 text-sm">
                Voir tous les logements
              </Link>
            </div>
            <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {recent.map((l) => (
                <ListingCard key={l.id} listing={l} favorited={favSet.has(l.id)} signedIn={!!userId} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── Landlords ─────────────────────────────────────── */}
      <section className="bg-sand py-20 text-center md:py-24">
        <div className="container-page">
          <h2 className="display-2">Vous avez un logement à louer ?</h2>
          <p className="mx-auto mt-8 max-w-lg text-ink-soft">
            Publiez-le gratuitement sur Bayt-Talib : nous vérifions votre annonce et vous mettons en relation avec des étudiants sérieux.
          </p>
          <Link href="/hosts" className="btn btn-outline mt-8 px-6 py-3.5">
            En savoir plus
          </Link>
        </div>
      </section>

      {/* ── Cities ────────────────────────────────────────── */}
      <section className="py-20 md:py-24">
        <div className="container-page">
          <h2 className="display-2 mb-12 text-center">Villes universitaires</h2>
          <CityCarousel cities={popularCities} />

          <details className="group mt-14">
            <summary className="inline-flex cursor-pointer list-none items-center gap-2 text-[17px] [&::-webkit-details-marker]:hidden">
              Autres villes
              <ChevronDown className="h-4 w-4 text-terracotta transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <ul className="mt-5 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {otherCities.map((c) => (
                <li key={c}>
                  <Link href={`/search?city=${encodeURIComponent(c)}`} className="text-sm underline underline-offset-4 hover:text-majorelle">
                    {c}
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        </div>
      </section>

      {/* ── FAQ ───────────────────────────────────────────── */}
      <section className="bg-rose-50 py-20 md:py-24">
        <div className="mx-auto max-w-[800px] px-5">
          <h2 className="display-3 mb-10 text-center">Encore des questions ?</h2>
          <Faq items={FAQ} />
          <p className="mt-8 text-center text-ink">
            Une autre question ?{" "}
            <Link href="/help" className="link-underline">
              Voir le centre d&apos;aide
            </Link>
          </p>
        </div>
      </section>

      {/* ── Final CTA ─────────────────────────────────────── */}
      <section className="py-20 text-center md:py-28">
        <div className="container-page">
          <DoorArt className="mx-auto mb-10 h-44 w-auto" />
          <h2 className="display-2">Trouvez votre bayt avec Bayt-Talib</h2>
          <p className="mx-auto mt-4 max-w-md text-ink-soft">
            <span lang="ar" className="font-arabic text-majorelle">بيت</span> — « bayt », la maison. La vôtre est peut-être déjà en ligne.
          </p>
          <Link href="/search" className="btn btn-primary mt-10 px-7 py-3.5">
            Commencer la recherche
          </Link>
        </div>
      </section>
    </>
  );
}
