import Link from "next/link";
import {
  AlertTriangle, Archive, CalendarClock, CheckCircle2, Copy, Hourglass, Image as ImageIcon, ImageOff, Inbox, Layers,
  Hand, Plus, RefreshCw, XCircle, Zap,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { bulkDecision, setAutoPublication, startDiscoverySession } from "@/lib/actions/discovery";
import { getAutoPublish } from "@/lib/collector/settings";
import {
  DRAFT_FILTERS, FRESHNESS_FILTERS, draftFilter, findDrafts, loadDiscoveryStats, type DraftQuery,
} from "@/lib/queries/discovery";
import { ActionButton, ActionForm } from "@/components/admin/ActionControls";
import { ACTION_BUTTON, ACTION_TONE, EmptyBlock, FilterChips, MetricTile, PageTitle, Pager, Pill, SectionCard, formatDate, hrefWith } from "@/components/admin/ui";
import { SESSION_STATUS } from "@/components/admin/collector/labels";
import DiscoveryShell from "@/components/admin/discovery/Shell";
import DraftCard, { DISCOVERY_BASE } from "@/components/admin/discovery/DraftCard";

export const dynamic = "force-dynamic";
// Sessions started here continue after the response (src/lib/actions/discovery.ts).
export const maxDuration = 300;

const KEYS = ["status", "fresh", "sourceId", "cityId", "regionId", "origin", "images", "dup", "verify", "changed", "session", "q", "sort"] as const;

export default async function DiscoveredListingsPage({ searchParams }: { searchParams: Promise<DraftQuery> }) {
  const raw = await searchParams;
  const f: DraftQuery = Object.fromEntries(KEYS.map((k) => [k, typeof raw[k] === "string" ? raw[k]!.slice(0, 120) : undefined]));
  f.page = raw.page;
  const status = draftFilter(f.status);
  const [stats, { rows, hasNext, page }, sources, regions, cities, active, auto] = await Promise.all([
    loadDiscoveryStats(),
    findDrafts(f),
    prisma.housingSource.findMany({ where: { externalListings: { some: {} } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.region.findMany({ orderBy: { priority: "asc" }, select: { id: true, name: true } }),
    prisma.city.findMany({ where: { externalListings: { some: {} } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.collectionSession.findMany({ where: { status: { in: ["RUNNING", "PAUSED", "ASSESSING"] } }, orderBy: { startedAt: "desc" }, take: 5 }),
    getAutoPublish(),
  ]);
  const autoBy = auto.byUserId ? await prisma.user.findUnique({ where: { id: auto.byUserId }, select: { name: true, email: true } }) : null;
  const base = { ...f, page: undefined };
  const href = (p: Partial<DraftQuery>) => hrefWith(DISCOVERY_BASE, { ...p });

  return (
    <DiscoveryShell active="discovered">
      <PageTitle
        aside={
          <div className="flex gap-2 flex-wrap items-start">
            <Link href={`${DISCOVERY_BASE}/new`} className={`${ACTION_BUTTON} ${ACTION_TONE.neutral}`}>
              <Plus className="w-3 h-3" aria-hidden="true" /> Ajouter une annonce
            </Link>
          </div>
        }
      >
        Annonces découvertes
      </PageTitle>

      <p className="text-sm text-ink-soft mb-6 max-w-3xl">
        {auto.enabled
          ? "Publication automatique : après chaque collecte, l'agent publie ce qui passe les contrôles (annonce complète si la source le permet, carte de découverte sinon). Ce que vous rejetez, archivez, retirez ou renvoyez en correction n'est jamais republié automatiquement."
          : "Publication manuelle : l'agent prépare des brouillons, et une annonce n'apparaît sur le site qu'après votre clic sur « Publier »."}{" "}
        Dans les deux cas, la base de données refuse toute publication sans compte administrateur.
      </p>

      <SectionCard
        title="Agent de découverte"
        aside={<Link href={`${DISCOVERY_BASE}/sessions`} className="text-xs text-brand-600 hover:underline">Sessions, planification et historique →</Link>}
      >
        <div className="flex flex-wrap items-center gap-2 mb-5">
          <Pill tone={auto.enabled ? "success" : "neutral"}>{auto.enabled ? "Publication automatique" : "Publication manuelle"}</Pill>
          <span className="text-xs text-ink-soft">
            {auto.enabled
              ? autoBy
                ? `Activée par ${autoBy.name ?? autoBy.email} le ${formatDate(auto.since ? new Date(auto.since) : null, true)}.`
                : "Activée par défaut, au nom du premier compte administrateur."
              : `Désactivée${auto.since ? ` le ${formatDate(new Date(auto.since), true)}` : ""}.`}
          </span>
          {auto.enabled ? (
            <ActionButton action={setAutoPublication.bind(null, false)} label="Revenir à la publication manuelle" icon={<Hand className="w-3 h-3" />} tone="neutral" />
          ) : (
            <ActionButton action={setAutoPublication.bind(null, true)} label="Publier automatiquement" icon={<Zap className="w-3 h-3" />} tone="success" confirm="Publier automatiquement tout ce que l'agent collecte et qui passe les contrôles, y compris ce qui attend déjà ?" />
          )}
        </div>
        <div className="flex flex-wrap items-start gap-6">
          <ActionForm action={startDiscoverySession} submitLabel="Lancer une nouvelle session de découverte" className="space-y-3">
            <input type="hidden" name="mode" value="ALL" />
            <p className="text-xs text-ink-soft max-w-sm">Toutes les sources accessibles, et le moteur de recherche s&apos;il est configuré. Les autres choix (une source, une ville, une région, les annonces récentes…) sont dans « Sessions ».</p>
          </ActionForm>
          {active.length > 0 && (
            <ul className="space-y-2 text-sm">
              {active.map((s) => (
                <li key={s.id} className="flex items-center gap-2 flex-wrap">
                  <Pill tone={SESSION_STATUS[s.status].tone}>{SESSION_STATUS[s.status].label}</Pill>
                  <Link href={`${DISCOVERY_BASE}/sessions/${s.id}`} className="text-ink hover:text-brand-600">
                    Session n° {s.number} — {s.label}
                  </Link>
                  <span className="text-xs text-ink-soft">depuis le {formatDate(s.startedAt, true)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </SectionCard>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        <MetricTile label="Annonces découvertes" value={stats.total} icon={<Layers className="w-5 h-5" />} tone="info" href={href({ status: "all" })} />
        <MetricTile label="Nouvelles aujourd'hui" value={stats.newToday} icon={<CalendarClock className="w-5 h-5" />} tone="info" href={href({ status: "all", sort: "discovered" })} />
        <MetricTile label="Nouvelles cette semaine" value={stats.newWeek} icon={<CalendarClock className="w-5 h-5" />} tone="info" href={href({ status: "all", sort: "discovered" })} />
        <MetricTile label="Brouillons non publiés" value={stats.unpublished} icon={<Inbox className="w-5 h-5" />} tone="warning" href={href({ status: "todo" })} />
        <MetricTile label="Prêtes pour revue" value={stats.ready} icon={<Hourglass className="w-5 h-5" />} tone="warning" href={href({ status: "ready" })} />
        <MetricTile label="À vérifier" value={stats.toVerify} icon={<RefreshCw className="w-5 h-5" />} tone="warning" href={href({ status: "all", verify: "1" })} />
        <MetricTile label="Doublons à examiner" value={stats.duplicates} icon={<Copy className="w-5 h-5" />} tone="warning" href="/admin?tab=duplicates" />
        <MetricTile label="Publiées modifiées à la source" value={stats.changedPublished} icon={<AlertTriangle className="w-5 h-5" />} tone={stats.changedPublished ? "danger" : "neutral"} href={href({ status: "published", changed: "1" })} />
        <MetricTile label="Avec photos" value={stats.withImages} icon={<ImageIcon className="w-5 h-5" />} tone="neutral" href={href({ status: "all", images: "with" })} />
        <MetricTile label="Sans photos" value={stats.withoutImages} icon={<ImageOff className="w-5 h-5" />} tone="neutral" href={href({ status: "all", images: "without" })} />
        <MetricTile label={`Publiées depuis 7 jours (${stats.published} au total)`} value={stats.recentlyPublished} icon={<CheckCircle2 className="w-5 h-5" />} tone="success" href={href({ status: "published" })} />
        <MetricTile label="Rejetées" value={stats.rejected} icon={<XCircle className="w-5 h-5" />} tone="neutral" href={href({ status: "rejected" })} />
      </div>

      <FilterChips items={Object.entries(DRAFT_FILTERS).map(([k, v]) => ({ href: href({ ...base, status: k }), label: v.label, active: status === k }))} />

      <form action={DISCOVERY_BASE} className="grid gap-4 md:grid-cols-5 items-end mb-6">
        <input type="hidden" name="status" value={status} />
        <label className="block md:col-span-2">
          <span className="field-label">Titre, adresse ou quartier</span>
          <input name="q" className="field" defaultValue={f.q ?? ""} maxLength={100} />
        </label>
        <label className="block">
          <span className="field-label">Publication à la source</span>
          <select name="fresh" className="field" defaultValue={f.fresh ?? ""}>
            <option value="">Toutes les dates</option>
            {Object.entries(FRESHNESS_FILTERS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="field-label">Source</span>
          <select name="sourceId" className="field" defaultValue={f.sourceId ?? ""}>
            <option value="">Toutes</option>
            {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="field-label">Origine</span>
          <select name="origin" className="field" defaultValue={f.origin ?? ""}>
            <option value="">Toutes</option>
            <option value="COLLECTOR">Collecte (source approuvée)</option>
            <option value="SEARCH_LEAD">Moteur de recherche</option>
            <option value="MANUAL">Saisie manuelle</option>
          </select>
        </label>
        <label className="block">
          <span className="field-label">Région</span>
          <select name="regionId" className="field" defaultValue={f.regionId ?? ""}>
            <option value="">Tout le Maroc</option>
            {regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="field-label">Ville</span>
          <select name="cityId" className="field" defaultValue={f.cityId ?? ""}>
            <option value="">Toutes</option>
            {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="field-label">Photos</span>
          <select name="images" className="field" defaultValue={f.images ?? ""}>
            <option value="">Avec ou sans</option>
            <option value="with">Avec photos</option>
            <option value="without">Sans photos</option>
          </select>
        </label>
        <label className="block">
          <span className="field-label">À traiter</span>
          <select name="dup" className="field" defaultValue={f.dup ?? ""}>
            <option value="">Tout</option>
            <option value="1">Doublons possibles</option>
          </select>
        </label>
        <label className="block">
          <span className="field-label">Tri</span>
          <select name="sort" className="field" defaultValue={f.sort ?? ""}>
            <option value="">Publication à la source, récentes d&apos;abord</option>
            <option value="discovered">Découverte par l&apos;agent, récentes d&apos;abord</option>
            <option value="price">Loyer croissant</option>
            <option value="quality">Complétude décroissante</option>
          </select>
        </label>
        <div className="md:col-span-5 flex gap-2 flex-wrap">
          <button type="submit" className="btn btn-outline">Filtrer</button>
          {f.verify === "1" && <input type="hidden" name="verify" value="1" />}
          {f.changed === "1" && <input type="hidden" name="changed" value="1" />}
          {f.session && <input type="hidden" name="session" value={f.session} />}
        </div>
      </form>

      {rows.length > 0 && (
        <SectionCard title="Actions groupées sur les annonces cochées">
          <ActionForm id="bulk-form" action={bulkDecision} submitLabel="Appliquer aux annonces cochées" className="grid gap-4 md:grid-cols-4 items-end">
            <label className="block">
              <span className="field-label">Action</span>
              <select name="bulkAction" className="field" defaultValue="REQUEST_VERIFICATION">
                <option value="REQUEST_VERIFICATION">Demander une vérification</option>
                <option value="APPROVE">Approuver (sans publier)</option>
                <option value="PUBLISH">Publier</option>
                <option value="ARCHIVE">Archiver</option>
                <option value="REJECT">Rejeter</option>
              </select>
            </label>
            <label className="block">
              <span className="field-label">Mode de publication</span>
              <select name="mode" className="field" defaultValue="">
                <option value="">Le mode autorisé de chaque annonce</option>
                <option value="DISCOVERY_CARD">Carte de découverte</option>
                <option value="FULL_LISTING">Annonce complète</option>
              </select>
            </label>
            <label className="block">
              <span className="field-label">Pour publier ou approuver : nombre d&apos;annonces cochées</span>
              <input name="confirmCount" type="number" min={0} max={100} className="field" />
            </label>
            <label className="block">
              <span className="field-label">Note (facultatif)</span>
              <input name="note" className="field" maxLength={500} />
            </label>
            <label className="flex items-center gap-3 text-sm text-ink md:col-span-4">
              <input type="checkbox" name="acknowledgeWarnings" className="h-5 w-5 accent-terracotta" />
              J&apos;ai lu les avertissements des annonces cochées (chacune est vérifiée à nouveau avant publication)
            </label>
          </ActionForm>
        </SectionCard>
      )}

      {rows.length === 0 ? (
        <EmptyBlock icon={<Archive className="w-10 h-10 text-line-soft" />}>
          Aucune annonce avec ces filtres. Lancez une session de découverte ou{" "}
          <Link href={`${DISCOVERY_BASE}/new`} className="text-brand-600 hover:underline">ajoutez une annonce</Link>.
        </EmptyBlock>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {rows.map((l) => <DraftCard key={l.id} l={l} />)}
        </div>
      )}

      <Pager page={page} hasNext={hasNext} hrefFor={(p) => href({ ...base, page: String(p) })} />

      <p className="mt-8 text-xs text-ink-soft">
        « Publiée à la source » est la date que donne la source ; « découverte » est le moment où l&apos;agent a vu l&apos;annonce. L&apos;une ne remplace jamais l&apos;autre.
      </p>
    </DiscoveryShell>
  );
}
