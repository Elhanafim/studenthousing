import Link from "next/link";
import { CheckCircle, ExternalLink, Layers, RefreshCw, XCircle, Ban } from "lucide-react";
import type { AvailabilityStatus, Prisma, ReviewStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { FRESHNESS_LABELS } from "@/lib/collector/freshness";
import { markListingUnavailable, reviewExternalListing, verifyListingNow } from "@/lib/actions/collector";
import { ActionButton } from "../ActionControls";
import { AdminTable, EmptyBlock, FilterChips, PageTitle, Pager, Pill, adminHref, formatDate } from "../ui";
import { AVAILABILITY, HOUSING_TYPE, REVIEW, formatPrice } from "./labels";

const PAGE_SIZE = 50;
const REVIEW_FILTERS: { value: "all" | ReviewStatus; label: string }[] = [
  { value: "PENDING", label: "À modérer" },
  { value: "APPROVED", label: "Publiées" },
  { value: "REJECTED", label: "Rejetées" },
  { value: "all", label: "Toutes" },
];

export type ImportedFilters = { status?: string; availability?: string; sourceId?: string; cityId?: string; q?: string; page?: string };

export default async function ExternalListingsTab({ filters }: { filters: ImportedFilters }) {
  const status = REVIEW_FILTERS.some((f) => f.value === filters.status) ? (filters.status as "all" | ReviewStatus) : "PENDING";
  const availability = filters.availability && filters.availability in AVAILABILITY ? (filters.availability as AvailabilityStatus) : undefined;
  const page = Math.max(1, Number(filters.page) || 1);
  const q = filters.q?.trim().slice(0, 100) || undefined;
  const where: Prisma.ExternalListingWhereInput = {
    ...(status !== "all" ? { reviewStatus: status } : {}),
    ...(availability ? { availabilityStatus: availability } : {}),
    ...(filters.sourceId ? { sourceId: filters.sourceId } : {}),
    ...(filters.cityId ? { cityId: filters.cityId } : {}),
    ...(q ? { title: { contains: q, mode: "insensitive" } } : {}),
  };
  const [rows, sources, cities] = await Promise.all([
    prisma.externalListing.findMany({
      where,
      orderBy: [{ publishedAt: { sort: "desc", nulls: "last" } }, { firstSeenAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE + 1,
      select: {
        id: true, title: true, canonicalUrl: true, type: true, priceMonthly: true, cityName: true, neighborhoodName: true,
        publishedAt: true, freshness: true, availabilityStatus: true, reviewStatus: true, completenessScore: true, propertyId: true,
        source: { select: { name: true } },
      },
    }),
    prisma.housingSource.findMany({ where: { externalListings: { some: {} } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.city.findMany({ where: { externalListings: { some: {} } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const hasNext = rows.length > PAGE_SIZE;
  const listings = rows.slice(0, PAGE_SIZE);
  const base = { tab: "imported", status, availability, sourceId: filters.sourceId, cityId: filters.cityId, q };

  return (
    <div>
      <PageTitle>Annonces importées</PageTitle>

      <FilterChips items={REVIEW_FILTERS.map((f) => ({ href: adminHref({ ...base, status: f.value, page: null }), label: f.label, active: status === f.value }))} />

      <form action="/admin" className="grid gap-4 md:grid-cols-5 items-end mb-6">
        <input type="hidden" name="tab" value="imported" />
        <input type="hidden" name="status" value={status} />
        <label className="block md:col-span-2">
          <span className="field-label">Titre contient</span>
          <input name="q" className="field" defaultValue={q ?? ""} maxLength={100} />
        </label>
        <label className="block">
          <span className="field-label">Disponibilité</span>
          <select name="availability" className="field" defaultValue={availability ?? ""}>
            <option value="">Toutes</option>
            {Object.entries(AVAILABILITY).map(([v, a]) => <option key={v} value={v}>{a.label}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="field-label">Source</span>
          <select name="sourceId" className="field" defaultValue={filters.sourceId ?? ""}>
            <option value="">Toutes</option>
            {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="field-label">Ville</span>
          <select name="cityId" className="field" defaultValue={filters.cityId ?? ""}>
            <option value="">Toutes</option>
            {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <div className="md:col-span-5">
          <button type="submit" className="btn btn-outline">Filtrer</button>
        </div>
      </form>

      {listings.length === 0 ? (
        <EmptyBlock icon={<Layers className="w-10 h-10 text-line-soft" />}>Aucune annonce importée avec ces filtres.</EmptyBlock>
      ) : (
        <AdminTable
          columns={[
            { label: "Annonce" },
            { label: "Ville", className: "hidden md:table-cell" },
            { label: "Loyer", className: "hidden md:table-cell" },
            { label: "Publiée", className: "hidden lg:table-cell" },
            { label: "Statut" },
            { label: "Actions" },
          ]}
        >
          {listings.map((l) => {
            const av = AVAILABILITY[l.availabilityStatus];
            const rv = REVIEW[l.reviewStatus];
            return (
              <tr key={l.id} className={`hover:bg-cloud transition-colors ${l.reviewStatus === "PENDING" ? "bg-sand/30" : ""}`}>
                <td className="px-6 py-4">
                  <Link href={adminHref({ tab: "imported", id: l.id })} className="font-medium text-ink hover:text-brand-600 block max-w-[260px] truncate">
                    {l.title}
                  </Link>
                  <p className="text-xs text-ink-soft">
                    {l.source.name}
                    {l.type ? ` · ${HOUSING_TYPE[l.type]}` : ""} · complétude {l.completenessScore} %
                    {l.propertyId ? " · groupée" : ""}
                  </p>
                </td>
                <td className="px-4 py-4 text-ink-soft text-xs hidden md:table-cell">
                  {l.cityName ?? "—"}
                  {l.neighborhoodName && <span className="block">{l.neighborhoodName}</span>}
                </td>
                <td className="px-4 py-4 text-ink text-xs hidden md:table-cell whitespace-nowrap">{formatPrice(l.priceMonthly)}</td>
                <td className="px-4 py-4 text-ink-soft text-xs hidden lg:table-cell">
                  {l.publishedAt ? formatDate(l.publishedAt) : "Date inconnue"}
                  <span className="block">{FRESHNESS_LABELS[l.freshness]}</span>
                </td>
                <td className="px-4 py-4">
                  <div className="flex flex-col gap-1">
                    <Pill tone={rv.tone}>{rv.label}</Pill>
                    <Pill tone={av.tone}>{av.label}</Pill>
                  </div>
                </td>
                <td className="px-4 py-4">
                  <div className="flex gap-1.5 flex-wrap max-w-[280px]">
                    {l.reviewStatus !== "APPROVED" && (
                      <ActionButton action={reviewExternalListing.bind(null, l.id, "APPROVED")} label="Publier" icon={<CheckCircle className="w-3 h-3" />} tone="success" />
                    )}
                    {l.reviewStatus !== "REJECTED" && (
                      <ActionButton action={reviewExternalListing.bind(null, l.id, "REJECTED")} label="Rejeter" icon={<XCircle className="w-3 h-3" />} tone="danger" />
                    )}
                    <ActionButton action={verifyListingNow.bind(null, l.id)} label="Vérifier" icon={<RefreshCw className="w-3 h-3" />} tone="info" />
                    {l.availabilityStatus !== "UNAVAILABLE" && (
                      <ActionButton action={markListingUnavailable.bind(null, l.id)} label="Indisponible" icon={<Ban className="w-3 h-3" />} tone="neutral" />
                    )}
                    <a href={l.canonicalUrl} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors bg-cloud text-ink-soft hover:bg-line-soft">
                      <ExternalLink className="w-3 h-3" /> Original
                    </a>
                  </div>
                </td>
              </tr>
            );
          })}
        </AdminTable>
      )}

      <Pager page={page} hasNext={hasNext} hrefFor={(p) => adminHref({ ...base, page: p })} />
    </div>
  );
}
