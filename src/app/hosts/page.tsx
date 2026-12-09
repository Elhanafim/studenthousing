import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, CalendarCheck, FileText, LayoutDashboard, MessageSquare, Wallet } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import Faq, { type FaqItem } from "@/components/shared/Faq";
import { ApartmentArt, DoorArt, HomestayArt, RoomArt, StudioArt } from "@/components/illustrations";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Propriétaires et hôtes : louez à des étudiants",
  description:
    "Publiez gratuitement votre chambre, studio ou appartement et trouvez un locataire étudiant au Maroc. Annonce vérifiée, sans commission.",
};

const BENEFITS = [
  {
    icon: FileText,
    title: "Des demandes claires",
    text: "Chaque demande indique le nom de l'étudiant, son université, sa date d'arrivée et la durée souhaitée, avec son message de présentation.",
  },
  {
    icon: BadgeCheck,
    title: "Une annonce qui rassure",
    text: "Notre équipe vérifie votre annonce et votre identité : le badge « Vérifié » rassure les étudiants et leurs parents.",
  },
  {
    icon: Wallet,
    title: "Gratuit, sans commission",
    text: "Publication, mise en relation et messagerie sont gratuites. Votre locataire vous verse le loyer directement.",
  },
  {
    icon: MessageSquare,
    title: "Une messagerie intégrée",
    text: "Échangez avec les candidats sans afficher votre numéro ni votre adresse email.",
  },
  {
    icon: CalendarCheck,
    title: "Des visites organisées",
    text: "Ouvrez vos créneaux de visite et répondez aux demandes de visite en un clic.",
  },
  {
    icon: LayoutDashboard,
    title: "Tout au même endroit",
    text: "Annonces, demandes, visites et messages : vous gérez tout depuis votre espace hôte.",
  },
];

const FORMULAS = [
  { title: "Location classique", text: "Vous louez un logement entier ou des chambres, à l'année ou pour quelques mois.", Art: ApartmentArt },
  { title: "Colocation", text: "Une chambre se libère chez vous : trouvez le colocataire qui vous correspond.", Art: RoomArt },
  { title: "Sous-location", text: "Stage, échange, vacances : sous-louez votre logement pour une période définie.", Art: StudioArt },
  { title: "Cession de chambre", text: "Vous quittez votre logement : trouvez quelqu'un pour reprendre votre chambre.", Art: HomestayArt },
];

const STEPS = [
  { title: "Créez votre compte", text: "Inscription gratuite en deux minutes : choisissez « Je propose un logement »." },
  { title: "Publiez votre annonce", text: "Photos, vidéo, prix, équipements et règles : le formulaire vous guide pas à pas." },
  { title: "Recevez les demandes", text: "Les étudiants vous écrivent et vous envoient leur demande depuis la plateforme." },
  { title: "Choisissez votre locataire", text: "Organisez les visites, acceptez ou refusez librement, puis signez le bail ensemble." },
];

const FAQ: FaqItem[] = [
  {
    q: "Combien coûte la mise en ligne d'une annonce ?",
    a: "Rien. La publication est gratuite et Bayt-Talib ne prend aucune commission, ni sur le loyer ni sur la caution.",
  },
  {
    q: "Comment se passe la vérification de mon annonce ?",
    a: "Votre annonce est visible dès sa publication. Notre équipe l'examine ensuite sous 24 à 48 h (adresse, photos, informations) et lui attribue le badge « Vérifié ».",
  },
  { q: "Puis-je publier plusieurs annonces ?", a: "Oui, sans limite. Vous gérez toutes vos annonces depuis le même tableau de bord." },
  {
    q: "Comment suis-je prévenu d'une nouvelle demande ?",
    a: "Dès qu'un étudiant envoie une demande, vous recevez un message dans votre messagerie Bayt-Talib, et la demande s'affiche dans votre espace hôte.",
  },
  { q: "Puis-je refuser une demande ?", a: "Oui. Vous restez libre d'accepter ou de refuser une demande, sans avoir à vous justifier." },
  {
    q: "Je suis moi-même locataire : puis-je publier ma chambre ?",
    a: (
      <>
        Oui, pour une colocation, une sous-location ou une cession de chambre, avec l&apos;accord écrit de votre propriétaire. Les
        conditions sont détaillées dans la{" "}
        <Link href="/legal/charte-hotes" className="link-underline text-ink">
          charte des hôtes
        </Link>
        .
      </>
    ),
  },
];

export default async function HostsPage() {
  const session = await auth();
  const publishHref = session?.user ? "/publish" : "/auth/signup";

  const [listingCount, studentCount] = await Promise.all([
    prisma.listing.count({ where: { isActive: true } }),
    prisma.user.count({ where: { role: "STUDENT" } }),
  ]);

  const stats = [
    { value: listingCount.toLocaleString("fr-FR"), label: listingCount > 1 ? "Logements en ligne" : "Logement en ligne" },
    { value: studentCount.toLocaleString("fr-FR"), label: studentCount > 1 ? "Étudiants inscrits" : "Étudiant inscrit" },
    { value: "0 %", label: "De commission" },
  ];

  return (
    <>
      {/* ── Hero ───────────────────────────────────────────── */}
      <section className="bg-sand">
        <div className="container-page grid items-center gap-12 py-16 md:py-20 lg:grid-cols-[1.05fr_1fr]">
          <div>
            <p className="eyebrow mb-4">Propriétaires et hôtes</p>
            <h1 className="display-1 max-w-[560px]">Louez à des étudiants, l&apos;esprit tranquille</h1>
            <p className="mt-6 max-w-lg text-[17px] leading-relaxed text-ink-soft">
              Publiez votre chambre, votre studio ou votre appartement gratuitement. Nous vérifions votre annonce et vous mettons en
              relation avec des étudiants de tout le Maroc.
            </p>
            <div className="mt-10 flex flex-wrap gap-3">
              <Link href={publishHref} className="btn btn-primary btn-lg">
                Publier une annonce
              </Link>
              <a href="#etapes" className="btn btn-outline btn-lg">
                Comment ça marche
              </a>
            </div>
            <p className="mt-5 text-sm text-ink-soft">Gratuit · 0 % de commission · sans engagement</p>
          </div>

          <div aria-hidden="true" className="relative mx-auto w-full max-w-[480px]">
            <div className="overflow-hidden rounded-4xl border border-sand-200 bg-white p-4">
              <ApartmentArt className="block h-auto w-full" />
            </div>
            <div className="card-soft absolute -bottom-6 -left-4 w-[260px] p-4 sm:-left-10">
              <p className="text-[15px] font-medium">Nouvelle demande</p>
              <p className="mt-1 text-xs text-ink-soft">Yasmine, étudiante en master à Rabat</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <span className="tag tag-mint normal-case tracking-normal">Arrivée en septembre</span>
                <span className="tag tag-sky normal-case tracking-normal">10 mois</span>
              </div>
            </div>
            <div className="absolute -right-2 -top-4 inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-sm shadow-[var(--shadow-pill)] sm:-right-6">
              <BadgeCheck className="h-4 w-4 text-majorelle" />
              Annonce vérifiée
            </div>
          </div>
        </div>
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

      {/* ── Benefits ───────────────────────────────────────── */}
      <section className="py-20 md:py-24">
        <div className="container-page">
          <h2 className="display-2 mx-auto mb-12 max-w-[640px] text-center">Pourquoi publier sur Bayt-Talib ?</h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {BENEFITS.map(({ icon: Icon, title, text }) => (
              <div key={title} className="card-outline p-8">
                <span className="icon-disc">
                  <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <h3 className="mt-5 text-lg font-medium">{title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Formulas ───────────────────────────────────────── */}
      <section className="pb-20 md:pb-24">
        <div className="container-page">
          <h2 className="display-2 mb-4 text-center">Quelle que soit votre situation</h2>
          <p className="mx-auto mb-12 max-w-xl text-center text-ink-soft">
            Propriétaire ou étudiant qui libère sa chambre : chaque formule a sa place sur Bayt-Talib.
          </p>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {FORMULAS.map(({ title, text, Art }) => (
              <article key={title} className="card-outline p-3 pb-6">
                <div className="overflow-hidden rounded-2xl border border-line-soft">
                  <Art className="block h-auto w-full" />
                </div>
                <div className="px-2">
                  <h3 className="mt-4">
                    <span className="tag tag-rose">{title}</span>
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-ink-soft">{text}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ── Steps ──────────────────────────────────────────── */}
      <section id="etapes" className="scroll-mt-20 bg-chaouen py-20 md:py-24">
        <div className="container-page">
          <h2 className="display-2 mb-12 text-center">De l&apos;annonce au bail, en quatre étapes</h2>
          <ol className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(({ title, text }, i) => (
              <li key={title} className="rounded-3xl bg-white p-7">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-rose font-medium text-majorelle">{i + 1}</span>
                <h3 className="mt-5 text-lg font-medium">{title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">{text}</p>
              </li>
            ))}
          </ol>
          <div className="mt-12 text-center">
            <Link href={publishHref} className="btn btn-primary btn-lg">
              Publier une annonce
            </Link>
          </div>
        </div>
      </section>

      {/* ── FAQ ───────────────────────────────────────────── */}
      <section className="bg-rose-50 py-20 md:py-24">
        <div className="mx-auto max-w-[800px] px-5">
          <h2 className="display-3 mb-10 text-center">Questions fréquentes des hôtes</h2>
          <Faq items={FAQ} />
          <p className="mt-8 text-center">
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
          <h2 className="display-2">Votre prochain locataire vous attend</h2>
          <p className="mx-auto mt-4 max-w-md text-ink-soft">Publiez votre annonce en quelques minutes : c&apos;est gratuit.</p>
          <Link href={publishHref} className="btn btn-primary mt-10 px-7 py-3.5">
            Publier une annonce
          </Link>
        </div>
      </section>
    </>
  );
}
