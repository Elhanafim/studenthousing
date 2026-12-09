import type { Metadata } from "next";
import Link from "next/link";
import { AlertCircle, BadgeCheck, Check, Eye, Lock, MessageSquare, ScrollText, Send } from "lucide-react";
import { SafeDoorArt } from "@/components/illustrations";
import { SUPPORT } from "@/lib/site";

export const metadata: Metadata = {
  title: "La garantie Bayt-Talib",
  description: "Annonces vérifiées, demandes sans engagement, échanges protégés : ce que Bayt-Talib fait pour votre sécurité.",
};

const COMMITMENTS = [
  { value: "0 MAD", label: "De commission, jamais" },
  { value: "24 à 48 h", label: "Pour vérifier une annonce" },
  { value: "6 j / 7", label: `Support ${SUPPORT.time}` },
];

const PILLARS = [
  {
    icon: BadgeCheck,
    title: "Des annonces vérifiées",
    text: "Notre équipe contrôle les annonces ; le badge « Vérifié » signale celles qui sont validées.",
    points: [
      "Examen de chaque annonce sous 24 à 48 h",
      "Contrôle de l'identité de l'hôte",
      "Vérification de l'adresse et des photos",
      "Badge « Vérifié » affiché sur l'annonce",
      "Signalement possible à tout moment auprès du support",
    ],
  },
  {
    icon: Send,
    title: "Des demandes sans engagement",
    text: "Vous gardez la main à chaque étape.",
    points: [
      "Demande gratuite, sans paiement ni engagement",
      "Visible uniquement par l'hôte du logement",
      "Statut de chaque demande suivi depuis votre espace",
      "Réponse de l'hôte envoyée dans votre messagerie",
    ],
  },
  {
    icon: MessageSquare,
    title: "Des échanges protégés",
    text: "Vos coordonnées restent privées.",
    points: [
      "Messagerie intégrée : votre email et votre numéro ne sont pas affichés",
      "Historique des échanges conservé",
      "Aucun paiement sur la plateforme, rien à verser avant le bail",
      "Médiation de notre équipe en cas de litige",
    ],
  },
];

const TIPS = [
  { icon: Eye, tip: "Visitez toujours le logement avant de signer quoi que ce soit." },
  { icon: Lock, tip: "Ne versez jamais d'argent avant d'avoir signé un bail écrit." },
  { icon: AlertCircle, tip: "Un prix anormalement bas doit vous mettre en alerte." },
  { icon: BadgeCheck, tip: "Privilégiez les annonces et les hôtes vérifiés." },
  { icon: MessageSquare, tip: "Gardez vos échanges dans la messagerie Bayt-Talib : ils restent consultables en cas de litige." },
  { icon: ScrollText, tip: "Relisez le bail : loyer, caution, durée et charges doivent y figurer." },
];

export default function GuaranteesPage() {
  return (
    <>
      {/* ── Hero ───────────────────────────────────────────── */}
      <section className="bg-chaouen">
        <div className="container-page py-16 text-center md:py-24">
          <SafeDoorArt className="mx-auto mb-8 h-28 w-auto" />
          <p className="eyebrow mb-4">La garantie Bayt-Talib</p>
          <h1 className="display-1 mx-auto max-w-[720px]">Votre sécurité, notre priorité</h1>
          <p className="mx-auto mt-6 max-w-xl text-[17px] leading-relaxed text-ink-soft">
            Des annonces contrôlées, des demandes sans engagement et une équipe à vos côtés, gratuitement, pour les étudiants
            comme pour les hôtes.
          </p>
        </div>
      </section>

      {/* ── Commitments ────────────────────────────────────── */}
      <section className="bg-cloud py-10" aria-label="Nos engagements">
        <div className="container-page grid gap-4 sm:grid-cols-3 sm:gap-6">
          {COMMITMENTS.map((c) => (
            <div key={c.label} className="rounded-3xl bg-white px-6 py-5 text-center">
              <p className="font-display text-[34px] font-light leading-tight">{c.value}</p>
              <p className="text-sm uppercase tracking-[0.02em]">{c.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── Pillars ────────────────────────────────────────── */}
      <section className="py-20 md:py-24">
        <div className="container-page">
          <h2 className="display-2 mb-4 text-center">Trois engagements, à chaque étape</h2>
          <p className="mx-auto mb-12 max-w-xl text-center text-ink-soft">Pensés pour protéger les étudiants comme les hôtes.</p>
          <div className="grid gap-6 lg:grid-cols-3">
            {PILLARS.map(({ icon: Icon, title, text, points }) => (
              <div key={title} className="card-outline p-8">
                <span className="icon-disc">
                  <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <h3 className="display-3 mt-6">{title}</h3>
                <p className="mt-2 text-[15px] text-ink-soft">{text}</p>
                <ul className="mt-6 space-y-3">
                  {points.map((point) => (
                    <li key={point} className="flex items-start gap-3 text-[15px]">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-mint-50 text-mint">
                        <Check className="h-3 w-3" aria-hidden="true" />
                      </span>
                      {point}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Tips ───────────────────────────────────────────── */}
      <section className="bg-sand py-20 md:py-24">
        <div className="container-page">
          <h2 className="display-2 mb-4 text-center">Nos conseils de sécurité</h2>
          <p className="mx-auto mb-12 max-w-xl text-center text-ink-soft">Quelques réflexes simples pour louer en toute confiance.</p>
          <ul className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {TIPS.map(({ icon: Icon, tip }) => (
              <li key={tip} className="flex items-start gap-4 rounded-3xl bg-white p-6">
                <span className="icon-disc">
                  <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <p className="text-[15px] leading-relaxed">{tip}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ── CTA ────────────────────────────────────────────── */}
      <section className="py-20 text-center md:py-28">
        <div className="container-page">
          <h2 className="display-2">Prêt à trouver votre logement ?</h2>
          <p className="mx-auto mt-4 max-w-md text-ink-soft">Chambres, studios et appartements partout au Maroc, sans commission.</p>
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <Link href="/search" className="btn btn-primary btn-lg">
              Chercher un logement
            </Link>
            <Link href="/help" className="btn btn-outline btn-lg">
              Centre d&apos;aide
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
