import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Building2 } from "lucide-react";
import { FACILITY_LABEL, GENDER_LABEL, RESIDENCE_KIND_LABEL, RESIDENCE_VERIFICATION_LABEL, STUDENT_CLASS_LABEL } from "@/lib/collector/labels";
import { formatMAD } from "@/lib/listingFormat";
import { MAX_COMPARED, findResidencesById, lowestPrice } from "@/lib/queries/residences";
import EmptyState from "@/components/shared/EmptyState";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Comparer des résidences étudiantes",
  robots: { index: false },
};

export default async function CompareResidencesPage({ searchParams }: { searchParams: Promise<{ ids?: string | string[] }> }) {
  const { ids } = await searchParams;
  const wanted = [...new Set([ids ?? []].flat().filter(Boolean))].slice(0, MAX_COMPARED);
  const found = wanted.length ? await findResidencesById(wanted) : [];
  // Keep the order the visitor chose.
  const residences = wanted.map((id) => found.find((r) => r.id === id)).filter((r): r is (typeof found)[number] => !!r);

  const rows: { label: string; cell: (r: (typeof residences)[number]) => React.ReactNode }[] = [
    { label: "Type", cell: (r) => RESIDENCE_KIND_LABEL[r.kind] },
    { label: "Ville", cell: (r) => [r.neighborhoodName, r.city?.name].filter(Boolean).join(", ") || "Non précisée" },
    { label: "Loyer", cell: (r) => (lowestPrice(r) != null ? `Dès ${formatMAD(lowestPrice(r)!)}/mois` : "Non publié") },
    { label: "Types de chambre", cell: (r) => (r.roomTypes.length ? r.roomTypes.map((t) => t.name).join(", ") : "Non publiés") },
    { label: "Accueil", cell: (r) => (r.genderPolicy === "NOT_SPECIFIED" ? "Non précisé" : GENDER_LABEL[r.genderPolicy]) },
    { label: "Public", cell: (r) => STUDENT_CLASS_LABEL[r.studentClassification] },
    { label: "Capacité", cell: (r) => (r.capacityBeds ? `${r.capacityBeds.toLocaleString("fr-FR")} lits` : "Non précisée") },
    { label: "Équipements", cell: (r) => (r.facilities.length ? r.facilities.map((f) => FACILITY_LABEL[f] ?? f).join(", ") : "Non publiés") },
    { label: "Vérification", cell: (r) => RESIDENCE_VERIFICATION_LABEL[r.verificationStatus] },
  ];

  return (
    <div className="container-page pb-20 pt-6">
      <Link href="/residences" className="mb-4 inline-flex items-center gap-2 text-[15px] font-normal hover:underline hover:underline-offset-4">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Voir toutes les résidences
      </Link>
      <h1 className="text-2xl font-light leading-snug sm:text-[26px]">Comparer les résidences</h1>

      {residences.length < 2 ? (
        <div className="mt-8">
          <EmptyState
            icon={<Building2 className="h-7 w-7" />}
            title="Choisissez au moins deux résidences"
            description={`Cochez « Comparer » sur deux à ${MAX_COMPARED} résidences de l'annuaire, puis lancez la comparaison.`}
            action={{ label: "Retour à l'annuaire", href: "/residences" }}
          />
        </div>
      ) : (
        <div className="mt-8 overflow-x-auto">
          <table className="w-full min-w-[640px] text-[15px]">
            <thead>
              <tr>
                <th scope="col" className="w-48 py-3 pr-6 text-left font-normal text-ink-soft">
                  <span className="sr-only">Critère</span>
                </th>
                {residences.map((r) => (
                  <th key={r.id} scope="col" className="py-3 pr-6 text-left align-top font-medium">
                    <Link href={`/residences/${r.slug}`} className="link-underline">
                      {r.name}
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label} className="border-t border-line-soft">
                  <th scope="row" className="py-3 pr-6 text-left align-top font-normal text-ink-soft">
                    {row.label}
                  </th>
                  {residences.map((r) => (
                    <td key={r.id} className="py-3 pr-6 align-top">
                      {row.cell(r)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-6 text-xs text-ink-soft">Un critère « non précisé » n&apos;est pas publié par l&apos;établissement.</p>
        </div>
      )}
    </div>
  );
}
