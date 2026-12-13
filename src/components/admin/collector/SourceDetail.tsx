import Link from "next/link";
import { notFound } from "next/navigation";
import { FlaskConical, Pause, Play, Power } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { adapterExists, ADAPTERS } from "@/lib/collector/adapters";
import { evaluateCompliance } from "@/lib/collector/compliance";
import { runSource, saveSource, setSourceActive, testSource } from "@/lib/actions/collector";
import { ActionButton, ActionForm } from "../ActionControls";
import { AdminTable, Fact, PageTitle, Pill, SectionCard, adminHref, formatDate } from "../ui";
import {
  API_AVAILABILITY, CATEGORY, CONTENT, DECISION, IMAGES, JOB_STATUS, JOB_TYPE, LOG_LEVEL, METHOD, PERMISSION, ROBOTS, TERMS,
} from "./labels";

function Select({ name, label, value, options }: { name: string; label: string; value: string; options: Record<string, string> }) {
  return (
    <label className="block">
      <span className="field-label">{label}</span>
      <select name={name} className="field" defaultValue={value}>
        {Object.entries(options).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

function Text({ name, label, value, type = "text", ...rest }: { name: string; label: string; value: string | number | null; type?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "name" | "type">) {
  return (
    <label className="block">
      <span className="field-label">{label}</span>
      <input name={name} type={type} className="field" defaultValue={value ?? ""} {...rest} />
    </label>
  );
}

function Area({ name, label, value, rows = 3 }: { name: string; label: string; value: string | null; rows?: number }) {
  return (
    <label className="block md:col-span-2">
      <span className="field-label">{label}</span>
      <textarea name={name} className="field" rows={rows} defaultValue={value ?? ""} />
    </label>
  );
}

export default async function SourceDetail({ id }: { id: string }) {
  const source = await prisma.housingSource.findUnique({
    where: { id },
    include: {
      permissions: { orderBy: { createdAt: "desc" }, take: 30 },
      jobs: { orderBy: { createdAt: "desc" }, take: 10 },
      logs: { where: { level: { in: ["WARN", "ERROR"] } }, orderBy: { createdAt: "desc" }, take: 15 },
      _count: { select: { externalListings: true, residences: true, universities: true } },
    },
  });
  if (!source) notFound();
  const lastTest = await prisma.collectionJob.findFirst({
    where: { sourceId: id, type: "TEST_SOURCE", status: { in: ["SUCCEEDED", "FAILED"] } },
    orderBy: { finishedAt: "desc" },
    select: { finishedAt: true, status: true, stats: true, lastError: true },
  });
  const live = evaluateCompliance(source, adapterExists);
  const d = DECISION[source.complianceDecision];
  const runType = source.adapterKey === "wikidata-universities" ? "SYNC_UNIVERSITIES" : source.adapterKey === "osm-overpass" || source.adapterKey === "residence-website" ? "DISCOVER_RESIDENCES" : "DISCOVER_LISTINGS";

  return (
    <div>
      <Link href={adminHref({ tab: "sources" })} className="text-xs text-ink-soft hover:text-ink">← Toutes les sources</Link>
      <PageTitle
        aside={
          <div className="flex gap-1.5 flex-wrap items-start">
            {source.complianceDecision !== "BLOCKED" && (
              <ActionButton action={testSource.bind(null, source.id)} label="Tester" icon={<FlaskConical className="w-3 h-3" />} tone="neutral" />
            )}
            {source.isActive && (
              <ActionButton action={runSource.bind(null, source.id, runType)} label="Lancer maintenant" icon={<Play className="w-3 h-3" />} tone="success" />
            )}
            {source.isActive ? (
              <ActionButton action={setSourceActive.bind(null, source.id, false)} label="Désactiver" icon={<Pause className="w-3 h-3" />} tone="danger" />
            ) : (
              <ActionButton action={setSourceActive.bind(null, source.id, true)} label="Activer" icon={<Power className="w-3 h-3" />} tone="info" />
            )}
          </div>
        }
      >
        <span className="block mt-2">{source.name}</span>
      </PageTitle>

      <SectionCard title="Conformité" aside={<div className="flex gap-1.5"><Pill tone={d.tone}>{d.label}</Pill>{source.isActive && <Pill tone="info">Active</Pill>}</div>}>
        <ul className="text-sm text-ink space-y-1 list-disc pl-5">
          {live.reasons.map((r) => <li key={r}>{r}</li>)}
        </ul>
        {live.decision !== source.complianceDecision && (
          <p className="text-xs text-warning mt-3">
            La revue enregistrée donne aujourd&apos;hui « {DECISION[live.decision].label} » : elle sera appliquée au prochain enregistrement ou à la prochaine exécution.
          </p>
        )}
        <dl className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-5">
          <Fact label="Annonces">{source._count.externalListings}</Fact>
          <Fact label="Résidences">{source._count.residences}</Fact>
          <Fact label="Universités">{source._count.universities}</Fact>
          <Fact label="Exécutions (échecs)">{`${source.totalRuns} (${source.failedRuns})`}</Fact>
          <Fact label="Dernière réussite">{formatDate(source.lastSuccessAt, true)}</Fact>
          <Fact label="Dernier échec">{formatDate(source.lastFailureAt, true)}</Fact>
          <Fact label="Éléments par exécution">{source.avgItemsPerRun.toFixed(1)}</Fact>
          <Fact label="Dernier message d'échec">{source.lastFailureMessage}</Fact>
        </dl>
      </SectionCard>

      {lastTest && (
        <SectionCard title={`Dernier test — ${formatDate(lastTest.finishedAt, true)}`} aside={<Pill tone={JOB_STATUS[lastTest.status].tone}>{JOB_STATUS[lastTest.status].label}</Pill>}>
          {lastTest.lastError && <p className="text-sm text-danger mb-3">{lastTest.lastError}</p>}
          <pre className="text-xs text-ink bg-cloud rounded-xl p-4 overflow-x-auto whitespace-pre-wrap break-words max-h-96">
            {JSON.stringify(lastTest.stats, null, 2)}
          </pre>
        </SectionCard>
      )}

      <SectionCard title="Revue et réglages">
        <ActionForm action={saveSource} submitLabel="Enregistrer" className="grid gap-4 md:grid-cols-2">
          <input type="hidden" name="sourceId" value={source.id} />
          <Text name="name" label="Nom" value={source.name} required maxLength={120} />
          <Text name="websiteUrl" label="Site web" value={source.websiteUrl} type="url" required />
          <Select name="category" label="Catégorie" value={source.category} options={CATEGORY} />
          <Select name="acquisitionMethod" label="Méthode d'acquisition" value={source.acquisitionMethod} options={METHOD} />
          <Select name="adapterKey" label="Adaptateur" value={source.adapterKey ?? ""} options={{ "": "Aucun", ...Object.fromEntries(Object.keys(ADAPTERS).map((k) => [k, k])) }} />
          <Select name="apiAvailability" label="API" value={source.apiAvailability} options={API_AVAILABILITY} />
          <Select name="permissionStatus" label="Autorisation" value={source.permissionStatus} options={PERMISSION} />
          <Select name="termsStatus" label="Conditions d'utilisation" value={source.termsStatus} options={TERMS} />
          <Area name="permissionEvidence" label="Preuve de l'autorisation (référence de l'accord, date, contact, licence)" value={source.permissionEvidence} />
          <Text name="termsUrl" label="Page des conditions" value={source.termsUrl} type="url" placeholder="https://" />
          <Select name="robotsStatus" label="robots.txt" value={source.robotsStatus} options={ROBOTS} />
          <Area name="termsNotes" label="Notes sur les conditions" value={source.termsNotes} />
          <Area name="robotsNotes" label="Notes sur robots.txt" value={source.robotsNotes} rows={2} />
          <Select name="contentPolicy" label="Reprise du texte" value={source.contentPolicy} options={CONTENT} />
          <Select name="imagePolicy" label="Photos" value={source.imagePolicy} options={IMAGES} />
          <Text name="trustLevel" label="Confiance (0–100)" value={source.trustLevel} type="number" min={0} max={100} />
          <Text name="supportedCities" label="Villes couvertes (slugs séparés par des virgules ; vide = tout le Maroc)" value={source.supportedCities.join(", ")} />
          <Text name="discoveryIntervalMinutes" label="Collecte toutes les (minutes)" value={source.discoveryIntervalMinutes} type="number" min={60} />
          <Text name="verifyIntervalMinutes" label="Vérification toutes les (minutes)" value={source.verifyIntervalMinutes} type="number" min={60} />
          <Text name="minRequestIntervalMs" label="Délai entre deux requêtes (ms)" value={source.minRequestIntervalMs} type="number" min={1000} />
          <Text name="maxRequestsPerRun" label="Requêtes par exécution (maximum)" value={source.maxRequestsPerRun} type="number" min={1} />
          <Area name="config" label="Configuration de l'adaptateur (JSON)" value={source.config ? JSON.stringify(source.config, null, 2) : null} rows={6} />
          <Area name="notes" label="Notes internes" value={source.notes} />
          <label className="flex items-center gap-3 md:col-span-2 text-sm text-ink">
            <input type="checkbox" name="autoApprove" defaultChecked={source.autoApprove} className="h-5 w-5 accent-terracotta" />
            Publier ses annonces sans modération (réservé aux partenaires sous accord)
          </label>
        </ActionForm>
      </SectionCard>

      <SectionCard title="Historique des revues">
        {source.permissions.length === 0 ? (
          <p className="text-sm text-ink-soft">Aucune revue enregistrée.</p>
        ) : (
          <AdminTable columns={[{ label: "Date" }, { label: "Revue" }, { label: "Résultat" }, { label: "Notes", className: "hidden md:table-cell" }]}>
            {source.permissions.map((p) => (
              <tr key={p.id}>
                <td className="px-6 py-3 text-xs text-ink-soft whitespace-nowrap">{formatDate(p.createdAt, true)}</td>
                <td className="px-4 py-3 text-xs text-ink">{p.kind}</td>
                <td className="px-4 py-3 text-xs text-ink">{p.status}{p.reviewedBy === "system" ? " (automatique)" : ""}</td>
                <td className="px-4 py-3 text-xs text-ink-soft hidden md:table-cell">
                  {p.notes}
                  {p.evidenceUrl && <a href={p.evidenceUrl} target="_blank" rel="noopener noreferrer" className="block text-brand-600 hover:underline">{p.evidenceUrl}</a>}
                </td>
              </tr>
            ))}
          </AdminTable>
        )}
      </SectionCard>

      <SectionCard title="Dernières tâches">
        {source.jobs.length === 0 ? (
          <p className="text-sm text-ink-soft">Aucune tâche pour cette source.</p>
        ) : (
          <AdminTable columns={[{ label: "Tâche" }, { label: "Statut" }, { label: "Progression", className: "hidden md:table-cell" }, { label: "Fin", className: "hidden md:table-cell" }]}>
            {source.jobs.map((j) => (
              <tr key={j.id}>
                <td className="px-6 py-3 text-xs text-ink">{JOB_TYPE[j.type]}{j.lastError && <span className="block text-danger">{j.lastError}</span>}</td>
                <td className="px-4 py-3"><Pill tone={JOB_STATUS[j.status].tone}>{JOB_STATUS[j.status].label}</Pill></td>
                <td className="px-4 py-3 text-xs text-ink-soft hidden md:table-cell">{j.progressDone}{j.progressTotal != null ? ` / ${j.progressTotal}` : ""}</td>
                <td className="px-4 py-3 text-xs text-ink-soft hidden md:table-cell">{formatDate(j.finishedAt, true)}</td>
              </tr>
            ))}
          </AdminTable>
        )}
      </SectionCard>

      <SectionCard title="Alertes et erreurs récentes">
        {source.logs.length === 0 ? (
          <p className="text-sm text-ink-soft">Aucune alerte.</p>
        ) : (
          <AdminTable columns={[{ label: "Date" }, { label: "Niveau" }, { label: "Message" }]}>
            {source.logs.map((l) => (
              <tr key={l.id}>
                <td className="px-6 py-3 text-xs text-ink-soft whitespace-nowrap">{formatDate(l.createdAt, true)}</td>
                <td className="px-4 py-3"><Pill tone={LOG_LEVEL[l.level].tone}>{LOG_LEVEL[l.level].label}</Pill></td>
                <td className="px-4 py-3 text-xs text-ink break-all">{l.message}{l.url && <span className="block text-ink-soft">{l.url}</span>}</td>
              </tr>
            ))}
          </AdminTable>
        )}
      </SectionCard>
    </div>
  );
}
