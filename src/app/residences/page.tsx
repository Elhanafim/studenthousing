import type { Metadata } from "next";
import Link from "next/link";
import { Building2 } from "lucide-react";
import type { GenderPolicy, ResidenceKind, RoomKind } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { REGIONS } from "@/lib/collector/geo/morocco";
import { FACILITY_LABEL, GENDER_LABEL, RESIDENCE_KIND_LABEL, ROOM_KIND_LABEL } from "@/lib/collector/labels";
import { EXPLICIT_GENDER, MAX_COMPARED, RESIDENCE_PAGE_SIZE, findResidences, residenceFacilities } from "@/lib/queries/residences";
import ResidenceCard, { COMPARE_FORM_ID } from "@/components/residences/ResidenceCard";
import EmptyState from "@/components/shared/EmptyState";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Résidences étudiantes et cités universitaires au Maroc",
  description: "Annuaire des résidences étudiantes privées, cités universitaires, foyers et internats au Maroc : ville, tarifs publiés, équipements et règles d'accueil.",
};

type Params = {
  q?: string;
  region?: string;
  city?: string;
  kind?: string;
  roomKind?: string;
  maxPrice?: string;
  gender?: string;
  facility?: string | string[];
  verified?: string;
  available?: string;
  page?: string;
};

const pick = <T extends string>(value: string | undefined, allowed: readonly T[]): T | undefined =>
  value && (allowed as readonly string[]).includes(value) ? (value as T) : undefined;

export default async function ResidencesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const kind = pick(params.kind, Object.keys(RESIDENCE_KIND_LABEL) as ResidenceKind[]);
  const roomKind = pick(params.roomKind, Object.keys(ROOM_KIND_LABEL) as RoomKind[]);
  const gender = pick(params.gender, EXPLICIT_GENDER as GenderPolicy[]);
  const maxPrice = params.maxPrice && Number(params.maxPrice) > 0 ? Number(params.maxPrice) : undefined;
  const facilities = [params.facility ?? []].flat().filter(Boolean);
  const page = Math.max(1, Math.floor(Number(params.page) || 1));

  const [{ rows, total }, cities, knownFacilities] = await Promise.all([
    findResidences({
      q: params.q?.trim() || undefined,
      region: params.region || undefined,
      city: params.city || undefined,
      kind,
      roomKind,
      maxPrice,
      gender,
      facilities,
      verified: params.verified === "true",
      available: params.available === "true",
      page,
    }),
    prisma.city.findMany({ select: { slug: true, name: true }, orderBy: { name: "asc" } }),
    residenceFacilities(),
  ]);

  const pageHref = (p: number) => {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      for (const one of [v ?? []].flat()) if (one && k !== "page") next.append(k, one);
    }
    if (p > 1) next.set("page", String(p));
    return `/residences${next.size ? `?${next}` : ""}`;
  };
  const pages = Math.ceil(total / RESIDENCE_PAGE_SIZE);

  return (
    <>
      <section className="bg-chaouen">
        <div className="container-page py-10 md:py-12">
          <p className="eyebrow mb-3">Résidences étudiantes</p>
          <h1 className="display-2 max-w-[720px]">Résidences, cités universitaires et foyers au Maroc</h1>
          <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-ink-soft">
            Ce que chaque établissement publie : ville, chambres, tarifs, équipements et règles d&apos;accueil. Un critère
            non publié reste « non précisé ».
          </p>
        </div>
      </section>

      <div className="container-page py-10 md:py-12">
        <div className="grid gap-8 lg:grid-cols-[280px_minmax(0,1fr)]">
          <aside>
            <form method="get" action="/residences" className="card-outline space-y-5 p-6" aria-label="Filtrer les résidences">
              <div>
                <label htmlFor="res-q" className="field-label">Nom ou quartier</label>
                <input id="res-q" name="q" type="search" defaultValue={params.q ?? ""} placeholder="Souissi, Agdal…" className="field" />
              </div>
              <div>
                <label htmlFor="res-region" className="field-label">Région</label>
                <select id="res-region" name="region" defaultValue={params.region ?? ""} className="field">
                  <option value="">Toutes les régions</option>
                  {REGIONS.map((r) => (
                    <option key={r.slug} value={r.slug}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="res-city" className="field-label">Ville</label>
                <select id="res-city" name="city" defaultValue={params.city ?? ""} className="field">
                  <option value="">Toutes les villes</option>
                  {cities.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="res-kind" className="field-label">Type d&apos;établissement</label>
                <select id="res-kind" name="kind" defaultValue={kind ?? ""} className="field">
                  <option value="">Tous les types</option>
                  {Object.entries(RESIDENCE_KIND_LABEL).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="res-room" className="field-label">Type de chambre</label>
                <select id="res-room" name="roomKind" defaultValue={roomKind ?? ""} className="field">
                  <option value="">Tous</option>
                  {Object.entries(ROOM_KIND_LABEL).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="res-price" className="field-label">Loyer maximum (MAD/mois)</label>
                <input id="res-price" name="maxPrice" type="number" min={0} step={100} inputMode="numeric" defaultValue={params.maxPrice ?? ""} placeholder="2 500" className="field" />
              </div>
              <div>
                <label htmlFor="res-gender" className="field-label">Accueil</label>
                <select id="res-gender" name="gender" defaultValue={gender ?? ""} className="field">
                  <option value="">Indifférent</option>
                  {EXPLICIT_GENDER.map((g) => (
                    <option key={g} value={g}>
                      {GENDER_LABEL[g]}
                    </option>
                  ))}
                </select>
                <p className="mt-2 text-xs text-ink-soft">Seules les résidences qui l&apos;annoncent clairement apparaissent.</p>
              </div>
              {knownFacilities.length > 0 && (
                <fieldset>
                  <legend className="field-label">Équipements</legend>
                  <div className="space-y-2">
                    {knownFacilities.map((f) => (
                      <label key={f} className="flex cursor-pointer items-center gap-3 text-[15px]">
                        <input type="checkbox" name="facility" value={f} defaultChecked={facilities.includes(f)} className="h-5 w-5 shrink-0 accent-terracotta" />
                        {FACILITY_LABEL[f] ?? f}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              <div className="space-y-2">
                <label className="flex cursor-pointer items-center gap-3 text-[15px]">
                  <input type="checkbox" name="verified" value="true" defaultChecked={params.verified === "true"} className="h-5 w-5 shrink-0 accent-terracotta" />
                  Vérifiées uniquement
                </label>
                <label className="flex cursor-pointer items-center gap-3 text-[15px]">
                  <input type="checkbox" name="available" value="true" defaultChecked={params.available === "true"} className="h-5 w-5 shrink-0 accent-terracotta" />
                  Places annoncées disponibles
                </label>
              </div>
              <div className="flex items-center justify-between border-t border-line-soft pt-4">
                <Link href="/residences" className="text-sm underline underline-offset-4">
                  Effacer
                </Link>
                <button type="submit" className="btn btn-dark py-2.5">
                  Appliquer
                </button>
              </div>
            </form>
          </aside>

          <div className="min-w-0">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
              <p className="text-[15px]">
                <strong>{total.toLocaleString("fr-FR")}</strong> résidence{total > 1 ? "s" : ""}
              </p>
              {rows.length > 1 && (
                <form id={COMPARE_FORM_ID} method="get" action="/residences/compare">
                  <button type="submit" className="btn btn-primary">
                    Comparer la sélection
                  </button>
                </form>
              )}
            </div>
            {rows.length > 1 && (
              <p className="mb-6 text-sm text-ink-soft">Cochez jusqu&apos;à {MAX_COMPARED} résidences pour les comparer côte à côte.</p>
            )}

            {rows.length === 0 ? (
              <EmptyState
                icon={<Building2 className="h-7 w-7" />}
                title="Aucune résidence ne correspond"
                description="Retirez un filtre ou choisissez une autre ville : l'annuaire s'enrichit à chaque collecte."
                action={{ label: "Voir toutes les résidences", href: "/residences" }}
              />
            ) : (
              <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {rows.map((r) => (
                  <ResidenceCard key={r.id} residence={r} />
                ))}
              </div>
            )}

            {pages > 1 && (
              <nav aria-label="Pagination" className="mt-12 flex items-center justify-center gap-3">
                {page > 1 && (
                  <Link href={pageHref(page - 1)} className="btn btn-outline">
                    Page précédente
                  </Link>
                )}
                <span className="text-sm text-ink-soft">
                  Page {page} sur {pages}
                </span>
                {page < pages && (
                  <Link href={pageHref(page + 1)} className="btn btn-outline">
                    Page suivante
                  </Link>
                )}
              </nav>
            )}

            <p className="mt-12 text-xs text-ink-soft">
              Données issues de l&apos;annuaire de l&apos;ONOUSC, des sites des établissements et d&apos;OpenStreetMap
              (© les contributeurs d&apos;OpenStreetMap, licence ODbL). <Link href="/collecte" className="link-underline">Comment cet annuaire est constitué</Link>
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
