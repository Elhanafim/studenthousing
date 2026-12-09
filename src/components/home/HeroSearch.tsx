"use client";

import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState } from "react";
import { GraduationCap, MapPin, Search } from "lucide-react";
import { MOROCCO_CITIES, POPULAR_STUDENT_CITIES } from "@/lib/moroccoCities";

type Suggestion = { label: string; hint: string; city: string; kind: "city" | "university" };

const ALL: Suggestion[] = [
  ...MOROCCO_CITIES.map((c) => ({ label: c, hint: "Ville", city: c, kind: "city" as const })),
  ...POPULAR_STUDENT_CITIES.flatMap(({ city, universities }) =>
    universities.map((u) => ({ label: u, hint: city, city, kind: "university" as const })),
  ),
];

const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

export default function HeroSearch() {
  const router = useRouter();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const results = useMemo(() => {
    const q = norm(query);
    if (!q) return [];
    return ALL.filter((s) => norm(s.label).includes(q)).slice(0, 7);
  }, [query]);

  const go = (s?: Suggestion) => {
    const params = new URLSearchParams();
    if (s) {
      params.set("city", s.city);
    } else {
      const q = query.trim();
      const exactCity = MOROCCO_CITIES.find((c) => norm(c) === norm(q));
      if (exactCity) params.set("city", exactCity);
      else if (q) params.set("q", q);
    }
    router.push(`/search${params.size ? `?${params}` : ""}`);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, -1));
    } else if (e.key === "Escape") {
      setOpen(false);
      setActive(-1);
    } else if (e.key === "Enter" && open && active >= 0 && results[active]) {
      e.preventDefault();
      go(results[active]);
    }
  };

  const expanded = open && results.length > 0;

  return (
    <form
      role="search"
      aria-label="Rechercher un logement"
      onSubmit={(e) => {
        e.preventDefault();
        go();
      }}
      className="relative mx-auto w-full max-w-[800px]"
    >
      <div className="flex h-[72px] items-center rounded-full bg-white pl-6 pr-2 shadow-[var(--shadow-soft)] ring-1 ring-black/[0.03] focus-within:ring-2 focus-within:ring-majorelle/30">
        <Search className="h-5 w-5 shrink-0 text-ink-soft" aria-hidden="true" />
        <label htmlFor="hero-search" className="sr-only">
          Ville, université ou quartier
        </label>
        <input
          ref={inputRef}
          id="hero-search"
          type="text"
          role="combobox"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={expanded && active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
          placeholder="Une ville, une université, un quartier…"
          className="h-full min-w-0 flex-1 bg-transparent px-4 text-[15px] font-normal text-ink placeholder:text-ink focus:outline-none sm:text-base"
        />
        <button
          type="submit"
          aria-label="Lancer la recherche"
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-terracotta text-white transition-colors hover:bg-terracotta-700"
        >
          <Search className="h-6 w-6" aria-hidden="true" />
        </button>
      </div>

      {expanded && (
        <ul
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 top-[80px] z-20 overflow-hidden rounded-3xl bg-white py-2 text-left shadow-[var(--shadow-card)]"
        >
          {results.map((s, i) => (
            <li
              key={`${s.kind}-${s.label}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                go(s);
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-center gap-3 px-6 py-3 ${i === active ? "bg-cloud" : ""}`}
            >
              {s.kind === "city" ? (
                <MapPin className="h-4 w-4 text-ink-soft" aria-hidden="true" />
              ) : (
                <GraduationCap className="h-4 w-4 text-ink-soft" aria-hidden="true" />
              )}
              <span className="text-[15px] text-ink">{s.label}</span>
              <span className="ml-auto text-xs uppercase tracking-wide text-ink-soft">{s.hint}</span>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
