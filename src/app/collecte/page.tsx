import type { Metadata } from "next";
import Link from "next/link";
import { Ban, Check, Eye, Gauge, ShieldCheck, X } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { SUPPORT } from "@/lib/site";
import { COLLECTOR } from "@/lib/collector/config";
import { METHOD_LABEL } from "@/lib/collector/labels";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Notre collecteur d'annonces",
  description: "Comment Bayt-Talib repère des logements étudiants publiés sur d'autres sites : règles respectées, données collectées et comment nous demander de ne plus le faire.",
};

const PILLARS = [
  {
    icon: ShieldCheck,
    title: "Ce que nous respectons",
    points: [
      "Le fichier robots.txt de chaque site, relu chaque jour",
      "Les conditions d'utilisation : un site qui interdit la collecte n'est jamais visité",
      "Les API et flux officiels, préférés aux pages quand ils existent",
      "Aucun contournement : ni connexion, ni CAPTCHA, ni accès payant",
    ],
  },
  {
    icon: Eye,
    title: "Ce que nous gardons",
    points: [
      "Le titre, le loyer, la ville, le quartier et le type de logement",
      "La date de publication indiquée par la source",
      "Le lien vers l'annonce d'origine, toujours affiché",
      "Le texte ou les photos seulement si la source l'autorise",
    ],
  },
  {
    icon: Ban,
    title: "Ce que nous ne collectons jamais",
    never: true,
    points: [
      "Le numéro ou l'adresse e-mail d'un particulier",
      "Les groupes privés et les profils personnels des réseaux sociaux",
      "Les pages réservées aux membres connectés",
      "Les données sans rapport avec le logement",
    ],
  },
];

export default async function CollectePage() {
  const sources = await prisma.housingSource.findMany({
    where: { isActive: true, complianceDecision: "APPROVED" },
    orderBy: { name: "asc" },
    select: { id: true, name: true, websiteUrl: true, acquisitionMethod: true },
  });
  const userAgent = COLLECTOR.userAgent();

  return (
    <>
      {/* ── Hero ───────────────────────────────────────────── */}
      <section className="bg-chaouen">
        <div className="container-page py-16 text-center md:py-24">
          <p className="eyebrow mb-4">Notre collecteur</p>
          <h1 className="display-1 mx-auto max-w-[720px]">Comment nous repérons des logements ailleurs</h1>
          <p className="mx-auto mt-6 max-w-xl text-[17px] leading-relaxed text-ink-soft">
            Pour que les étudiants voient plus d&apos;offres au même endroit, Bayt-Talib signale des annonces publiées sur
            d&apos;autres sites, toujours avec un lien vers l&apos;original. Voici comment, et comment nous demander
            d&apos;arrêter.
          </p>
        </div>
      </section>

      {/* ── Identity ───────────────────────────────────────── */}
      <section className="bg-cloud py-10" aria-label="Identité du robot">
        <div className="container-page grid gap-4 sm:grid-cols-3 sm:gap-6">
          <div className="rounded-3xl bg-white px-6 py-5 sm:col-span-2">
            <p className="text-sm uppercase tracking-[0.02em]">Il se présente toujours ainsi</p>
            <code className="mt-2 block break-all font-mono text-[15px]">{userAgent}</code>
          </div>
          <div className="rounded-3xl bg-white px-6 py-5">
            <p className="text-sm uppercase tracking-[0.02em]">Rythme par site</p>
            <p className="mt-2 text-[15px]">
              5 secondes entre deux pages par défaut, jamais moins d&apos;une seconde, plus si votre robots.txt le demande.
            </p>
          </div>
        </div>
      </section>

      {/* ── Pillars ────────────────────────────────────────── */}
      <section className="py-20 md:py-24">
        <div className="container-page">
          <h2 className="display-2 mb-4 text-center">Des règles simples, appliquées à chaque visite</h2>
          <p className="mx-auto mb-12 max-w-xl text-center text-ink-soft">
            Chaque source est examinée avant d&apos;être activée, puis contrôlée à nouveau avant chaque collecte.
          </p>
          <div className="grid gap-6 lg:grid-cols-3">
            {PILLARS.map(({ icon: Icon, title, points, never }) => (
              <div key={title} className="card-outline p-8">
                <span className="icon-disc">
                  <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <h3 className="display-3 mt-6">{title}</h3>
                <ul className="mt-6 space-y-3">
                  {points.map((point) => (
                    <li key={point} className="flex items-start gap-3 text-[15px]">
                      {never ? (
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-terracotta-50 text-terracotta-700">
                          <X className="h-3 w-3" aria-hidden="true" />
                        </span>
                      ) : (
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-mint-50 text-mint">
                          <Check className="h-3 w-3" aria-hidden="true" />
                        </span>
                      )}
                      {point}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Sources ────────────────────────────────────────── */}
      <section className="bg-sand py-20 md:py-24">
        <div className="container-page">
          <h2 className="display-2 mb-4 text-center">Les sources que nous utilisons</h2>
          <p className="mx-auto mb-12 max-w-xl text-center text-ink-soft">
            Seules les sources examinées et autorisées sont actives. Cette liste se met à jour d&apos;elle-même.
          </p>
          {sources.length === 0 ? (
            <p className="text-center text-[15px] text-ink-soft">Aucune source n&apos;est active pour le moment.</p>
          ) : (
            <ul className="mx-auto grid max-w-3xl gap-4 sm:grid-cols-2">
              {sources.map((s) => (
                <li key={s.id} className="flex items-start gap-4 rounded-3xl bg-white p-6">
                  <span className="icon-disc">
                    <Gauge className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                  <div>
                    <a href={s.websiteUrl} target="_blank" rel="noopener noreferrer" className="link-underline text-[15px]">
                      {s.name}
                    </a>
                    <p className="mt-1 text-sm text-ink-soft">{METHOD_LABEL[s.acquisitionMethod]}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* ── Opt out ────────────────────────────────────────── */}
      <section id="gestionnaires" className="scroll-mt-24 py-20 md:py-24">
        <div className="container-page max-w-3xl">
          <h2 className="display-2 mb-4 text-center">Vous gérez un site ?</h2>
          <p className="mx-auto mb-10 max-w-xl text-center text-ink-soft">
            Vous pouvez nous écarter de votre site, faire retirer une annonce ou nous proposer un flux officiel.
          </p>
          <div className="space-y-6">
            <div className="card-outline p-8">
              <h3 className="text-lg font-medium">Bloquer notre robot</h3>
              <p className="mt-2 text-[15px] text-ink-soft">
                Ajoutez ces lignes à votre robots.txt : notre robot le relit au moins une fois par jour et s&apos;arrête dès qu&apos;il y lit ce blocage.
              </p>
              <pre className="mt-4 overflow-x-auto rounded-2xl bg-cloud p-4 font-mono text-sm">{`User-agent: ${COLLECTOR.robotsToken}\nDisallow: /`}</pre>
            </div>
            <div className="card-outline p-8">
              <h3 className="text-lg font-medium">Retirer une annonce ou poser une question</h3>
              <p className="mt-2 text-[15px] text-ink-soft">
                Écrivez à{" "}
                <a href={`mailto:${SUPPORT.email}?subject=${encodeURIComponent("Collecteur Bayt-Talib")}`} className="link-underline">
                  {SUPPORT.email}
                </a>{" "}
                en indiquant le lien de l&apos;annonce ou le nom de votre site. Nous répondons {SUPPORT.hoursLong}.
              </p>
            </div>
            <div className="card-outline p-8">
              <h3 className="text-lg font-medium">Partager vos annonces officiellement</h3>
              <p className="mt-2 text-[15px] text-ink-soft">
                Agences, résidences et plateformes peuvent nous transmettre un flux structuré : vos annonces apparaissent
                alors avec vos informations exactes, sans passer par vos pages.
              </p>
            </div>
          </div>
          <p className="mt-10 text-center text-sm text-ink-soft">
            Une personne de notre équipe relit chaque annonce repérée ailleurs avant de la publier ; le logement lui-même
            n&apos;est pas vérifié par Bayt-Talib.{" "}
            <Link href="/guarantees" className="link-underline">
              Ce que nous vérifions
            </Link>
          </p>
        </div>
      </section>
    </>
  );
}
