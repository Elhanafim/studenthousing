import Link from "next/link";
import { Mail, Phone } from "lucide-react";
import { LogoMark } from "@/components/brand/Logo";
import { SUPPORT } from "@/lib/site";

const COLUMNS = [
  {
    title: "Bayt-Talib",
    links: [
      { href: "/how-it-works", label: "Comment ça marche" },
      { href: "/guarantees", label: "Nos garanties" },
      { href: "/help", label: "Centre d'aide" },
      { href: "/search", label: "Tous les logements" },
      { href: "/collecte", label: "Notre collecteur" },
    ],
  },
  {
    title: "Explorer",
    links: [
      { href: "/rooms", label: "Chambres" },
      { href: "/studios", label: "Studios" },
      { href: "/colocation", label: "Colocations" },
      { href: "/residences", label: "Résidences étudiantes" },
      { href: "/cities", label: "Villes universitaires" },
      { href: "/universities", label: "Universités et écoles" },
    ],
  },
  {
    title: "Étudiants",
    links: [
      { href: "/search", label: "Trouver un logement" },
      { href: "/dashboard/bookings", label: "Mes demandes" },
      { href: "/dashboard/favorites", label: "Mes favoris" },
      { href: "/guarantees", label: "La garantie Bayt-Talib" },
    ],
  },
  {
    title: "Propriétaires",
    links: [
      { href: "/publish", label: "Publier une annonce" },
      { href: "/hosts", label: "Espace propriétaires" },
      { href: "/legal/charte-hotes", label: "Charte des hôtes" },
    ],
  },
  {
    title: "Légal",
    links: [
      { href: "/legal/terms", label: "Conditions d'utilisation" },
      { href: "/legal/privacy", label: "Confidentialité" },
      { href: "/legal/cookies", label: "Cookies" },
      { href: "/legal/mentions-legales", label: "Mentions légales" },
    ],
  },
];

export default function Footer() {
  return (
    <footer className="bg-sand" aria-label="Pied de page">
      <div className="container-page py-16">
        <div className="grid grid-cols-2 gap-x-8 gap-y-10 md:grid-cols-3 lg:grid-cols-6">
          {COLUMNS.map((col) => (
            <div key={col.title}>
              <h2 className="mb-4 text-xs font-medium uppercase tracking-[0.08em] text-ink">{col.title}</h2>
              <ul className="space-y-3">
                {col.links.map(({ href, label }) => (
                  <li key={href + label}>
                    <Link href={href} className="text-sm text-ink hover:underline hover:underline-offset-4">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          <div className="col-span-2 md:col-span-1">
            <h2 className="mb-4 text-xs font-medium uppercase tracking-[0.08em] text-ink">Support</h2>
            <p className="mb-3 text-sm text-ink">{SUPPORT.name}</p>
            <ul className="space-y-3 text-sm">
              <li>
                <a href={`mailto:${SUPPORT.email}`} className="inline-flex items-center gap-2 hover:underline hover:underline-offset-4">
                  <Mail className="h-4 w-4 text-ink-soft" aria-hidden="true" /> {SUPPORT.email}
                </a>
              </li>
              <li>
                <a href={SUPPORT.phoneHref} className="inline-flex items-center gap-2 hover:underline hover:underline-offset-4">
                  <Phone className="h-4 w-4 text-ink-soft" aria-hidden="true" /> {SUPPORT.phone}
                </a>
              </li>
              <li className="text-ink-soft">{SUPPORT.hours}</li>
            </ul>
          </div>
        </div>

        <div className="mt-14 flex flex-col gap-4 border-t border-sand-200 pt-6 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2">
            <LogoMark className="h-6 w-6" />
            ©2026 Bayt-Talib — Tous droits réservés
          </p>
          <p className="flex items-center gap-3 text-ink-soft">
            <span>Pensé au Maroc, pour les étudiants</span>
            <span lang="ar" dir="rtl" className="font-arabic text-base text-majorelle">بيت الطالب</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
