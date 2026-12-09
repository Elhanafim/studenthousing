import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, FileText, Home, MessageSquare, Search, Send, ShieldCheck, Users } from "lucide-react";
import Faq, { type FaqItem } from "@/components/shared/Faq";
import { OutlineCloud, PlaneArt, SafeDoorArt } from "@/components/illustrations";

export const metadata: Metadata = {
  title: "Comment ça marche",
  description: "Trouver ou publier un logement étudiant au Maroc avec Bayt-Talib : les étapes, de la recherche à la signature du bail.",
};

const STUDENT_STEPS = [
  {
    icon: Search,
    title: "Recherchez",
    text: "Filtrez par ville, type de logement, budget et date d'arrivée. Le badge « Vérifié » signale les annonces contrôlées par notre équipe.",
  },
  {
    icon: Send,
    title: "Envoyez une demande",
    text: "Indiquez votre date d'arrivée et la durée, présentez-vous en quelques lignes : c'est gratuit et sans engagement.",
  },
  {
    icon: MessageSquare,
    title: "Échangez et visitez",
    text: "Réservez un créneau de visite proposé par l'hôte, ou demandez-lui une visite depuis la messagerie. Posez vos questions avant de vous engager.",
  },
  {
    icon: ShieldCheck,
    title: "Emménagez sereinement",
    text: "Demande acceptée ? Signez un bail écrit et réglez le loyer directement à l'hôte. Notre équipe reste joignable en cas de souci.",
  },
];

const HOST_STEPS = [
  {
    icon: Home,
    title: "Choisissez votre formule",
    text: "Location classique, colocation, sous-location ou cession de chambre : chaque situation a sa place.",
  },
  {
    icon: FileText,
    title: "Publiez votre annonce",
    text: "Ajoutez photos, vidéo, prix et règles de la maison. C'est gratuit et sans commission.",
  },
  {
    icon: BadgeCheck,
    title: "Obtenez le badge « Vérifié »",
    text: "Votre annonce est visible tout de suite ; notre équipe la vérifie sous 24 à 48 h.",
  },
  {
    icon: Users,
    title: "Choisissez votre locataire",
    text: "Lisez les demandes, organisez les visites et acceptez celle qui vous convient.",
  },
];

const FAQ: FaqItem[] = [
  {
    q: "Est-ce vraiment gratuit ?",
    a: "Oui. Aucun frais d'inscription, aucune commission et aucun abonnement : Bayt-Talib est gratuit pour les étudiants comme pour les hôtes.",
  },
  {
    q: "Comment les annonces sont-elles vérifiées ?",
    a: "Notre équipe examine chaque annonce (identité de l'hôte, adresse, photos et informations) et attribue le badge « Vérifié » aux annonces validées. Dans la recherche, le filtre « Hôtes vérifiés uniquement » masque les autres.",
  },
  {
    q: "Comment organiser une visite ?",
    a: "Sur la page de l'annonce, choisissez un créneau proposé par l'hôte et réservez-le : la visite apparaît dans « Mes visites », avec un fichier .ics pour votre calendrier. Si l'hôte n'en propose pas, envoyez-lui une demande de visite depuis la messagerie, avec la date et l'heure qui vous conviennent.",
  },
  {
    q: "Puis-je publier une annonce si je suis moi-même locataire ?",
    a: (
      <>
        Oui, avec l&apos;accord écrit de votre propriétaire. Les conditions sont détaillées dans la{" "}
        <Link href="/legal/charte-hotes" className="link-underline text-ink">
          charte des hôtes
        </Link>
        .
      </>
    ),
  },
  {
    q: "Bayt-Talib gère-t-il les paiements ?",
    a: "Non. Le loyer et la caution se règlent directement entre l'étudiant et l'hôte, après la signature d'un bail écrit.",
  },
];

function Steps({ steps }: { steps: typeof STUDENT_STEPS }) {
  return (
    <ol className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
      {steps.map(({ icon: Icon, title, text }, i) => (
        <li key={title} className="card-outline relative p-7">
          <span className="font-display text-[40px] font-light leading-none text-majorelle">{String(i + 1).padStart(2, "0")}</span>
          <span className="icon-disc absolute right-6 top-6">
            <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <h3 className="mt-6 text-lg font-medium">{title}</h3>
          <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">{text}</p>
        </li>
      ))}
    </ol>
  );
}

export default function HowItWorksPage() {
  return (
    <>
      {/* ── Hero ───────────────────────────────────────────── */}
      <section className="relative overflow-hidden bg-chaouen">
        <div className="container-page relative z-10 py-16 text-center md:py-24">
          <h1 className="display-1 mx-auto max-w-[720px]">Comment ça marche</h1>
          <p className="mx-auto mt-6 max-w-xl text-[17px] leading-relaxed text-ink-soft">
            Que vous cherchiez un logement ou que vous en proposiez un, tout se fait en ligne, simplement et sans commission.
          </p>
          <nav aria-label="Choisir un parcours" className="mt-10 flex flex-wrap justify-center gap-3">
            <a href="#etudiants" className="btn btn-dark btn-lg">
              Je cherche un logement
            </a>
            <a href="#hotes" className="btn btn-outline btn-lg bg-white">
              Je propose un logement
            </a>
          </nav>
        </div>
        <OutlineCloud className="pointer-events-none absolute left-[8%] top-16 hidden w-24 md:block" />
        <OutlineCloud className="pointer-events-none absolute bottom-10 right-[10%] hidden w-16 lg:block" />
      </section>

      {/* ── Students ───────────────────────────────────────── */}
      <section id="etudiants" className="scroll-mt-20 py-20 md:py-24">
        <div className="container-page">
          <div className="mb-12 flex flex-col items-center gap-6 text-center md:flex-row md:justify-between md:text-left">
            <div>
              <p className="eyebrow mb-3">Pour les étudiants</p>
              <h2 className="display-2 max-w-[560px]">Trouvez votre logement en quatre étapes</h2>
            </div>
            <PlaneArt className="h-24 w-auto shrink-0" />
          </div>
          <Steps steps={STUDENT_STEPS} />
          <div className="mt-12 text-center">
            <Link href="/search" className="btn btn-primary btn-lg">
              Chercher un logement
            </Link>
          </div>
        </div>
      </section>

      {/* ── Hosts ──────────────────────────────────────────── */}
      <section id="hotes" className="scroll-mt-20 bg-sand py-20 md:py-24">
        <div className="container-page">
          <div className="mb-12 flex flex-col items-center gap-6 text-center md:flex-row md:justify-between md:text-left">
            <div>
              <p className="eyebrow mb-3">Pour les hôtes</p>
              <h2 className="display-2 max-w-[560px]">Publiez votre logement gratuitement</h2>
            </div>
            <SafeDoorArt className="h-24 w-auto shrink-0" />
          </div>
          <Steps steps={HOST_STEPS} />
          <div className="mt-12 flex flex-wrap justify-center gap-3">
            <Link href="/publish" className="btn btn-primary btn-lg">
              Publier une annonce
            </Link>
            <Link href="/hosts" className="btn btn-outline btn-lg bg-white">
              Espace propriétaires
            </Link>
          </div>
        </div>
      </section>

      {/* ── FAQ ───────────────────────────────────────────── */}
      <section className="bg-rose-50 py-20 md:py-24">
        <div className="mx-auto max-w-[800px] px-5">
          <h2 className="display-3 mb-10 text-center">Questions fréquentes</h2>
          <Faq items={FAQ} />
          <p className="mt-8 text-center">
            Une autre question ?{" "}
            <Link href="/help" className="link-underline">
              Voir le centre d&apos;aide
            </Link>
          </p>
        </div>
      </section>
    </>
  );
}
