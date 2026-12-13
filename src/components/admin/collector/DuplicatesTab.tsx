import Link from "next/link";
import { Copy, GitMerge, Split } from "lucide-react";
import type { DuplicateStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { resolveDuplicate } from "@/lib/actions/collector";
import type { Signal } from "@/lib/collector/dedupe/similarity";
import { ActionButton } from "../ActionControls";
import { AdminTable, EmptyBlock, FilterChips, PageTitle, Pager, Pill, adminHref } from "../ui";
import { AVAILABILITY, DUP_CONFIDENCE, formatPrice } from "./labels";

const PAGE_SIZE = 50;
const FILTERS: { value: DuplicateStatus; label: string }[] = [
  { value: "PENDING", label: "À examiner" },
  { value: "AUTO_LINKED", label: "Regroupées automatiquement" },
  { value: "CONFIRMED", label: "Confirmées" },
  { value: "REJECTED", label: "Séparées" },
];

const SIGNAL_LABEL: Record<string, string> = {
  same_source_id: "même identifiant chez la source",
  same_contact: "même contact",
  same_photo: "même photo",
  similar_photo: "photo semblable",
  text_near_identical: "texte presque identique",
  text_similar: "texte proche",
  description_overlap: "descriptions proches",
  title_same: "même titre",
  title_close: "titres proches",
  price_close: "loyer proche",
  price_far: "loyers éloignés",
  same_type: "même type",
  type_differs: "types différents",
  same_neighborhood: "même quartier",
  neighborhood_differs: "quartiers différents",
  same_location: "même position",
  far_apart: "positions éloignées",
  same_bedrooms: "même nombre de chambres",
  bedrooms_differ: "nombre de chambres différent",
  same_size: "même surface",
  size_differs: "surfaces différentes",
  city: "villes différentes",
};

type Side = {
  id: string; title: string; canonicalUrl: string; priceMonthly: number | null; cityName: string | null; neighborhoodName: string | null;
  availabilityStatus: keyof typeof AVAILABILITY; source: { name: string };
};

function ListingCell({ l }: { l: Side }) {
  return (
    <div className="max-w-[240px]">
      <Link href={adminHref({ tab: "imported", id: l.id })} className="font-medium text-ink hover:text-brand-600 block truncate">{l.title}</Link>
      <p className="text-xs text-ink-soft">
        {l.source.name} · {formatPrice(l.priceMonthly)}
        {l.neighborhoodName ? ` · ${l.neighborhoodName}` : l.cityName ? ` · ${l.cityName}` : ""}
      </p>
      <a href={l.canonicalUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-xs text-brand-600 hover:underline">Original</a>
      <span className="text-xs text-ink-soft"> · {AVAILABILITY[l.availabilityStatus].label}</span>
    </div>
  );
}

export default async function DuplicatesTab({ status, page: pageParam }: { status?: string; page?: string }) {
  const filter = FILTERS.some((f) => f.value === status) ? (status as DuplicateStatus) : "PENDING";
  const page = Math.max(1, Number(pageParam) || 1);
  const side = {
    select: { id: true, title: true, canonicalUrl: true, priceMonthly: true, cityName: true, neighborhoodName: true, availabilityStatus: true, source: { select: { name: true } } },
  } as const;
  const rows = await prisma.duplicateCandidate.findMany({
    where: { status: filter },
    orderBy: [{ score: "desc" }, { createdAt: "desc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE + 1,
    include: { listingA: side, listingB: side },
  });
  const hasNext = rows.length > PAGE_SIZE;
  const pairs = rows.slice(0, PAGE_SIZE);

  return (
    <div>
      <PageTitle>Doublons</PageTitle>
      <p className="text-sm text-ink-soft mb-6 max-w-3xl">
        Regrouper deux annonces ne supprime rien : chacune garde son lien, son prix, ses dates et son statut. Les paires de confiance élevée
        sont regroupées automatiquement ; les paires moyennes attendent votre décision ; les faibles ne sont pas enregistrées.
      </p>
      <FilterChips items={FILTERS.map((f) => ({ href: adminHref({ tab: "duplicates", status: f.value }), label: f.label, active: filter === f.value }))} />

      {pairs.length === 0 ? (
        <EmptyBlock icon={<Copy className="w-10 h-10 text-line-soft" />}>Aucune paire dans cette catégorie.</EmptyBlock>
      ) : (
        <AdminTable columns={[{ label: "Annonce A" }, { label: "Annonce B" }, { label: "Ressemblance" }, { label: "Actions" }]}>
          {pairs.map((p) => {
            const signals = (Array.isArray(p.signals) ? p.signals : []) as unknown as Signal[];
            const c = DUP_CONFIDENCE[p.confidence];
            return (
              <tr key={p.id} className="hover:bg-cloud transition-colors align-top">
                <td className="px-6 py-4"><ListingCell l={p.listingA} /></td>
                <td className="px-4 py-4"><ListingCell l={p.listingB} /></td>
                <td className="px-4 py-4">
                  <Pill tone={c.tone}>{`${Math.round(p.score * 100)} % · ${c.label}`}</Pill>
                  <ul className="mt-2 text-xs text-ink-soft space-y-0.5">
                    {signals.map((s) => (
                      <li key={s.key} className={s.weight < 0 ? "text-danger" : ""}>
                        {SIGNAL_LABEL[s.key] ?? s.key} ({s.weight > 0 ? "+" : ""}{Math.round(s.weight * 100)})
                      </li>
                    ))}
                  </ul>
                </td>
                <td className="px-4 py-4">
                  <div className="flex gap-1.5 flex-wrap max-w-[220px]">
                    {p.status !== "CONFIRMED" && (
                      <ActionButton action={resolveDuplicate.bind(null, p.id, "CONFIRMED")} label="Même logement" icon={<GitMerge className="w-3 h-3" />} tone="success" />
                    )}
                    {p.status !== "REJECTED" && (
                      <ActionButton action={resolveDuplicate.bind(null, p.id, "REJECTED")} label="Logements différents" icon={<Split className="w-3 h-3" />} tone="neutral" />
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </AdminTable>
      )}
      <Pager page={page} hasNext={hasNext} hrefFor={(n) => adminHref({ tab: "duplicates", status: filter, page: n })} />
    </div>
  );
}
