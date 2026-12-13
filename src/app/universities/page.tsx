import type { Metadata } from "next";
import Link from "next/link";
import { Globe } from "lucide-react";
import type { UniversityKind } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Universités et écoles du Maroc : se loger à proximité",
  description: "Les universités et établissements d'enseignement supérieur du Maroc, ville par ville, avec les logements étudiants à proximité.",
};

const KIND: Record<UniversityKind, string | null> = {
  PUBLIC: "Public",
  PRIVATE: "Privé",
  PUBLIC_PRIVATE_PARTNERSHIP: "Partenariat public-privé",
  UNKNOWN: null,
};

export default async function UniversitiesPage() {
  const regions = await prisma.region.findMany({
    orderBy: { priority: "asc" },
    select: {
      id: true,
      name: true,
      cities: {
        orderBy: { name: "asc" },
        where: { universities: { some: {} } },
        select: {
          id: true,
          name: true,
          universities: { orderBy: { name: "asc" }, select: { id: true, name: true, nameAr: true, shortName: true, kind: true, website: true } },
        },
      },
    },
  });
  const total = regions.reduce((n, r) => n + r.cities.reduce((m, c) => m + c.universities.length, 0), 0);

  return (
    <>
      <section className="bg-chaouen">
        <div className="container-page py-16 text-center md:py-24">
          <p className="eyebrow mb-4">Universités et écoles</p>
          <h1 className="display-1 mx-auto max-w-[720px]">Trouver un logement près de votre établissement</h1>
          <p className="mx-auto mt-6 max-w-xl text-[17px] leading-relaxed text-ink-soft">
            {total.toLocaleString("fr-FR")} établissements d&apos;enseignement supérieur recensés, classés par région et par
            ville.
          </p>
        </div>
      </section>

      <section className="py-20 md:py-24">
        <div className="container-page space-y-14">
          {regions
            .filter((r) => r.cities.length > 0)
            .map((region) => (
              <div key={region.id}>
                <h2 className="text-xl font-medium">{region.name}</h2>
                <div className="mt-5 grid gap-6 lg:grid-cols-2">
                  {region.cities.map((city) => (
                    <div key={city.id} className="card-outline p-6">
                      <div className="flex flex-wrap items-baseline justify-between gap-3">
                        <h3 className="text-lg font-medium">{city.name}</h3>
                        <Link href={`/search?city=${encodeURIComponent(city.name)}`} className="link-underline text-sm">
                          Logements à {city.name}
                        </Link>
                      </div>
                      <ul className="mt-4 divide-y divide-line-soft text-[15px]">
                        {city.universities.map((u) => (
                          <li key={u.id} className="flex items-start justify-between gap-4 py-2.5">
                            <span>
                              {u.name}
                              {u.shortName && u.shortName !== u.name && <span className="text-ink-soft"> ({u.shortName})</span>}
                              {KIND[u.kind] && <span className="block text-xs text-ink-soft">{KIND[u.kind]}</span>}
                            </span>
                            {u.website && (
                              <a
                                href={u.website}
                                target="_blank"
                                rel="noopener noreferrer nofollow"
                                className="mt-0.5 shrink-0 rounded-full p-1 hover:bg-cloud"
                                aria-label={`Site de ${u.name} (nouvel onglet)`}
                              >
                                <Globe className="h-4 w-4" aria-hidden="true" />
                              </a>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          <p className="text-xs text-ink-soft">
            Liste établie à partir de Wikidata (domaine public, CC0) et d&apos;OpenStreetMap (© les contributeurs
            d&apos;OpenStreetMap, ODbL). Un établissement manque ? Écrivez-nous depuis le{" "}
            <Link href="/help" className="link-underline">
              centre d&apos;aide
            </Link>
            .
          </p>
        </div>
      </section>
    </>
  );
}
