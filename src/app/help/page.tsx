import type { Metadata } from "next";
import { AlertCircle, Mail, Phone } from "lucide-react";
import HelpCenter, { type HelpCategory } from "@/components/help/HelpCenter";
import { SUPPORT } from "@/lib/site";

export const metadata: Metadata = {
  title: "Centre d'aide",
  description: "Recherche, demandes de location, loyer, sécurité, publication : les réponses à vos questions sur Bayt-Talib.",
};

const CATEGORIES: HelpCategory[] = [
  {
    id: "chercher",
    title: "Chercher un logement",
    icon: "home",
    faqs: [
      {
        q: "Comment fonctionne la recherche ?",
        a: "Choisissez une ville, puis affinez avec les filtres : type de logement, budget, date d'arrivée. Dans « Filtres », activez « Hôtes vérifiés uniquement » ou « Logements meublés ».",
      },
      {
        q: "Que signifie « Annonce vérifiée » ?",
        a: "Notre équipe a contrôlé l'existence du logement, l'identité de l'hôte et la conformité des photos. Une annonce sans badge est en cours d'examen : visitez toujours avant de vous engager.",
      },
      {
        q: "Puis-je visiter le logement avant de m'engager ?",
        a: "Oui. Sur la page de l'annonce, réservez l'un des créneaux de visite proposés par l'hôte. Sinon, une fois votre demande envoyée, demandez-lui une visite depuis la messagerie : il l'accepte ou la refuse. Aucun paiement n'est demandé avant la signature du bail.",
      },
      {
        q: "Quels types de logements trouve-t-on ?",
        a: "Des chambres, des studios, des appartements, des colivings et des logements chez l'habitant, partout au Maroc.",
      },
    ],
  },
  {
    id: "demandes",
    title: "Demandes de location",
    icon: "file",
    faqs: [
      {
        q: "Comment envoyer une demande ?",
        a: "Sur l'annonce, indiquez votre date d'arrivée, la durée souhaitée et, si vous le voulez, un message de présentation, puis choisissez « Envoyer une demande ». C'est gratuit et sans engagement.",
      },
      {
        q: "Que voit l'hôte de ma demande ?",
        a: "Votre nom, votre université, vos dates et votre message. Votre email et votre numéro de téléphone ne lui sont pas affichés : vous échangez par la messagerie Bayt-Talib.",
      },
      {
        q: "Comment suivre mes demandes ?",
        a: "Dans votre tableau de bord, rubrique « Mes demandes » : chaque demande affiche son statut. Vous recevez aussi un message dès que l'hôte l'accepte ou la refuse.",
      },
      {
        q: "Ma demande a été refusée : que faire ?",
        a: "Cherchez un autre logement, ou envoyez une nouvelle demande pour le même logement si vos dates ont changé.",
      },
      {
        q: "Quels documents prévoir pour signer le bail ?",
        a: "Les hôtes demandent souvent une CIN ou un passeport, une carte étudiante ou un certificat de scolarité, et les coordonnées d'un garant. Ne les envoyez qu'après avoir visité le logement.",
      },
    ],
  },
  {
    id: "loyer",
    title: "Caution et loyer",
    icon: "wallet",
    faqs: [
      {
        q: "Quelle caution un hôte peut-il demander ?",
        a: "Au Maroc, la caution correspond en général à un ou deux mois de loyer. Elle doit vous être rendue en fin de bail si le logement est restitué en bon état.",
      },
      { q: "Le loyer est-il négociable ?", a: "Cela dépend de l'hôte. La messagerie vous permet d'en discuter avant de vous engager." },
      { q: "Bayt-Talib prend-il une commission ?", a: "Non. La plateforme est gratuite pour les étudiants comme pour les hôtes." },
      {
        q: "Un hôte me demande un virement avant la visite : que faire ?",
        a: "N'envoyez jamais d'argent sans avoir visité le logement et signé un bail. Signalez-le-nous tout de suite par email ou par téléphone.",
      },
    ],
  },
  {
    id: "securite",
    title: "Sécurité et fraude",
    icon: "shield",
    faqs: [
      {
        q: "Comment éviter les arnaques ?",
        a: "Ne payez jamais avant de visiter, méfiez-vous des prix trop bas, privilégiez les annonces vérifiées et gardez vos échanges dans la messagerie Bayt-Talib.",
      },
      {
        q: "Comment signaler une annonce suspecte ?",
        a: `Écrivez-nous à ${SUPPORT.email} ou appelez le ${SUPPORT.phone} en indiquant le lien de l'annonce. Nous traitons ces signalements en priorité.`,
      },
      {
        q: "Mes données personnelles sont-elles protégées ?",
        a: "Votre email et votre numéro ne sont pas affichés sur le site : les échanges passent par la messagerie Bayt-Talib, et chaque demande n'est visible que par l'hôte du logement.",
      },
      {
        q: "Que faire en cas de litige avec un hôte ?",
        a: "Contactez notre support. Les échanges passés par la messagerie sont conservés, ce qui nous aide à vous accompagner en cas de conflit.",
      },
    ],
  },
  {
    id: "publier",
    title: "Publier une annonce",
    icon: "building",
    faqs: [
      { q: "Combien coûte la publication ?", a: "Rien : la publication est gratuite et sans commission." },
      {
        q: "Quand mon annonce reçoit-elle le badge « Vérifié » ?",
        a: "Votre annonce est visible dès sa publication. Notre équipe l'examine sous 24 à 48 h et lui attribue le badge une fois validée.",
      },
      {
        q: "Je suis locataire : puis-je proposer ma chambre ?",
        a: "Oui, pour une colocation, une sous-location ou une cession de chambre, avec l'accord écrit de votre propriétaire. Les conditions sont détaillées dans la charte des hôtes.",
      },
    ],
  },
];

export default function HelpPage() {
  return (
    <>
      <HelpCenter categories={CATEGORIES}>
        <h1 className="display-1">Centre d&apos;aide</h1>
        <p className="mx-auto mt-6 max-w-lg text-[17px] text-ink-soft">Trouvez rapidement une réponse à vos questions.</p>
      </HelpCenter>

      {/* ── Contact ───────────────────────────────────────── */}
      <section className="bg-cloud py-20 md:py-24">
        <div className="mx-auto max-w-[880px] px-5">
          <h2 className="display-2 text-center">Vous n&apos;avez pas trouvé votre réponse ?</h2>
          <p className="mt-4 text-center text-ink-soft">Notre équipe vous répond {SUPPORT.hoursLong}.</p>

          <div className="mt-12 grid gap-5 sm:grid-cols-2">
            <a href={`mailto:${SUPPORT.email}`} className="group rounded-3xl bg-white p-8 text-center transition-shadow hover:shadow-[var(--shadow-card)]">
              <span className="icon-disc mx-auto">
                <Mail className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <p className="mt-4 text-lg font-medium">Email</p>
              <p className="mt-1 text-[15px] text-ink-soft group-hover:underline group-hover:underline-offset-4">{SUPPORT.email}</p>
            </a>
            <a href={SUPPORT.phoneHref} className="group rounded-3xl bg-white p-8 text-center transition-shadow hover:shadow-[var(--shadow-card)]">
              <span className="icon-disc mx-auto">
                <Phone className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <p className="mt-4 text-lg font-medium">Téléphone</p>
              <p className="mt-1 text-[15px] text-ink-soft group-hover:underline group-hover:underline-offset-4">
                {SUPPORT.phone} · {SUPPORT.hours}
              </p>
            </a>
          </div>

          <div className="mt-6 flex items-start gap-4 rounded-3xl bg-rose-50 p-7">
            <span className="icon-disc bg-white">
              <AlertCircle className="h-[18px] w-[18px] text-danger" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-lg font-medium">Signaler une fraude</h3>
              <p className="mt-1 text-[15px] leading-relaxed text-ink-soft">
                Victime d&apos;une arnaque ou annonce suspecte ? Écrivez-nous à{" "}
                <a href={`mailto:${SUPPORT.email}`} className="link-underline text-ink">
                  {SUPPORT.email}
                </a>{" "}
                avec le lien de l&apos;annonce : nous traitons ces signalements en priorité.
              </p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
