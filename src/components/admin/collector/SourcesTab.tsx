import Link from "next/link";
import { Database, FlaskConical, Pause, Play, Power } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createSource, runSource, setSourceActive, testSource } from "@/lib/actions/collector";
import { ActionButton, ActionForm } from "../ActionControls";
import { AdminTable, EmptyBlock, FilterChips, PageTitle, Pill, SectionCard, adminHref, formatDate } from "../ui";
import { CATEGORY, DECISION, METHOD } from "./labels";

const FILTERS = [
  { value: "all", label: "Toutes" },
  { value: "active", label: "Actives" },
  { value: "APPROVED", label: "Approuvées" },
  { value: "PENDING_REVIEW", label: "En revue" },
  { value: "BLOCKED", label: "Bloquées" },
] as const;

/** The kind of collection a source's adapter performs. */
function runTypeOf(adapterKey: string | null) {
  if (adapterKey === "wikidata-universities") return "SYNC_UNIVERSITIES" as const;
  if (adapterKey === "osm-overpass" || adapterKey === "residence-website") return "DISCOVER_RESIDENCES" as const;
  return "DISCOVER_LISTINGS" as const;
}

export default async function SourcesTab({ status }: { status: string }) {
  const filter = FILTERS.some((f) => f.value === status) ? status : "all";
  const where: Prisma.HousingSourceWhereInput =
    filter === "active" ? { isActive: true } : filter === "all" ? {} : { complianceDecision: filter as "APPROVED" | "PENDING_REVIEW" | "BLOCKED" };
  const sources = await prisma.housingSource.findMany({
    where,
    orderBy: [{ isActive: "desc" }, { complianceDecision: "asc" }, { name: "asc" }],
    select: {
      id: true, key: true, name: true, domain: true, category: true, acquisitionMethod: true, adapterKey: true,
      complianceDecision: true, isActive: true, lastSuccessAt: true, lastFailureAt: true, totalRuns: true, errorRate: true,
      _count: { select: { externalListings: true, residences: true, universities: true } },
    },
  });

  return (
    <div>
      <PageTitle>Sources de collecte</PageTitle>

      <FilterChips items={FILTERS.map((f) => ({ href: adminHref({ tab: "sources", status: f.value }), label: f.label, active: filter === f.value }))} />

      {sources.length === 0 ? (
        <EmptyBlock icon={<Database className="w-10 h-10 text-line-soft" />}>Aucune source dans cette catégorie.</EmptyBlock>
      ) : (
        <AdminTable
          columns={[
            { label: "Source" },
            { label: "Méthode", className: "hidden lg:table-cell" },
            { label: "Conformité" },
            { label: "Collecté", className: "hidden md:table-cell" },
            { label: "Dernière réussite", className: "hidden lg:table-cell" },
            { label: "Actions" },
          ]}
        >
          {sources.map((s) => {
            const d = DECISION[s.complianceDecision];
            const items = s._count.externalListings + s._count.residences + s._count.universities;
            return (
              <tr key={s.id} className="hover:bg-cloud transition-colors">
                <td className="px-6 py-4">
                  <Link href={adminHref({ tab: "sources", id: s.id })} className="font-medium text-ink hover:text-brand-600 block">
                    {s.name}
                  </Link>
                  <p className="text-xs text-ink-soft">{s.domain} · {CATEGORY[s.category]}</p>
                </td>
                <td className="px-4 py-4 text-ink-soft text-xs hidden lg:table-cell">{METHOD[s.acquisitionMethod]}</td>
                <td className="px-4 py-4">
                  <div className="flex flex-col gap-1">
                    <Pill tone={d.tone}>{d.label}</Pill>
                    {s.isActive && <Pill tone="info">Active</Pill>}
                  </div>
                </td>
                <td className="px-4 py-4 text-ink-soft text-xs hidden md:table-cell">
                  {items} élément{items > 1 ? "s" : ""}
                  {s.totalRuns > 0 && <span className="block">{Math.round(s.errorRate * 100)} % d&apos;échecs sur {s.totalRuns} exécutions</span>}
                </td>
                <td className="px-4 py-4 text-ink-soft text-xs hidden lg:table-cell">{formatDate(s.lastSuccessAt, true)}</td>
                <td className="px-4 py-4">
                  <div className="flex gap-1.5 flex-wrap">
                    {s.complianceDecision !== "BLOCKED" && (
                      <ActionButton action={testSource.bind(null, s.id)} label="Tester" icon={<FlaskConical className="w-3 h-3" />} tone="neutral" />
                    )}
                    {s.isActive && (
                      <ActionButton action={runSource.bind(null, s.id, runTypeOf(s.adapterKey))} label="Lancer" icon={<Play className="w-3 h-3" />} tone="success" />
                    )}
                    {s.isActive ? (
                      <ActionButton action={setSourceActive.bind(null, s.id, false)} label="Désactiver" icon={<Pause className="w-3 h-3" />} tone="danger" />
                    ) : s.complianceDecision === "APPROVED" ? (
                      <ActionButton action={setSourceActive.bind(null, s.id, true)} label="Activer" icon={<Power className="w-3 h-3" />} tone="info" />
                    ) : null}
                  </div>
                </td>
              </tr>
            );
          })}
        </AdminTable>
      )}

      <div className="mt-6">
        <SectionCard title="Ajouter une source">
          <p className="text-xs text-ink-soft mb-4">
            Une nouvelle source reste inactive et « en revue » tant que son autorisation, ses conditions d&apos;utilisation et son robots.txt
            n&apos;ont pas été examinés. Les sites qui interdisent la collecte automatisée sont bloqués d&apos;office.
          </p>
          <ActionForm action={createSource} submitLabel="Ajouter" className="grid gap-4 md:grid-cols-2">
            <label className="block">
              <span className="field-label">Clé (identifiant unique)</span>
              <input name="key" className="field" required pattern="[a-z0-9][a-z0-9-]{1,59}" placeholder="residence-exemple" />
            </label>
            <label className="block">
              <span className="field-label">Nom</span>
              <input name="name" className="field" required maxLength={120} />
            </label>
            <label className="block">
              <span className="field-label">Site web</span>
              <input name="websiteUrl" type="url" className="field" required placeholder="https://" />
            </label>
            <label className="block">
              <span className="field-label">Catégorie</span>
              <select name="category" className="field" defaultValue="RESIDENCE_OPERATOR">
                {Object.entries(CATEGORY).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="field-label">Méthode d&apos;acquisition</span>
              <select name="acquisitionMethod" className="field" defaultValue="JSON_LD">
                {Object.entries(METHOD).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
          </ActionForm>
        </SectionCard>
      </div>
    </div>
  );
}
