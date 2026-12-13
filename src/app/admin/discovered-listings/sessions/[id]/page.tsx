import Link from "next/link";
import { notFound } from "next/navigation";
import { Pause, Play, XCircle } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { controlSession } from "@/lib/actions/discovery";
import { measureSession, type SessionPlan, type SessionReport } from "@/lib/collector/sessions";
import { ActionButton } from "@/components/admin/ActionControls";
import { AdminTable, Fact, PageTitle, Pill, SectionCard, formatDate, hrefWith } from "@/components/admin/ui";
import { DRAFT, JOB_STATUS, JOB_TYPE, SESSION_STATUS } from "@/components/admin/collector/labels";
import DiscoveryShell from "@/components/admin/discovery/Shell";
import { DISCOVERY_BASE } from "@/components/admin/discovery/DraftCard";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function SessionReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-z0-9]{10,40}$/i.test(id)) notFound();
  const s = await prisma.collectionSession.findUnique({ where: { id } });
  if (!s) notFound();
  const [report, jobs] = await Promise.all([
    s.report ? Promise.resolve(s.report as unknown as SessionReport) : measureSession(s.id),
    prisma.collectionJob.findMany({ where: { sessionId: s.id }, orderBy: { createdAt: "asc" }, include: { source: { select: { name: true } } } }),
  ]);
  const plan = (s.plan ?? {}) as Partial<SessionPlan>;
  const st = SESSION_STATUS[s.status];
  const active = s.status === "RUNNING" || s.status === "PAUSED" || s.status === "ASSESSING";
  const reasons = Object.entries(report.rejectionReasons);

  return (
    <DiscoveryShell active="sessions">
      <Link href={`${DISCOVERY_BASE}/sessions`} className="text-xs text-ink-soft hover:text-ink">← Sessions de découverte</Link>
      <PageTitle
        aside={
          <div className="flex gap-1.5 flex-wrap items-start">
            {s.status === "PAUSED" && <ActionButton action={controlSession.bind(null, s.id, "RESUME")} label="Reprendre" icon={<Play className="w-3 h-3" />} tone="success" />}
            {(s.status === "RUNNING" || s.status === "ASSESSING") && <ActionButton action={controlSession.bind(null, s.id, "PAUSE")} label="Pause" icon={<Pause className="w-3 h-3" />} tone="neutral" />}
            {active && <ActionButton action={controlSession.bind(null, s.id, "CANCEL")} label="Annuler" icon={<XCircle className="w-3 h-3" />} tone="danger" confirm="Annuler cette session ?" />}
          </div>
        }
      >
        <span className="block mt-2">Session n° {s.number} — {s.label}</span>
      </PageTitle>

      <SectionCard title="Session" aside={<Pill tone={st.tone}>{st.label}</Pill>}>
        <dl className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Fact label="Identifiant">{s.id}</Fact>
          <Fact label="Déclenchement">{s.trigger === "SCHEDULED" ? "Planifiée" : `À la main (${s.triggeredBy})`}</Fact>
          <Fact label="Début">{formatDate(s.startedAt, true)}</Fact>
          <Fact label="Fin">{s.finishedAt ? formatDate(s.finishedAt, true) : null}</Fact>
          <Fact label="Durée">{report.durationSeconds != null ? `${Math.round(report.durationSeconds / 60)} min ${report.durationSeconds % 60} s` : null}</Fact>
          <Fact label="Mesuré le">{formatDate(new Date(report.measuredAt), true)}</Fact>
          <Fact label="Requêtes envoyées">{report.requests}</Fact>
          <Fact label="Tâches">{`${report.jobs.succeeded} réussie(s), ${report.jobs.failed} échouée(s), ${report.jobs.cancelled} annulée(s), ${report.jobs.active} en cours`}</Fact>
        </dl>
      </SectionCard>

      <SectionCard title="Résultats (mesurés dans la base de données)">
        <dl className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Fact label="Sources interrogées">{report.sourcesChecked.length}</Fact>
          <Fact label="Sources non accessibles">{report.sourcesNotAccessible.length}</Fact>
          <Fact label="URL d'annonces examinées">{report.urlsDiscovered}</Fact>
          <Fact label="Résultats du moteur de recherche">{report.searchResults}</Fact>
          <Fact label="Nouveaux brouillons">
            {report.newDrafts > 0 ? <Link href={hrefWith(DISCOVERY_BASE, { status: "all", session: s.id })} className="text-brand-600 hover:underline">{report.newDrafts}</Link> : 0}
          </Fact>
          <Fact label="Par état">{Object.entries(report.newDraftsByStatus).map(([k, v]) => `${DRAFT[k as keyof typeof DRAFT]?.label ?? k} : ${v}`).join(" · ") || null}</Fact>
          <Fact label="Annonces modifiées à la source">{report.updatedAdvertisements}</Fact>
          <Fact label="Annonces inchangées">{report.unchangedAdvertisements}</Fact>
          <Fact label="Éléments écartés">{report.rejectedItems}</Fact>
          <Fact label="Doublons">{`${report.duplicates.autoLinked} regroupé(s), ${report.duplicates.toReview} à examiner`}</Fact>
          <Fact label="Photos collectées">{report.imagesCollected}</Fact>
          <Fact label="Erreurs">{`${report.errors.length} tâche(s), ${report.itemErrors} élément(s)`}</Fact>
          <Fact label="Résidences">{`${report.residences.created} créée(s), ${report.residences.updated} mise(s) à jour, ${report.residences.unchanged} inchangée(s), ${report.residences.rejected} écartée(s)`}</Fact>
          <Fact label="Universités">{`${report.universities.created} créée(s), ${report.universities.updated} mise(s) à jour, ${report.universities.unchanged} inchangée(s)`}</Fact>
        </dl>
        {reasons.length > 0 && (
          <ul className="mt-4 space-y-1 text-xs text-ink-soft">
            {reasons.map(([k, v]) => <li key={k}>Écarté : {k} ({v})</li>)}
          </ul>
        )}
      </SectionCard>

      <SectionCard title="Sources interrogées">
        {report.sourcesChecked.length === 0 ? (
          <p className="text-sm text-ink-soft">Aucune.</p>
        ) : (
          <AdminTable columns={[{ label: "Source" }, { label: "Collectes" }, { label: "Requêtes" }, { label: "Résultat" }]}>
            {report.sourcesChecked.map((c) => (
              <tr key={c.source}>
                <td className="px-6 py-3 text-sm text-ink">{c.source}</td>
                <td className="px-4 py-3 text-xs text-ink-soft">{c.jobs.map((j) => JOB_TYPE[j as keyof typeof JOB_TYPE] ?? j).join(", ")}</td>
                <td className="px-4 py-3 text-xs text-ink-soft">{c.requests}</td>
                <td className="px-4 py-3 text-xs text-ink">{c.outcome}</td>
              </tr>
            ))}
          </AdminTable>
        )}
      </SectionCard>

      <SectionCard title="Sources non accessibles et pourquoi">
        {report.sourcesNotAccessible.length === 0 ? (
          <p className="text-sm text-ink-soft">Aucune pour ce périmètre.</p>
        ) : (
          <AdminTable columns={[{ label: "Source" }, { label: "Raison" }]}>
            {report.sourcesNotAccessible.map((n) => (
              <tr key={n.source}>
                <td className="px-6 py-3 text-sm text-ink whitespace-nowrap">{n.source}</td>
                <td className="px-4 py-3 text-xs text-ink-soft">{n.reason}</td>
              </tr>
            ))}
          </AdminTable>
        )}
        {(plan.deferred?.length ?? 0) > 0 && (
          <p className="mt-4 text-xs text-ink-soft">
            Reportées (leur intervalle minimal n&apos;était pas écoulé) : {plan.deferred!.map((d) => `${d.source} (dès le ${formatDate(new Date(d.nextDueAt), true)})`).join(", ")}.
          </p>
        )}
        {(plan.notes?.length ?? 0) > 0 && <p className="mt-2 text-xs text-ink-soft">{plan.notes!.join(" ")}</p>}
      </SectionCard>

      <SectionCard title={`Tâches (${jobs.length})`}>
        {jobs.length === 0 ? (
          <p className="text-sm text-ink-soft">Aucune tâche : rien n&apos;était accessible pour ce périmètre.</p>
        ) : (
          <AdminTable columns={[{ label: "Tâche" }, { label: "Statut" }, { label: "Progression", className: "hidden md:table-cell" }, { label: "Erreur", className: "hidden md:table-cell" }]}>
            {jobs.map((j) => (
              <tr key={j.id}>
                <td className="px-6 py-3 text-sm text-ink">{JOB_TYPE[j.type]}<span className="block text-xs text-ink-soft">{j.source?.name ?? "—"}</span></td>
                <td className="px-4 py-3"><Pill tone={JOB_STATUS[j.status].tone}>{JOB_STATUS[j.status].label}</Pill></td>
                <td className="px-4 py-3 text-xs text-ink-soft hidden md:table-cell">{j.progressTotal ? `${j.progressDone} / ${j.progressTotal}` : j.progressDone || "—"}{j.attempts ? ` · ${j.attempts} échec(s)` : ""}</td>
                <td className="px-4 py-3 text-xs text-ink-soft hidden md:table-cell break-words">{j.lastError ?? ""}</td>
              </tr>
            ))}
          </AdminTable>
        )}
      </SectionCard>
    </DiscoveryShell>
  );
}
