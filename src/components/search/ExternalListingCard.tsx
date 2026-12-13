import Image from "next/image";
import { ExternalLink } from "lucide-react";
import { AVAILABILITY_LABEL } from "@/lib/collector/labels";
import { FRESHNESS_LABELS, freshnessBucket, freshnessReason } from "@/lib/collector/freshness";
import { TYPE_LABELS, formatMAD } from "@/lib/listingFormat";
import type { ExternalCardRow } from "@/lib/queries/externalListings";

const fmt = (d: Date) => d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Casablanca" });

/**
 * An ad published on another website, as an administrator published it: title, facts
 * and a link to the original. A photo appears only on a full listing whose photo reuse
 * is authorised (served by /api/media/listing-images, which checks it again).
 */
export default function ExternalListingCard({ listing }: { listing: ExternalCardRow }) {
  const source = listing.source.name;
  const type = listing.type ? TYPE_LABELS[listing.type] : listing.isColocation ? "Colocation" : "Logement";
  const freshness = FRESHNESS_LABELS[freshnessBucket(listing.publishedAt)];
  const city = listing.city?.name ?? listing.cityName;
  const place = [listing.neighborhood?.name ?? listing.neighborhoodName, city].filter(Boolean).join(", ");
  const available = listing.availabilityStatus === "AVAILABLE" || listing.availabilityStatus === "PROBABLY_AVAILABLE";
  const availabilityWhy =
    listing.availabilityReason ??
    (listing.lastVerifiedAt ? `Annonce contrôlée sur ${source} le ${fmt(listing.lastVerifiedAt)}.` : `Pas encore contrôlée sur ${source}.`);

  const photo = listing.publicationMode === "FULL_LISTING" ? listing.images[0] : undefined;

  return (
    <article className="group card-outline relative flex flex-col p-5">
      {photo && (
        <div className="relative mb-4 aspect-[4/3] overflow-hidden rounded-2xl bg-cloud">
          <Image src={`/api/media/listing-images/${photo.id}?size=thumb`} alt="" fill unoptimized sizes="(min-width: 768px) 33vw, 100vw" className="object-cover" />
        </div>
      )}
      <p className="flex flex-wrap items-center gap-x-1.5 text-xs font-normal uppercase tracking-[0.02em] text-ink">
        <span>{type}</span>
        <span aria-hidden="true">·</span>
        <span>{freshness}</span>
      </p>

      <h3 className="mt-1.5 text-base leading-snug text-ink">
        <a
          href={listing.canonicalUrl}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="line-clamp-2 after:absolute after:inset-0 after:content-[''] focus-visible:outline-none group-focus-within:underline"
        >
          {listing.title}
          <span className="sr-only"> (sur {source}, nouvel onglet)</span>
        </a>
      </h3>
      {place && <p className="mt-0.5 truncate text-sm text-ink-soft">{place}</p>}

      <p className="mt-1.5 text-[15px]">
        {listing.priceMonthly != null ? (
          <>
            <span className="font-medium">{formatMAD(listing.priceMonthly)}</span>
            <span className="text-ink-soft">/mois</span>
          </>
        ) : (
          <span className="text-ink-soft">Loyer non indiqué</span>
        )}
      </p>

      <div className="mt-2.5 flex flex-wrap gap-2">
        <span className="tag tag-cloud">Annonce externe</span>
        <span className={`tag ${available ? "tag-mint" : "tag-cloud"}`}>{AVAILABILITY_LABEL[listing.availabilityStatus]}</span>
        {listing.furnished && <span className="tag tag-cloud">Meublé</span>}
      </div>

      <details className="relative z-10 mt-3 text-xs text-ink-soft">
        <summary className="cursor-pointer list-none underline underline-offset-2 [&::-webkit-details-marker]:hidden">
          D&apos;où viennent ces indications ?
        </summary>
        <p className="mt-2 leading-relaxed">{freshnessReason({ ...listing, sourceName: source })}</p>
        <p className="mt-1 leading-relaxed">{availabilityWhy}</p>
      </details>

      <p className="mt-auto flex items-center gap-1.5 pt-4 text-xs text-ink-soft">
        <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Sur {source} · non vérifiée par Bayt-Talib
      </p>
    </article>
  );
}
