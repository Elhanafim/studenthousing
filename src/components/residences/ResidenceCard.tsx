import Link from "next/link";
import { GENDER_LABEL, RESIDENCE_KIND_LABEL } from "@/lib/collector/labels";
import { formatMAD } from "@/lib/listingFormat";
import { lowestPrice, type ResidenceCardRow } from "@/lib/queries/residences";

export const COMPARE_FORM_ID = "compare-residences";

/** `compare`: the "Comparer" box, tied to the comparison form of /residences (off elsewhere). */
export default function ResidenceCard({ residence, compare = true }: { residence: ResidenceCardRow; compare?: boolean }) {
  const price = lowestPrice(residence);
  const verified = residence.verificationStatus === "ADMIN_VERIFIED" || residence.verificationStatus === "PROVIDER_CONFIRMED";
  const place = [residence.neighborhoodName, residence.city?.name].filter(Boolean).join(", ");

  return (
    <article className="group card-outline relative flex flex-col p-6">
      <p className="flex flex-wrap items-center gap-x-1.5 text-xs font-normal uppercase tracking-[0.02em] text-ink">
        <span>{RESIDENCE_KIND_LABEL[residence.kind]}</span>
        {residence.capacityBeds && (
          <>
            <span aria-hidden="true">·</span>
            <span>{residence.capacityBeds.toLocaleString("fr-FR")} lits</span>
          </>
        )}
      </p>

      <h3 className="mt-1.5 text-lg font-medium leading-snug">
        <Link
          href={`/residences/${residence.slug}`}
          className="line-clamp-2 after:absolute after:inset-0 after:content-[''] focus-visible:outline-none group-focus-within:underline"
        >
          {residence.name}
        </Link>
      </h3>
      {residence.nameAr && residence.nameAr !== residence.name && (
        <p lang="ar" dir="rtl" className="mt-0.5 truncate text-sm text-ink-soft">
          {residence.nameAr}
        </p>
      )}
      {place && <p className="mt-0.5 truncate text-sm text-ink-soft">{place}</p>}

      <p className="mt-1.5 text-[15px]">
        {price != null ? (
          <>
            <span className="text-ink-soft">Dès </span>
            <span className="font-medium">{formatMAD(price)}</span>
            <span className="text-ink-soft">/mois</span>
          </>
        ) : (
          <span className="text-ink-soft">Tarifs non publiés</span>
        )}
      </p>

      <div className="mt-2.5 flex flex-wrap gap-2">
        {residence.genderPolicy !== "NOT_SPECIFIED" && <span className="tag tag-sky">{GENDER_LABEL[residence.genderPolicy]}</span>}
        {verified && <span className="tag tag-mint">Vérifiée</span>}
        {residence.studentClassification === "NOT_CONFIRMED" && <span className="tag tag-cloud">Public non confirmé</span>}
      </div>

      {compare && (
        <label className="relative z-10 mt-auto inline-flex cursor-pointer items-center gap-2 pt-4 text-sm">
          <input type="checkbox" name="ids" value={residence.id} form={COMPARE_FORM_ID} className="h-5 w-5 shrink-0 accent-terracotta" />
          Comparer
        </label>
      )}
    </article>
  );
}
