import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { publicExternalWhere } from "@/lib/queries/externalListings";
import { PUBLIC_REVIEW } from "@/lib/queries/residences";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Logement étudiant par ville au Maroc",
  description: "Les villes universitaires des 12 régions du Maroc : annonces, résidences et établissements d'enseignement supérieur dans chaque ville.",
};

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("fr-FR")} ${n > 1 ? many : one}`;

export default async function CitiesPage() {
  const [regions, native, external, residences, universities] = await Promise.all([
    prisma.region.findMany({
      orderBy: { priority: "asc" },
      select: { id: true, slug: true, name: true, nameAr: true, cities: { orderBy: { name: "asc" }, select: { id: true, name: true, isUniversityCity: true } } },
    }),
    prisma.listing.groupBy({ by: ["city"], where: { isActive: true }, _count: true }),
    prisma.externalListing.groupBy({ by: ["cityId"], where: publicExternalWhere({}), _count: true }),
    prisma.residence.groupBy({ by: ["cityId"], where: { reviewStatus: PUBLIC_REVIEW }, _count: true }),
    prisma.university.groupBy({ by: ["cityId"], _count: true }),
  ]);
  const nativeByName = new Map(native.map((r) => [r.city, r._count]));
  const externalById = new Map(external.map((r) => [r.cityId, r._count]));
  const residencesById = new Map(residences.map((r) => [r.cityId, r._count]));
  const universitiesById = new Map(universities.map((r) => [r.cityId, r._count]));

  return (
    <>
      <section className="bg-chaouen">
        <div className="container-page py-16 text-center md:py-24">
          <p className="eyebrow mb-4">Villes universitaires</p>
          <h1 className="display-1 mx-auto max-w-[720px]">Se loger dans chaque région du Maroc</h1>
          <p className="mx-auto mt-6 max-w-xl text-[17px] leading-relaxed text-ink-soft">
            Les douze régions et leurs villes étudiantes, avec le nombre d&apos;annonces, de résidences et
            d&apos;établissements recensés dans chacune.
          </p>
        </div>
      </section>

      <section className="py-20 md:py-24">
        <div className="container-page space-y-14">
          {regions.map((region) => (
            <div key={region.id}>
              <h2 className="text-xl font-medium">
                {region.name}
                {region.nameAr && (
                  <span lang="ar" dir="rtl" className="ml-3 text-[15px] font-normal text-ink-soft">
                    {region.nameAr}
                  </span>
                )}
              </h2>
              {region.cities.length === 0 ? (
                <p className="mt-4 text-[15px] text-ink-soft">Aucune ville recensée pour l&apos;instant.</p>
              ) : (
                <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {region.cities.map((city) => {
                    const listings = (nativeByName.get(city.name) ?? 0) + (externalById.get(city.id) ?? 0);
                    const res = residencesById.get(city.id) ?? 0;
                    const unis = universitiesById.get(city.id) ?? 0;
                    return (
                      <li key={city.id}>
                        <Link href={`/search?city=${encodeURIComponent(city.name)}`} className="card-outline block px-5 py-4 transition-colors hover:border-ink">
                          <span className="block text-[17px]">{city.name}</span>
                          <span className="mt-1 block text-sm text-ink-soft">
                            {[plural(listings, "annonce", "annonces"), res ? plural(res, "résidence", "résidences") : null, unis ? plural(unis, "établissement", "établissements") : null]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="bg-sand py-20 text-center md:py-24">
        <div className="container-page">
          <h2 className="display-2">Vous cherchez près d&apos;une université ?</h2>
          <p className="mx-auto mt-4 max-w-md text-ink-soft">Retrouvez les établissements de chaque ville et les logements alentour.</p>
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <Link href="/universities" className="btn btn-primary btn-lg">
              Voir les universités
            </Link>
            <Link href="/residences" className="btn btn-outline btn-lg">
              Résidences étudiantes
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
