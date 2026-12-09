"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowLeft, ArrowRight, Heart, Star } from "lucide-react";
import { toggleFavorite } from "@/lib/actions/favorites";
import {
  LISTING_TYPE_LABELS,
  TYPE_LABELS,
  availabilityLabel,
  averageRating,
  formatMAD,
} from "@/lib/listingFormat";

export type ListingCardData = {
  id: string;
  title: string;
  type: string;
  listingType?: string | null;
  city: string;
  neighborhood?: string | null;
  price: number;
  isVerified: boolean;
  isFurnished?: boolean;
  isStudentHost?: boolean;
  availableFrom?: Date | string | null;
  images: { url: string }[];
  reviews?: { rating: number }[];
};

const PLACEHOLDER = "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&q=70&w=800";

export default function ListingCard({
  listing,
  favorited = false,
  signedIn = false,
  active = false,
  onHover,
  priority = false,
}: {
  listing: ListingCardData;
  favorited?: boolean;
  signedIn?: boolean;
  active?: boolean;
  onHover?: (id: string | null) => void;
  priority?: boolean;
}) {
  const router = useRouter();
  const images = listing.images.length > 0 ? listing.images : [{ url: PLACEHOLDER }];
  const [index, setIndex] = useState(0);
  const [isFav, setIsFav] = useState(favorited);
  const [pending, startTransition] = useTransition();

  const rating = averageRating(listing.reviews);
  const kind = listing.listingType ? LISTING_TYPE_LABELS[listing.listingType] : "";
  const place = [listing.neighborhood, listing.city].filter(Boolean).join(", ");

  const step = (dir: 1 | -1) => setIndex((i) => (i + dir + images.length) % images.length);

  const onFavorite = () => {
    if (!signedIn) {
      router.push(`/auth/signin?callbackUrl=${encodeURIComponent(window.location.pathname + window.location.search)}`);
      return;
    }
    const next = !isFav;
    setIsFav(next);
    startTransition(async () => {
      const res = await toggleFavorite(listing.id);
      if (res.error) setIsFav(!next);
    });
  };

  return (
    <article
      className="group relative"
      onMouseEnter={() => onHover?.(listing.id)}
      onMouseLeave={() => onHover?.(null)}
    >
      <div
        className={`relative aspect-[4/3] overflow-hidden rounded-2xl bg-cloud transition-shadow ${
          active ? "ring-2 ring-majorelle ring-offset-2" : ""
        }`}
      >
        <Image
          src={images[index].url}
          alt={`${listing.title} — photo ${index + 1}`}
          fill
          priority={priority}
          sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 33vw"
          className="object-cover transition-transform duration-500 group-hover:scale-[1.02]"
        />

        {listing.isVerified && <span className="tag tag-white absolute left-3 top-3 z-10">Vérifié</span>}

        <button
          type="button"
          onClick={onFavorite}
          disabled={pending}
          aria-pressed={isFav}
          aria-label={isFav ? "Retirer des favoris" : "Ajouter aux favoris"}
          className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white/95 shadow-[var(--shadow-pill)] transition-transform hover:scale-105"
        >
          <Heart className={`h-[18px] w-[18px] ${isFav ? "fill-terracotta text-terracotta" : "text-ink"}`} aria-hidden="true" />
        </button>

        {images.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => step(-1)}
              aria-label="Photo précédente"
              className="absolute left-3 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 shadow-[var(--shadow-pill)] opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => step(1)}
              aria-label="Photo suivante"
              className="absolute right-3 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 shadow-[var(--shadow-pill)] opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
            >
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="absolute bottom-3 right-3 z-10 rounded-full bg-black/55 px-2 py-0.5 text-xs text-white">
              {index + 1}/{images.length}
            </span>
          </>
        )}
      </div>

      <div className="pt-3">
        <p className="flex flex-wrap items-center gap-x-1.5 text-xs font-normal uppercase tracking-[0.02em] text-ink">
          <span>{TYPE_LABELS[listing.type] ?? listing.type}</span>
          <span aria-hidden="true">·</span>
          <span>{availabilityLabel(listing.availableFrom)}</span>
          {rating && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 normal-case">
                <Star className="h-3.5 w-3.5 fill-ink" aria-hidden="true" />
                {rating.value.toLocaleString("fr-FR")}{" "}
                <span className="underline underline-offset-2">({rating.count})</span>
              </span>
            </>
          )}
        </p>

        <h3 className="mt-1.5 text-base leading-snug text-ink">
          <Link
            href={`/listings/${listing.id}`}
            className="line-clamp-2 after:absolute after:inset-0 after:content-[''] focus-visible:outline-none group-focus-within:underline"
          >
            {listing.title}
          </Link>
        </h3>
        {place && <p className="mt-0.5 truncate text-sm text-ink-soft">{place}</p>}

        <p className="mt-1.5 text-[15px]">
          <span className="font-medium">{formatMAD(listing.price)}</span>
          <span className="text-ink-soft">/mois</span>
        </p>

        {(kind || listing.isFurnished || listing.isStudentHost) && (
          <div className="mt-2.5 flex flex-wrap gap-2">
            {kind && <span className="tag tag-rose">{kind}</span>}
            {listing.isFurnished && <span className="tag tag-cloud">Meublé</span>}
            {listing.isStudentHost && <span className="tag tag-sky">Hôte étudiant</span>}
          </div>
        )}
      </div>
    </article>
  );
}
