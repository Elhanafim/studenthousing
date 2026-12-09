"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Images, MapPin, Video, X } from "lucide-react";

const FALLBACK = "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&q=80&w=1200";

export default function Gallery({
  images,
  title,
  verified,
  mapAnchor,
  videoUrl,
}: {
  images: string[];
  title: string;
  verified: boolean;
  /** In-page anchor of the map section, for the "Carte" chip. */
  mapAnchor?: string;
  videoUrl?: string;
}) {
  const pics = images.length ? images : [FALLBACK];
  const [open, setOpen] = useState<number | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  const show = (i: number) => {
    returnFocus.current = document.activeElement as HTMLElement;
    setOpen(i);
  };
  const close = useCallback(() => {
    setOpen(null);
    returnFocus.current?.focus();
  }, []);
  const step = useCallback((d: 1 | -1) => setOpen((i) => (i === null ? i : (i + d + pics.length) % pics.length)), [pics.length]);

  useEffect(() => {
    if (open === null) return;
    closeRef.current?.focus();
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [open, close, step]);

  const side = pics.slice(1, 3);

  return (
    <>
      <div
        id="photos"
        className={`relative grid h-[280px] gap-2 overflow-hidden rounded-3xl sm:h-[360px] lg:h-[414px] ${side.length ? "grid-cols-1 sm:grid-cols-[1.85fr_1fr]" : "grid-cols-1"}`}
      >
        <button type="button" onClick={() => show(0)} className="relative h-full w-full bg-cloud" aria-label="Agrandir la photo principale">
          <Image src={pics[0]} alt={title} fill priority sizes="(max-width: 1024px) 100vw, 60vw" className="object-cover" />
        </button>
        {side.length > 0 && (
          <div className={`hidden gap-2 sm:grid ${side.length > 1 ? "grid-rows-2" : "grid-rows-1"}`}>
            {side.map((src, i) => (
              <button key={src + i} type="button" onClick={() => show(i + 1)} className="relative h-full w-full bg-cloud" aria-label={`Agrandir la photo ${i + 2}`}>
                <Image src={src} alt="" fill sizes="25vw" className="object-cover" />
              </button>
            ))}
          </div>
        )}
        {verified && <span className="tag tag-white pointer-events-none absolute left-4 top-4">Vérifié</span>}
        <button
          type="button"
          onClick={() => show(0)}
          className="absolute bottom-4 right-4 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-[15px] font-normal shadow-[var(--shadow-pill)] hover:bg-cloud"
        >
          <Images className="h-4 w-4" aria-hidden="true" /> Voir les {pics.length} photos
        </button>
      </div>

      <div className="mt-4 flex flex-wrap gap-2 px-1 sm:px-6">
        <button type="button" onClick={() => show(0)} className="chip border-ink">
          <Images className="h-4 w-4" aria-hidden="true" /> Photos
        </button>
        {mapAnchor && (
          <a href={mapAnchor} className="chip border-ink">
            <MapPin className="h-4 w-4" aria-hidden="true" /> Carte
          </a>
        )}
        {videoUrl && (
          <a href={videoUrl} target="_blank" rel="noopener noreferrer" className="chip border-ink">
            <Video className="h-4 w-4" aria-hidden="true" /> Vidéo
          </a>
        )}
      </div>

      {open !== null && (
        <div role="dialog" aria-modal="true" aria-label={`Photos — ${title}`} className="fixed inset-0 z-[1200] flex flex-col bg-black/95 text-white">
          <div className="flex items-center justify-between px-5 py-4">
            <span className="text-sm">
              {open + 1} / {pics.length}
            </span>
            <button ref={closeRef} type="button" onClick={close} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/10" aria-label="Fermer">
              <X className="h-6 w-6" aria-hidden="true" />
            </button>
          </div>
          <div className="relative flex-1">
            <Image src={pics[open]} alt={`${title} — photo ${open + 1}`} fill sizes="100vw" className="object-contain" />
          </div>
          {pics.length > 1 && (
            <div className="flex items-center justify-center gap-4 py-5">
              <button type="button" onClick={() => step(-1)} aria-label="Photo précédente" className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10 hover:bg-white/20">
                <ArrowLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <button type="button" onClick={() => step(1)} aria-label="Photo suivante" className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10 hover:bg-white/20">
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
