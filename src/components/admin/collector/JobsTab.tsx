import Link from "next/link";
import { ListChecks, RotateCcw, XCircle } from "lucide-react";
import type { CollectionJobStatus, LogLevel } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { cancelCollectionJob, retryCollectionJob } from "@/lib/actions/collector";
import { ActionButton } from "../ActionControls";
import { AdminTable, EmptyBlock, FilterChips, PageTitle, Pager, Pill, SectionCard, adminHref, formatDate } from "../ui";
import { JOB_STATUS, JOB_TYPE, LOG_LEVEL } from "./labels";

const PAGE_SIZE = 50;
const FILTERS: { value: "all" | CollectionJobStatus; label: string }[] = [
  { value: "all", label: "Toutes" },
  { value: "RUNNING", label: "En cours" },
  { value: "QUEUED", label: "En file" },
  { value: "FAILED", label: "Échouées" },
  { value: "SUCCEEDED", label: "Réussies" },
  { value: "CANCELLED", label: "Annulées" },
];
const LEVELS: { value: LogLevel; label: string }[] = [
  { value: "ERROR", label: "Erreurs" },
  { value: "WARN", label: "Alertes et erreurs" },
  { value: "INFO", label: "Tout" },
];

/** Scope of a job in words: cities, region or chosen listings. */
function scopeText(scope: unknown, names: Map<string, string>): string | null {
  if (!scope || typeof scope !== "object") return null;
  const s = scope as { cityIds?: string[]; regionId?: string; listingIds?: string[] };
  if (s.cityIds?.length) return s.cityIds.map((c) => names.get(c) ?? c).join(", ");
  if (s.regionId) return names.get(s.regionId) ?? s.regionId;
  if (s.listingIds?.length) return `${s.listingIds.length} annonce(s) choisie(s)`;
  return null;
}

function triggerText(t: string): string {
  if (t.startsWith("admin:")) return "lancée par un administrateur";
  if (t.startsWith("job:")) return "suite d'une autre tâche";
  if (t === "scheduler") return "planifiée";
  if (t === "cli") return "lancée en ligne de commande";
  return t;
}

function duration(start: Date | null, end: Date | null): string {
  if (!start) return "—";
  const ms = (end ?? new Date()).getTime() - start.getTime();
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

export default async function JobsTab({ status, level, page: pageParam }: { status?: string; level?: string; page?: string }) {
  const filter = FILTERS.some((f) => f.value === status) ? (status as "all" | CollectionJobStatus) : "all";
  const minLevel = LEVELS.some((l) => l.value === level) ? (level as LogLevel) : "WARN";
  const page = Math.max(1, Number(pageParam) || 1);
  const levels: LogLevel[] = minLevel === "ERROR" ? ["ERROR"] : minLevel === "WARN" ? ["WARN", "ERROR"] : ["INFO", "WARN", "ERROR"];

  const [rows, logs, cities, regions] = await Promise.all([
    prisma.collectionJob.findMany({
      where: filter === "all" ? {} : { status: filter },
      orderBy: [{ createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE + 1,
      include: { source: { select: { id: true, name: true } } },
    }),
    prisma.collectionLog.findMany({
      where: { level: { in: levels } },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { source: { select: { id: true, name: true } } },
    }),
    prisma.city.findMany({ select: { id: true, name: true } }),
    prisma.region.findMany({ select: { id: true, name: true } }),
  ]);
  const names = new Map([...cities, ...regions].map((x) => [x.id, x.name]));
  const hasNext = rows.length > PAGE_SIZE;
  const jobs = rows.slice(0, PAGE_SIZE);

  return (
    <div>
      <PageTitle>Tâches de collecte</PageTitle>
      <FilterChips items={FILTERS.map((f) => ({ href: adminHref({ tab: "jobs", status: f.value, level: minLevel }), label: f.label, active: filter === f.value }))} />

      {jobs.length === 0 ? (
        <EmptyBlock icon={<ListChecks className="w-10 h-10 text-line-soft" />}>Aucune tâche dans cette catégorie.</EmptyBlock>
      ) : (
        <AdminTable
          columns={[
            { label: "Tâche" },
            { label: "Statut" },
            { label: "Progression", className: "hidden md:table-cell" },
            { label: "Horaires", className: "hidden lg:table-cell" },
            { label: "Actions" },
          ]}
        >
          {jobs.map((j) => {
            const st = JOB_STATUS[j.status];
            const scope = scopeText(j.scope, names);
            const pct = j.progressTotal ? Math.min(100, Math.round((j.progressDone / j.progressTotal) * 100)) : null;
            return (
              <tr key={j.id} className="hover:bg-cloud transition-colors align-top">
                <td className="px-6 py-4">
                  <p className="font-medium text-ink">{JOB_TYPE[j.type]}</p>
                  <p className="text-xs text-ink-soft">
                    {j.source ? <Link href={adminHref({ tab: "sources", id: j.source.id })} className="hover:text-ink">{j.source.name}</Link> : "Toutes sources"}
                    {scope ? ` · ${scope}` : ""}
                    {` · ${triggerText(j.triggeredBy)}`}
                  </p>
                  {j.lastError && <p className="text-xs text-danger mt-1 max-w-md break-words">{j.lastError}</p>}
                </td>
                <td className="px-4 py-4">
                  <div className="flex flex-col gap-1">
                    <Pill tone={st.tone}>{st.label}</Pill>
                    {j.attempts > 0 && <span className="text-[11px] text-ink-soft">essai {j.attempts} / {j.maxAttempts}</span>}
                  </div>
                </td>
                <td className="px-4 py-4 text-xs text-ink-soft hidden md:table-cell min-w-[140px]">
                  {pct != null ? (
                    <>
                      <div className="h-1.5 rounded-full bg-cloud overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                        <div className="h-full bg-brand-600" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="block mt-1">{j.progressDone} / {j.progressTotal}</span>
                    </>
                  ) : (
                    <span>{j.progressDone} traité(s)</span>
                  )}
                  {j.stats && typeof j.stats === "object" && (
                    <span className="block mt-1 break-words max-w-[220px]">
                      {Object.entries(j.stats as Record<string, unknown>)
                        .filter(([, v]) => typeof v === "number" && v > 0)
                        .slice(0, 6)
                        .map(([k, v]) => `${k} ${v}`)
                        .join(" · ")}
                    </span>
                  )}
                </td>
                <td className="px-4 py-4 text-xs text-ink-soft hidden lg:table-cell whitespace-nowrap">
                  Créée {formatDate(j.createdAt, true)}
                  {j.status === "QUEUED" && j.runAfter > new Date() && <span className="block">Prévue {formatDate(j.runAfter, true)}</span>}
                  {j.startedAt && <span className="block">Durée {duration(j.startedAt, j.finishedAt)}</span>}
                </td>
                <td className="px-4 py-4">
                  <div className="flex gap-1.5 flex-wrap">
                    {(j.status === "QUEUED" || j.status === "RUNNING") && (
                      <ActionButton action={cancelCollectionJob.bind(null, j.id)} label="Annuler" icon={<XCircle className="w-3 h-3" />} tone="danger" />
                    )}
                    {(j.status === "FAILED" || j.status === "CANCELLED") && (
                      <ActionButton action={retryCollectionJob.bind(null, j.id)} label="Relancer" icon={<RotateCcw className="w-3 h-3" />} tone="info" />
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </AdminTable>
      )}
      <Pager page={page} hasNext={hasNext} hrefFor={(n) => adminHref({ tab: "jobs", status: filter, level: minLevel, page: n })} />

      <div className="mt-8">
        <SectionCard title="Journal du moteur (50 dernières entrées)">
          <FilterChips items={LEVELS.map((l) => ({ href: adminHref({ tab: "jobs", status: filter, level: l.value }), label: l.label, active: minLevel === l.value }))} />
          {logs.length === 0 ? (
            <p className="text-sm text-ink-soft">Aucune entrée à ce niveau.</p>
          ) : (
            <AdminTable columns={[{ label: "Date" }, { label: "Niveau" }, { label: "Source", className: "hidden md:table-cell" }, { label: "Message" }]}>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="px-6 py-3 text-xs text-ink-soft whitespace-nowrap">{formatDate(l.createdAt, true)}</td>
                  <td className="px-4 py-3"><Pill tone={LOG_LEVEL[l.level].tone}>{LOG_LEVEL[l.level].label}</Pill></td>
                  <td className="px-4 py-3 text-xs text-ink-soft hidden md:table-cell">{l.source?.name ?? "—"}</td>
                  <td className="px-4 py-3 text-xs text-ink break-all">{l.message}{l.url && <span className="block text-ink-soft">{l.url}</span>}</td>
                </tr>
              ))}
            </AdminTable>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
