"use client";

import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { BadgeCheck, Building, ChevronDown, Gem, List, Map as MapIcon, Search, ShieldCheck, X } from "lucide-react";
import ListingCard, { type ListingCardData } from "@/components/listings/ListingCard";
import EmptyState from "@/components/shared/EmptyState";
import type { CityBubble, MapPoint } from "./SearchMap";

const SearchMap = dynamic(() => import("./SearchMap"), {
  ssr: false,
  loading: () => <div className="skeleton h-full w-full rounded-none" />,
});

const SORTS = [
  { value: "", label: "Plus récents" },
  { value: "price_asc", label: "Prix croissant" },
  { value: "price_desc", label: "Prix décroissant" },
  { value: "verified", label: "Vérifiées récemment" },
  { value: "complete", label: "Plus complètes" },
];

function KeywordSearch({ className = "" }: { className?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  return (
    <form
      role="search"
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const next = new URLSearchParams(params.toString());
        if (q.trim()) next.set("q", q.trim());
        else next.delete("q");
        router.push(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false });
      }}
    >
      <label className="flex h-12 items-center gap-3 rounded-lg border border-line-soft bg-white px-4 shadow-[var(--shadow-pill)]">
        <Search className="h-5 w-5 shrink-0" aria-hidden="true" />
        <span className="sr-only">Rechercher un quartier ou un mot-clé</span>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Rechercher un quartier ou un mot-clé…"
          className="min-w-0 flex-1 bg-transparent text-[15px] font-normal placeholder:text-ink-soft focus:outline-none"
        />
      </label>
    </form>
  );
}

export default function SearchResults({
  listings,
  favoriteIds,
  signedIn,
  heading,
  points,
  cities,
  unplacedCount,
  total,
  showNative = true,
  residenceSection = null,
  externalSection = null,
  resetHref = "/search",
}: {
  listings: ListingCardData[];
  favoriteIds: string[];
  signedIn: boolean;
  heading: React.ReactNode;
  points: MapPoint[];
  cities: CityBubble[];
  unplacedCount: number;
  total: number;
  /** False when the visitor asked for ads from other websites only. */
  showNative?: boolean;
  /** Student residences from the /residences directory, rendered on the server. */
  residenceSection?: React.ReactNode;
  /** Ads found on other websites, rendered on the server. */
  externalSection?: React.ReactNode;
  /** Where "see all" leads: the page itself, without its filters. */
  resetHref?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [, startTransition] = useTransition();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [showTrust, setShowTrust] = useState(true);
  const [mobileMap, setMobileMap] = useState(false);
  const favs = new Set(favoriteIds);
  const sort = params.get("sort") ?? "";

  const setSort = (value: string) => {
    const next = new URLSearchParams(params.toString());
    next.delete("xpage");
    if (value) next.set("sort", value);
    else next.delete("sort");
    startTransition(() => router.push(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false }));
  };

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_40%] xl:grid-cols-[minmax(0,1fr)_38%]">
      {/* ── Results column ─────────────────────── */}
      <div className={`@container px-5 pb-24 pt-4 lg:px-6 ${mobileMap ? "hidden lg:block" : ""}`}>
        {showTrust && (
          <div className="mb-6 flex items-center gap-x-8 gap-y-2 rounded-xl bg-chaouen px-5 py-4 text-[15px]">
            <div className="flex flex-1 flex-wrap items-center gap-x-8 gap-y-2">
              <span className="inline-flex items-center gap-3"><BadgeCheck className="h-5 w-5" aria-hidden="true" />Badge « Vérifié » après contrôle</span>
              <span className="inline-flex items-center gap-3"><ShieldCheck className="h-5 w-5" aria-hidden="true" />Rien à payer avant le bail</span>
              <span className="inline-flex items-center gap-3"><Gem className="h-5 w-5" aria-hidden="true" />0 % de commission</span>
            </div>
            <button type="button" onClick={() => setShowTrust(false)} aria-label="Masquer ce bandeau" className="rounded-full p-1 hover:bg-white/60">
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        )}

        <KeywordSearch className="mb-5 lg:hidden" />

        <div className="mb-5 flex items-center justify-between gap-4">
          <h1 className="text-xs leading-5 text-ink">{heading}</h1>
          <label className="relative inline-flex shrink-0 items-center gap-1 text-[13px] font-medium">
            <span className="sr-only">Trier par</span>
            <select value={sort} onChange={(e) => setSort(e.target.value)} className="cursor-pointer appearance-none bg-transparent pr-6 focus:outline-none">
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-0 h-4 w-4" aria-hidden="true" />
          </label>
        </div>

        {!showNative && !externalSection ? (
          <EmptyState
            icon={<Building className="h-7 w-7" />}
            title="Aucune annonce externe ne correspond"
            description="Élargissez votre budget, changez de ville ou retirez un filtre pour voir plus d'annonces."
            action={{ label: "Voir tous les logements", href: resetHref }}
          />
        ) : !showNative ? null : listings.length === 0 ? (
          externalSection || residenceSection ? null : (
            <EmptyState
              icon={<Building className="h-7 w-7" />}
              title="Aucun logement ne correspond"
              description="Élargissez votre budget, changez de ville ou retirez un filtre pour voir plus d'annonces."
              action={{ label: "Voir tous les logements", href: resetHref }}
            />
          )
        ) : (
          <div className="grid gap-x-6 gap-y-10 @lg:grid-cols-2 @3xl:grid-cols-3">
            {listings.map((l, i) => (
              <ListingCard
                key={l.id}
                listing={l}
                favorited={favs.has(l.id)}
                signedIn={signedIn}
                active={activeId === l.id}
                onHover={setActiveId}
                priority={i < 3}
              />
            ))}
          </div>
        )}
        {total > listings.length && (
          <p className="mt-12 text-center text-[15px] text-ink-soft">
            Voici les {listings.length} premières annonces sur {total.toLocaleString("fr-FR")}. Précisez la ville, le budget ou
            le type pour affiner les résultats.
          </p>
        )}
        {residenceSection && (
          <div className={showNative && listings.length > 0 ? "mt-16 border-t border-line-soft pt-10" : ""}>{residenceSection}</div>
        )}
        {externalSection && (
          <div className={(showNative && listings.length > 0) || residenceSection ? "mt-16 border-t border-line-soft pt-10" : ""}>{externalSection}</div>
        )}
      </div>

      {/* ── Map column ─────────────────────────── */}
      <div
        className={`${mobileMap ? "fixed inset-x-0 bottom-0 top-[140px] z-20" : "hidden"} isolate lg:sticky lg:top-[140px] lg:block lg:h-[calc(100vh-140px)]`}
      >
        <SearchMap points={points} cities={cities} activeId={activeId} />
        <KeywordSearch className="absolute left-4 right-4 top-4 z-[500] hidden lg:block" />
        {(points.length > 0 || cities.length > 0) && (
          <p className="absolute bottom-4 right-4 z-[500] max-w-[280px] rounded-xl bg-white/95 px-3 py-2 text-xs text-ink-soft shadow-[var(--shadow-pill)]">
            Emplacements des annonces approximatifs : l&apos;hôte vous donne l&apos;adresse exacte.
            {unplacedCount > 0 &&
              points.length > 0 &&
              ` ${unplacedCount} logement${unplacedCount > 1 ? "s" : ""} sans position, regroupé${unplacedCount > 1 ? "s" : ""} par ville.`}
          </p>
        )}
      </div>

      <button
        type="button"
        onClick={() => setMobileMap((v) => !v)}
        className="btn btn-dark fixed bottom-6 left-1/2 z-30 -translate-x-1/2 rounded-full px-5 shadow-[var(--shadow-card)] lg:hidden"
      >
        {mobileMap ? <List className="h-4 w-4" aria-hidden="true" /> : <MapIcon className="h-4 w-4" aria-hidden="true" />}
        {mobileMap ? "Liste" : "Carte"}
      </button>
    </div>
  );
}
