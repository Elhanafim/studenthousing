"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { MOROCCO_CITIES, POPULAR_STUDENT_CITIES } from "@/lib/moroccoCities";
import { TYPE_OPTIONS, TYPE_LABELS } from "@/lib/listingFormat";

type PanelId = "city" | "type" | "budget" | "date" | "more" | null;

function Pill({
  id,
  label,
  active,
  open,
  onToggle,
  children,
  icon,
  align = "left",
}: {
  id: Exclude<PanelId, null>;
  label: string;
  active: boolean;
  open: boolean;
  onToggle: (id: PanelId) => void;
  children: React.ReactNode;
  icon?: React.ReactNode;
  align?: "left" | "right";
}) {
  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => onToggle(open ? null : id)}
        aria-expanded={open}
        aria-controls={`filter-${id}`}
        className={`inline-flex h-11 items-center gap-2 rounded-full border px-4 text-[15px] font-normal transition-colors ${
          active ? "border-ink bg-ink text-white" : "border-ink-soft bg-white text-ink hover:border-ink"
        }`}
      >
        {icon}
        {label}
        {!icon && <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />}
      </button>
      {open && (
        <div
          id={`filter-${id}`}
          role="dialog"
          aria-label={label}
          className={`card-raised fixed inset-x-4 top-[150px] z-30 p-5 lg:absolute lg:inset-x-auto lg:top-[52px] lg:w-[320px] ${align === "right" ? "lg:right-0" : "lg:left-0"}`}
        >
          {children}
        </div>
      )}
    </div>
  );
}

function ApplyRow({ onApply, onClear }: { onApply: () => void; onClear: () => void }) {
  return (
    <div className="mt-5 flex items-center justify-between border-t border-line-soft pt-4">
      <button type="button" onClick={onClear} className="text-sm underline underline-offset-4">
        Effacer
      </button>
      <button type="button" onClick={onApply} className="btn btn-dark py-2.5">
        Appliquer
      </button>
    </div>
  );
}

const RECENT_OPTIONS = [
  { value: "", label: "Peu importe" },
  { value: "1", label: "Moins de 24 h" },
  { value: "3", label: "3 derniers jours" },
  { value: "7", label: "7 derniers jours" },
  { value: "15", label: "15 derniers jours" },
  { value: "30", label: "30 derniers jours" },
];

const PROVENANCE_OPTIONS = [
  { value: "", label: "Toutes les annonces" },
  { value: "platform", label: "Publiées sur Bayt-Talib" },
  { value: "external", label: "Repérées sur d'autres sites" },
];

export default function FilterBar({
  fixedType = false,
  regions = [],
}: {
  /** The page fixes the type of housing (/rooms, /studios, /colocation): no type filter. */
  fixedType?: boolean;
  regions?: { slug: string; name: string }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState<PanelId>(null);
  const barRef = useRef<HTMLDivElement>(null);

  const city = params.get("city") ?? "";
  const type = params.get("type") ?? "";
  const minPrice = params.get("minPrice") ?? "";
  const maxPrice = params.get("maxPrice") ?? "";
  const availableFrom = params.get("availableFrom") ?? "";
  const verifiedOnly = params.get("verifiedOnly") === "true";
  const furnished = params.get("furnished") === "true";
  const availableNow = params.get("availableNow") === "true";
  const recent = params.get("recent") ?? "";
  const provenance = params.get("provenance") ?? "";
  const region = params.get("region") ?? "";

  const [draftCity, setDraftCity] = useState(city);
  const [draftMin, setDraftMin] = useState(minPrice);
  const [draftMax, setDraftMax] = useState(maxPrice);
  const [draftDate, setDraftDate] = useState(availableFrom);
  const [draftVerified, setDraftVerified] = useState(verifiedOnly);
  const [draftFurnished, setDraftFurnished] = useState(furnished);
  const [draftAvailableNow, setDraftAvailableNow] = useState(availableNow);
  const [draftRecent, setDraftRecent] = useState(recent);
  const [draftProvenance, setDraftProvenance] = useState(provenance);
  const [draftRegion, setDraftRegion] = useState(region);

  // Re-sync drafts whenever a panel opens or the URL changes.
  const syncKey = [open, city, minPrice, maxPrice, availableFrom, verifiedOnly, furnished, availableNow, recent, provenance, region].join("|");
  const [syncedKey, setSyncedKey] = useState(syncKey);
  if (syncedKey !== syncKey) {
    setSyncedKey(syncKey);
    setDraftCity(city);
    setDraftMin(minPrice);
    setDraftMax(maxPrice);
    setDraftDate(availableFrom);
    setDraftVerified(verifiedOnly);
    setDraftFurnished(furnished);
    setDraftAvailableNow(availableNow);
    setDraftRecent(recent);
    setDraftProvenance(provenance);
    setDraftRegion(region);
  }

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    next.delete("xpage");
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setOpen(null);
    startTransition(() => router.push(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false }));
  };

  const budgetLabel =
    minPrice && maxPrice
      ? `${Number(minPrice).toLocaleString("fr-FR")}–${Number(maxPrice).toLocaleString("fr-FR")} MAD`
      : maxPrice
        ? `≤ ${Number(maxPrice).toLocaleString("fr-FR")} MAD`
        : minPrice
          ? `≥ ${Number(minPrice).toLocaleString("fr-FR")} MAD`
          : "Budget";
  const moreCount = Number(verifiedOnly) + Number(furnished) + Number(availableNow) + Number(!!recent) + Number(!!provenance) + Number(!!region);
  const anyFilter =
    city || type || minPrice || maxPrice || availableFrom || verifiedOnly || furnished || availableNow || recent || provenance || region || params.get("q");

  return (
    <div ref={barRef} className="flex items-center gap-3 overflow-x-auto px-5 py-3 lg:overflow-visible lg:px-6" aria-busy={pending}>
      <Pill id="city" label={city || "Ville"} active={!!city} open={open === "city"} onToggle={setOpen}>
        <p className="field-label">Ville universitaire</p>
        <div className="flex flex-wrap gap-2">
          {POPULAR_STUDENT_CITIES.map(({ city: c }) => (
            <button key={c} type="button" onClick={() => setDraftCity(c)} className={`chip ${draftCity === c ? "chip-active" : ""}`}>
              {c}
            </button>
          ))}
        </div>
        <label htmlFor="filter-city-all" className="field-label mt-5">
          Toutes les villes
        </label>
        <select id="filter-city-all" value={draftCity} onChange={(e) => setDraftCity(e.target.value)} className="field">
          <option value="">Tout le Maroc</option>
          {MOROCCO_CITIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <ApplyRow onApply={() => update({ city: draftCity || null })} onClear={() => update({ city: null })} />
      </Pill>

      {!fixedType && (
      <Pill id="type" label={type ? TYPE_LABELS[type] ?? "Type" : "Type de logement"} active={!!type} open={open === "type"} onToggle={setOpen}>
        <p className="field-label">Type de logement</p>
        <ul className="space-y-1">
          {[{ value: "", label: "Tous les types" }, ...TYPE_OPTIONS].map((t) => (
            <li key={t.value}>
              <button
                type="button"
                onClick={() => update({ type: t.value || null })}
                aria-pressed={type === t.value}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-[15px] hover:bg-cloud ${type === t.value ? "bg-cloud font-medium" : ""}`}
              >
                {t.label}
                {type === t.value && <span className="h-2 w-2 rounded-full bg-terracotta" aria-hidden="true" />}
              </button>
            </li>
          ))}
        </ul>
      </Pill>
      )}

      <Pill id="budget" label={budgetLabel} active={!!(minPrice || maxPrice)} open={open === "budget"} onToggle={setOpen}>
        <p className="field-label">Loyer mensuel (MAD)</p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="filter-min" className="mb-1 block text-xs text-ink-soft">Minimum</label>
            <input id="filter-min" type="number" min={0} step={100} inputMode="numeric" value={draftMin} onChange={(e) => setDraftMin(e.target.value)} placeholder="1 000" className="field" />
          </div>
          <div>
            <label htmlFor="filter-max" className="mb-1 block text-xs text-ink-soft">Maximum</label>
            <input id="filter-max" type="number" min={0} step={100} inputMode="numeric" value={draftMax} onChange={(e) => setDraftMax(e.target.value)} placeholder="5 000" className="field" />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {[1500, 2500, 3500, 5000].map((v) => (
            <button key={v} type="button" onClick={() => { setDraftMin(""); setDraftMax(String(v)); }} className="chip text-xs">
              ≤ {v.toLocaleString("fr-FR")}
            </button>
          ))}
        </div>
        <ApplyRow onApply={() => update({ minPrice: draftMin || null, maxPrice: draftMax || null })} onClear={() => update({ minPrice: null, maxPrice: null })} />
      </Pill>

      <Pill
        id="date"
        label={availableFrom ? `Dès le ${new Date(availableFrom).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" })}` : "Disponibilité"}
        active={!!availableFrom}
        open={open === "date"}
        onToggle={setOpen}
      >
        <label htmlFor="filter-date" className="field-label">Date d&apos;emménagement</label>
        <input id="filter-date" type="date" value={draftDate} onChange={(e) => setDraftDate(e.target.value)} className="field" />
        <p className="mt-2 text-xs text-ink-soft">Logements disponibles à cette date ou avant.</p>
        <ApplyRow onApply={() => update({ availableFrom: draftDate || null })} onClear={() => update({ availableFrom: null })} />
      </Pill>

      <Pill
        id="more"
        label={moreCount ? `Filtres (${moreCount})` : "Filtres"}
        active={moreCount > 0}
        open={open === "more"}
        onToggle={setOpen}
        icon={<SlidersHorizontal className="h-4 w-4" aria-hidden="true" />}
      >
        <p className="field-label">Plus de filtres</p>
        {[
          { label: "Hôtes vérifiés uniquement", value: draftVerified, set: setDraftVerified },
          { label: "Logements meublés", value: draftFurnished, set: setDraftFurnished },
          { label: "Disponibles maintenant", value: draftAvailableNow, set: setDraftAvailableNow },
        ].map(({ label, value, set }) => (
          <label key={label} className="flex cursor-pointer items-center justify-between gap-3 py-2.5 text-[15px]">
            {label}
            <input type="checkbox" checked={value} onChange={(e) => set(e.target.checked)} className="peer sr-only" />
            <span className="relative h-6 w-11 shrink-0 rounded-full bg-line transition-colors peer-checked:bg-majorelle peer-focus-visible:ring-2 peer-focus-visible:ring-majorelle peer-focus-visible:ring-offset-2 after:absolute after:left-1 after:top-1 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-5" aria-hidden="true" />
          </label>
        ))}
        <label htmlFor="filter-recent" className="field-label mt-4">Publiée depuis</label>
        <select id="filter-recent" value={draftRecent} onChange={(e) => setDraftRecent(e.target.value)} className="field">
          {RECENT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <label htmlFor="filter-provenance" className="field-label mt-4">Provenance</label>
        <select id="filter-provenance" value={draftProvenance} onChange={(e) => setDraftProvenance(e.target.value)} className="field">
          {PROVENANCE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        {regions.length > 0 && (
          <>
            <label htmlFor="filter-region" className="field-label mt-4">Région</label>
            <select id="filter-region" value={draftRegion} onChange={(e) => setDraftRegion(e.target.value)} className="field">
              <option value="">Toutes les régions</option>
              {regions.map((r) => (
                <option key={r.slug} value={r.slug}>
                  {r.name}
                </option>
              ))}
            </select>
          </>
        )}
        <ApplyRow
          onApply={() =>
            update({
              verifiedOnly: draftVerified ? "true" : null,
              furnished: draftFurnished ? "true" : null,
              availableNow: draftAvailableNow ? "true" : null,
              recent: draftRecent || null,
              provenance: draftProvenance || null,
              region: draftRegion || null,
            })
          }
          onClear={() => update({ verifiedOnly: null, furnished: null, availableNow: null, recent: null, provenance: null, region: null })}
        />
      </Pill>

      {anyFilter && (
        <button
          type="button"
          onClick={() => {
            setOpen(null);
            startTransition(() => router.push(pathname, { scroll: false }));
          }}
          className="inline-flex shrink-0 items-center gap-1 px-2 text-sm underline underline-offset-4"
        >
          <X className="h-4 w-4" aria-hidden="true" /> Tout effacer
        </button>
      )}
    </div>
  );
}
