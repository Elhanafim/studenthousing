"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";

export type CityCard = { city: string; image: string; universities: readonly string[]; count: number };

export default function CityCarousel({ cities }: { cities: CityCard[] }) {
  const track = useRef<HTMLDivElement>(null);

  const scroll = (dir: 1 | -1) => {
    const el = track.current;
    if (!el) return;
    el.scrollBy({ left: dir * (el.clientWidth * 0.8), behavior: "smooth" });
  };

  return (
    <div className="relative">
      <div ref={track} className="no-scrollbar -mx-5 flex snap-x snap-mandatory gap-5 overflow-x-auto px-5 pb-2 lg:mx-0 lg:px-0">
        {cities.map(({ city, image, universities, count }) => (
          <article key={city} className="card-outline relative w-[260px] shrink-0 snap-start overflow-hidden p-3 sm:w-[300px]">
            <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-cloud">
              <Image src={image} alt={`Vue de ${city}`} fill sizes="300px" className="object-cover" />
            </div>
            <div className="px-2 pb-3 pt-5 text-center">
              <h3 className="font-display text-[26px] font-light leading-[34px]">
                <Link href={`/search?city=${encodeURIComponent(city)}`} className="after:absolute after:inset-0 after:content-['']">
                  {city}
                </Link>
              </h3>
              <p className="mt-1 text-sm uppercase tracking-[0.04em] text-ink-soft">
                {count > 0 ? `${count.toLocaleString("fr-FR")} logement${count > 1 ? "s" : ""}` : "Bientôt disponible"}
              </p>
              <p className="mt-1 truncate text-sm font-normal text-ink underline underline-offset-4">
                {universities.slice(0, 2).join(" · ")}
              </p>
            </div>
          </article>
        ))}
      </div>

      <div className="mt-6 flex justify-center gap-3">
        <button type="button" onClick={() => scroll(-1)} aria-label="Villes précédentes" className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-white hover:border-ink">
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <button type="button" onClick={() => scroll(1)} aria-label="Villes suivantes" className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-white hover:border-ink">
          <ArrowRight className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
