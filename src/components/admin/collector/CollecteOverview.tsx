import {
  Activity, AlertTriangle, Building2, Copy, Database, GraduationCap, Hourglass, Layers, Pause, Play,
  RefreshCw, Search, ShieldCheck, Sparkles,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getPauseState } from "@/lib/collector/settings";
import { pauseCollector, resumeCollector, runMaintenance, runScoped } from "@/lib/actions/collector";
import { ActionButton, ActionForm } from "../ActionControls";
import { AdminTable, MetricTile, PageTitle, Pill, SectionCard, adminHref, formatDate } from "../ui";
import { JOB_TYPE } from "./labels";

const DAY_MS = 86_400_000;

/** Every figure on this page comes from one read of the database, at request time. */
async function loadOverview() {
  const since24h = new Date(Date.now() - DAY_MS);
  const [
    pause, sources, activeSources, listingsTotal, listingsPending, listingsAvailable, listingsRecent,
    residencesTotal, residencesPending, universities, duplicatesPending, jobsActive, jobsFailed24h, lastSuccess,
    regions, listingsByRegion, residencesByRegion, universitiesByRegion, activeSourceList,
  ] = await Promise.all([
    getPauseState(),
    prisma.housingSource.groupBy({ by: ["complianceDecision"], _count: { _all: true } }),
    prisma.housingSource.count({ where: { isActive: true } }),
    prisma.externalListing.count(),
    prisma.externalListing.count({ where: { draftStatus: { in: ["DISCOVERED", "COLLECTING", "DRAFT_CREATED", "PENDING_REVIEW", "NEEDS_CORRECTION", "PERMISSION_PENDING"] } } }),
    prisma.externalListing.count({ where: { availabilityStatus: { in: ["AVAILABLE", "PROBABLY_AVAILABLE"] } } }),
    prisma.externalListing.count({ where: { publishedAt: { gte: new Date(Date.now() - 7 * DAY_MS) } } }),
    prisma.residence.count(),
    prisma.residence.count({ where: { reviewStatus: "PENDING" } }),
    prisma.university.count(),
    prisma.duplicateCandidate.count({ where: { status: "PENDING" } }),
    prisma.collectionJob.groupBy({ by: ["status"], where: { status: { in: ["QUEUED", "RUNNING"] } }, _count: { _all: true } }),
    prisma.collectionJob.count({ where: { status: "FAILED", finishedAt: { gte: since24h } } }),
    prisma.collectionJob.findFirst({ where: { status: "SUCCEEDED" }, orderBy: { finishedAt: "desc" }, select: { finishedAt: true, type: true } }),
    prisma.region.findMany({ orderBy: { priority: "asc" }, select: { id: true, name: true, _count: { select: { cities: true } } } }),
    prisma.externalListing.groupBy({ by: ["regionId"], _count: { _all: true } }),
    prisma.residence.groupBy({ by: ["regionId"], _count: { _all: true } }),
    prisma.$queryRaw<{ regionId: string; n: bigint }[]>`
      SELECT c."regionId", COUNT(u.id) AS n FROM "University" u JOIN "City" c ON c.id = u."cityId" GROUP BY c."regionId"`,
    prisma.housingSource.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  const cities = await prisma.city.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, regionId: true } });
  return {
    pause, sources, activeSources, listingsTotal, listingsPending, listingsAvailable, listingsRecent,
    residencesTotal, residencesPending, universities, duplicatesPending, jobsActive, jobsFailed24h, lastSuccess,
    regions, listingsByRegion, residencesByRegion, universitiesByRegion, activeSourceList, cities,
  };
}

export default async function CollecteOverview() {
  const {
    pause, sources, activeSources, listingsTotal, listingsPending, listingsAvailable, listingsRecent,
    residencesTotal, residencesPending, universities, duplicatesPending, jobsActive, jobsFailed24h, lastSuccess,
    regions, listingsByRegion, residencesByRegion, universitiesByRegion, activeSourceList, cities,
  } = await loadOverview();
  const byDecision = Object.fromEntries(sources.map((s) => [s.complianceDecision, s._count._all]));
  const sourcesTotal = sources.reduce((n, s) => n + s._count._all, 0);
  const active = Object.fromEntries(jobsActive.map((j) => [j.status, j._count._all]));
  const count = (rows: { regionId: string | null; _count: { _all: number } }[], id: string) => rows.find((r) => r.regionId === id)?._count._all ?? 0;
  const uniCount = (id: string) => Number(universitiesByRegion.find((r) => r.regionId === id)?.n ?? 0);

  return (
    <div>
      <PageTitle
        aside={
          <div className="flex gap-1.5 flex-wrap items-start">
            {pause.paused ? (
              <ActionButton action={resumeCollector} label="Reprendre la collecte" icon={<Play className="w-3 h-3" />} tone="success" />
            ) : null}
          </div>
        }
      >
        Pilotage de la collecte
      </PageTitle>

      {pause.paused && (
        <div className="bg-sand border border-sand-200 rounded-2xl p-5 flex items-center gap-4 mb-6">
          <Pause className="w-6 h-6 text-warning shrink-0" />
          <p className="font-semibold text-warning flex-1">
            Collecte en pause depuis le {formatDate(pause.since ? new Date(pause.since) : null, true)}
            {pause.reason ? ` : ${pause.reason}` : ""}. Seuls les tests de source s&apos;exécutent.
          </p>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        <MetricTile label={`Sources actives (sur ${sourcesTotal})`} value={activeSources} icon={<Database className="w-5 h-5" />} tone="info" href={adminHref({ tab: "sources", status: "active" })} />
        <MetricTile label="Sources à examiner" value={byDecision.PENDING_REVIEW ?? 0} icon={<ShieldCheck className="w-5 h-5" />} tone="warning" href={adminHref({ tab: "sources", status: "PENDING_REVIEW" })} />
        <MetricTile label="Annonces découvertes" value={listingsTotal} icon={<Layers className="w-5 h-5" />} tone="info" href="/admin/discovered-listings?status=all" />
        <MetricTile label="Brouillons à examiner" value={listingsPending} icon={<Hourglass className="w-5 h-5" />} tone="warning" href="/admin/discovered-listings" />
        <MetricTile label="Annonces disponibles" value={listingsAvailable} icon={<Activity className="w-5 h-5" />} tone="success" />
        <MetricTile label="Publiées depuis 7 jours" value={listingsRecent} icon={<Sparkles className="w-5 h-5" />} tone="success" />
        <MetricTile label={`Résidences (${residencesPending} à modérer)`} value={residencesTotal} icon={<Building2 className="w-5 h-5" />} tone="info" href={adminHref({ tab: "residences" })} />
        <MetricTile label="Universités et écoles" value={universities} icon={<GraduationCap className="w-5 h-5" />} tone="info" />
        <MetricTile label="Doublons à examiner" value={duplicatesPending} icon={<Copy className="w-5 h-5" />} tone="warning" href={adminHref({ tab: "duplicates" })} />
        <MetricTile label="Tâches en file / en cours" value={`${active.QUEUED ?? 0} / ${active.RUNNING ?? 0}`} icon={<RefreshCw className="w-5 h-5" />} tone="info" href={adminHref({ tab: "jobs" })} />
        <MetricTile label="Tâches échouées (24 h)" value={jobsFailed24h} icon={<AlertTriangle className="w-5 h-5" />} tone={jobsFailed24h ? "danger" : "neutral"} href={adminHref({ tab: "jobs", status: "FAILED" })} />
        <MetricTile
          label={lastSuccess ? `Dernière réussite : ${JOB_TYPE[lastSuccess.type]}` : "Aucune tâche réussie"}
          value={<span className="text-base">{formatDate(lastSuccess?.finishedAt, true)}</span>}
          icon={<Activity className="w-5 h-5" />}
          tone="neutral"
        />
      </div>

      <SectionCard title="Lancer une collecte">
        <ActionForm action={runScoped} submitLabel="Lancer" className="grid gap-4 md:grid-cols-4 items-end">
          <label className="block">
            <span className="field-label">Type</span>
            <select name="type" className="field" defaultValue="DISCOVER_LISTINGS">
              <option value="DISCOVER_LISTINGS">{JOB_TYPE.DISCOVER_LISTINGS}</option>
              <option value="DISCOVER_RESIDENCES">{JOB_TYPE.DISCOVER_RESIDENCES}</option>
              <option value="SYNC_UNIVERSITIES">{JOB_TYPE.SYNC_UNIVERSITIES}</option>
              <option value="VERIFY_LISTINGS">{JOB_TYPE.VERIFY_LISTINGS}</option>
            </select>
          </label>
          <label className="block">
            <span className="field-label">Source</span>
            <select name="sourceId" className="field" defaultValue="">
              <option value="">Toutes les sources actives</option>
              {activeSourceList.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="field-label">Région</span>
            <select name="regionId" className="field" defaultValue="">
              <option value="">Tout le Maroc</option>
              {regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="field-label">Ville (prioritaire sur la région)</span>
            <select name="cityId" className="field" defaultValue="">
              <option value="">Toutes</option>
              {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        </ActionForm>
      </SectionCard>

      <SectionCard title="Maintenance">
        <div className="flex gap-1.5 flex-wrap">
          <ActionButton action={runMaintenance.bind(null, "DEDUPE")} label="Détecter les doublons" icon={<Copy className="w-3 h-3" />} tone="info" />
          <ActionButton action={runMaintenance.bind(null, "RERANK")} label="Recalculer le classement" icon={<RefreshCw className="w-3 h-3" />} tone="info" />
          <ActionButton action={runMaintenance.bind(null, "REVIEW_STALE")} label="Revoir les anciennes annonces" icon={<Hourglass className="w-3 h-3" />} tone="info" />
          <ActionButton action={runMaintenance.bind(null, "REFRESH_COMPLIANCE")} label="Revoir la conformité des sources" icon={<ShieldCheck className="w-3 h-3" />} tone="info" />
          <ActionButton action={runMaintenance.bind(null, "DISCOVER_SOURCES")} label="Chercher de nouvelles sources" icon={<Search className="w-3 h-3" />} tone="info" />
        </div>
        {!pause.paused && (
          <div className="mt-6 max-w-md">
            <ActionForm action={pauseCollector} submitLabel="Mettre la collecte en pause">
              <label className="block">
                <span className="field-label">Motif de la pause (facultatif)</span>
                <input name="reason" className="field" maxLength={300} placeholder="Ex. : incident sur une source" />
              </label>
            </ActionForm>
          </div>
        )}
      </SectionCard>

      <SectionCard title="Couverture nationale par région">
        <AdminTable
          columns={[
            { label: "Région" },
            { label: "Villes", className: "hidden md:table-cell" },
            { label: "Annonces" },
            { label: "Résidences" },
            { label: "Universités", className: "hidden md:table-cell" },
          ]}
        >
          {regions.map((r) => {
            const n = count(listingsByRegion, r.id);
            const rn = count(residencesByRegion, r.id);
            return (
              <tr key={r.id} className="hover:bg-cloud transition-colors">
                <td className="px-6 py-4 font-medium text-ink">{r.name}</td>
                <td className="px-4 py-4 text-ink-soft hidden md:table-cell">{r._count.cities}</td>
                <td className="px-4 py-4">{n ? n : <Pill tone="warning">Aucune</Pill>}</td>
                <td className="px-4 py-4">{rn ? rn : <Pill tone="warning">Aucune</Pill>}</td>
                <td className="px-4 py-4 text-ink-soft hidden md:table-cell">{uniCount(r.id)}</td>
              </tr>
            );
          })}
        </AdminTable>
      </SectionCard>
    </div>
  );
}
