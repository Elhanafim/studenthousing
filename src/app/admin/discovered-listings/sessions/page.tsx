import Link from "next/link";
import { History, Pause, Play, XCircle } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { controlSession, saveSchedulerSettings, startDiscoverySession } from "@/lib/actions/discovery";
import { buildSearchQueries } from "@/lib/collector/geo/queries";
import { SESSION_MODES, measureSession, type SessionReport } from "@/lib/collector/sessions";
import { getPauseState, getScheduler, searchLeadsConfig } from "@/lib/collector/settings";
import { ActionButton, ActionForm } from "@/components/admin/ActionControls";
import { AdminTable, EmptyBlock, PageTitle, Pager, Pill, SectionCard, adminHref, formatDate, hrefWith } from "@/components/admin/ui";
import { SESSION_STATUS } from "@/components/admin/collector/labels";
import DiscoveryShell from "@/components/admin/discovery/Shell";
import { DISCOVERY_BASE } from "@/components/admin/discovery/DraftCard";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const PAGE_SIZE = 50;
const SESSIONS = `${DISCOVERY_BASE}/sessions`;

export default async function SessionsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const page = Math.max(1, Number((await searchParams).page) || 1);
  const [scheduler, pause, sources, regions, cities, rows] = await Promise.all([
    getScheduler(),
    getPauseState(),
    prisma.housingSource.findMany({ orderBy: [{ isActive: "desc" }, { name: "asc" }], select: { id: true, name: true, isActive: true, complianceDecision: true } }),
    prisma.region.findMany({ orderBy: { priority: "asc" }, select: { id: true, name: true } }),
    prisma.city.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.collectionSession.findMany({ orderBy: { startedAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE + 1 }),
  ]);
  const sessions = rows.slice(0, PAGE_SIZE);
  // A session still running has no stored report yet: measure it now.
  const reports = new Map<string, SessionReport>(
    await Promise.all(
      sessions.map(async (s) => [s.id, (s.report as unknown as SessionReport | null) ?? (await measureSession(s.id))] as const),
    ),
  );
  const search = searchLeadsConfig();
  const queries = buildSearchQueries();
  const byLang = (lang: string) => queries.filter((q) => q.lang === lang).length;
  const runnable = sources.filter((s) => s.isActive && s.complianceDecision === "APPROVED").length;

  return (
    <DiscoveryShell active="sessions">
      <PageTitle>Sessions de découverte</PageTitle>

      {pause.paused && (
        <div className="bg-sand border border-sand-200 rounded-2xl p-5 flex items-center gap-4 mb-6">
          <Pause className="w-6 h-6 text-warning shrink-0" aria-hidden="true" />
          <p className="font-semibold text-warning flex-1">
            Toute la collecte est en pause{pause.reason ? ` : ${pause.reason}` : ""}. Reprenez-la dans{" "}
            <Link href={adminHref({ tab: "collecte" })} className="underline">Pilotage</Link> pour lancer une session.
          </p>
        </div>
      )}

      <SectionCard title="Lancer une session">
        <p className="text-sm text-ink-soft mb-4">
          {runnable} source(s) sur {sources.length} peuvent être interrogées. Les autres sont listées dans le rapport de chaque session, avec la raison.
          Ce qu&apos;elle trouve est publié automatiquement ou attend votre décision, selon le réglage de publication (Annonces découvertes).
        </p>
        <div className="mb-6">
          <ActionForm action={startDiscoverySession} submitLabel="Lancer une nouvelle session de découverte">
            <input type="hidden" name="mode" value="ALL" />
          </ActionForm>
        </div>
        <ActionForm action={startDiscoverySession} submitLabel="Lancer cette session" className="grid gap-4 md:grid-cols-5 items-end">
          <label className="block">
            <span className="field-label">Périmètre</span>
            <select name="mode" className="field" defaultValue="LISTINGS">
              {Object.entries(SESSION_MODES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="field-label">Source (« Une source »)</span>
            <select name="sourceId" className="field" defaultValue="">
              <option value="">—</option>
              {sources.map((s) => <option key={s.id} value={s.id}>{s.name}{s.isActive ? "" : " (non accessible)"}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="field-label">Ville (« Une ville »)</span>
            <select name="cityId" className="field" defaultValue="">
              <option value="">—</option>
              {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="field-label">Région (« Une région »)</span>
            <select name="regionId" className="field" defaultValue="">
              <option value="">—</option>
              {regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="field-label">Jours (« Annonces récentes »)</span>
            <input name="recentDays" type="number" min={1} max={30} defaultValue={7} className="field" />
          </label>
        </ActionForm>
      </SectionCard>

      <SectionCard title="Planification automatique" aside={<Pill tone={scheduler.enabled ? "success" : "neutral"}>{scheduler.enabled ? "Activée" : "Désactivée"}</Pill>}>
        <p className="text-sm text-ink-soft mb-4">
          Un passage planifié a lieu toutes les 15 minutes sur le serveur (et en continu avec le worker). Il lance les sessions dues ;
          chaque source garde son propre intervalle minimal. La publication suit le même réglage que les sessions lancées à la main.
        </p>
        <ActionForm action={saveSchedulerSettings} submitLabel="Enregistrer la planification" className="grid gap-4 md:grid-cols-4 items-end">
          <label className="flex items-center gap-3 text-sm text-ink md:col-span-4">
            <input type="checkbox" name="enabled" defaultChecked={scheduler.enabled} className="h-5 w-5 accent-terracotta" />
            Activer les sessions planifiées
          </label>
          <label className="block">
            <span className="field-label">Toutes les annonces : toutes les … heures (6 à 168)</span>
            <input name="listingsEveryHours" type="number" min={6} max={168} defaultValue={scheduler.listingsEveryHours} className="field" required />
          </label>
          <label className="block">
            <span className="field-label">Annonces récentes : toutes les … heures (6 à 24)</span>
            <input name="recentEveryHours" type="number" min={6} max={24} defaultValue={scheduler.recentEveryHours} className="field" required />
          </label>
          <label className="block">
            <span className="field-label">Résidences : tous les … jours (1 à 30)</span>
            <input name="residencesEveryDays" type="number" min={1} max={30} defaultValue={scheduler.residencesEveryDays} className="field" required />
          </label>
          <label className="block">
            <span className="field-label">Re-vérifier les brouillons : tous les … jours</span>
            <input name="reverifyDraftsEveryDays" type="number" min={1} max={30} defaultValue={scheduler.reverifyDraftsEveryDays} className="field" required />
          </label>
        </ActionForm>
      </SectionCard>

      <SectionCard title="Recherche d'annonces sur le web" aside={<Pill tone={search.configured ? "success" : "warning"}>{search.configured ? "Configurée" : "Non configurée"}</Pill>}>
        <p className="text-sm text-ink mb-2">
          {queries.length} requêtes générées pour les villes universitaires et leurs quartiers étudiants : {byLang("fr")} en français, {byLang("ar")} en arabe, {byLang("en")} en anglais.
          L&apos;agent n&apos;envoie que les requêtes au moteur de recherche ; il ne contacte pas les sites des annonces trouvées.
        </p>
        {!search.configured && <p className="text-sm text-warning">{search.reason}</p>}
        <p className="text-xs text-ink-soft mt-2">Exemples : {queries.slice(0, 2).concat(queries.filter((q) => q.lang === "ar").slice(0, 1), queries.filter((q) => q.lang === "en").slice(0, 1)).map((q) => `« ${q.q} »`).join(", ")}.</p>
      </SectionCard>

      {sessions.length === 0 ? (
        <EmptyBlock icon={<History className="w-10 h-10 text-line-soft" />}>Aucune session pour l&apos;instant.</EmptyBlock>
      ) : (
        <AdminTable
          columns={[
            { label: "Session" },
            { label: "Statut" },
            { label: "Début / fin", className: "hidden lg:table-cell" },
            { label: "Sources", className: "hidden md:table-cell" },
            { label: "Résultats" },
            { label: "Actions" },
          ]}
        >
          {sessions.map((s) => {
            const r = reports.get(s.id)!;
            const st = SESSION_STATUS[s.status];
            const active = s.status === "RUNNING" || s.status === "PAUSED" || s.status === "ASSESSING";
            return (
              <tr key={s.id} className="hover:bg-cloud transition-colors">
                <td className="px-6 py-4">
                  <Link href={`${SESSIONS}/${s.id}`} className="font-medium text-ink hover:text-brand-600">n° {s.number} — {s.label}</Link>
                  <p className="text-xs text-ink-soft">{s.trigger === "SCHEDULED" ? "Planifiée" : "Lancée à la main"}</p>
                </td>
                <td className="px-4 py-4"><Pill tone={st.tone}>{st.label}</Pill></td>
                <td className="px-4 py-4 text-xs text-ink-soft hidden lg:table-cell whitespace-nowrap">
                  {formatDate(s.startedAt, true)}<span className="block">{s.finishedAt ? formatDate(s.finishedAt, true) : "—"}</span>
                </td>
                <td className="px-4 py-4 text-xs text-ink-soft hidden md:table-cell">
                  {r.sourcesChecked.length} interrogée(s)<span className="block">{r.sourcesNotAccessible.length} non accessible(s)</span>
                </td>
                <td className="px-4 py-4 text-xs text-ink">
                  {r.urlsDiscovered} URL · {r.newDrafts} brouillon(s)
                  <span className="block text-ink-soft">
                    {r.duplicates.autoLinked + r.duplicates.toReview} doublon(s) · {r.imagesCollected} photo(s) · {r.errors.length} erreur(s)
                  </span>
                </td>
                <td className="px-4 py-4">
                  <div className="flex gap-1.5 flex-wrap max-w-[220px]">
                    {s.status === "PAUSED" && <ActionButton action={controlSession.bind(null, s.id, "RESUME")} label="Reprendre" icon={<Play className="w-3 h-3" />} tone="success" />}
                    {(s.status === "RUNNING" || s.status === "ASSESSING") && <ActionButton action={controlSession.bind(null, s.id, "PAUSE")} label="Pause" icon={<Pause className="w-3 h-3" />} tone="neutral" />}
                    {active && <ActionButton action={controlSession.bind(null, s.id, "CANCEL")} label="Annuler" icon={<XCircle className="w-3 h-3" />} tone="danger" confirm="Annuler cette session ? Ses tâches en attente sont annulées." />}
                  </div>
                </td>
              </tr>
            );
          })}
        </AdminTable>
      )}
      <Pager page={page} hasNext={rows.length > PAGE_SIZE} hrefFor={(p) => hrefWith(SESSIONS, { page: p })} />
    </DiscoveryShell>
  );
}
