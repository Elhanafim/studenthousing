import Link from "next/link";
import { notFound } from "next/navigation";
import { Building2, CheckCircle, ExternalLink, XCircle } from "lucide-react";
import type { ReviewStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { editResidence, reviewResidence } from "@/lib/actions/collector";
import { ActionButton, ActionForm } from "../ActionControls";
import { AdminTable, EmptyBlock, Fact, FilterChips, PageTitle, Pager, Pill, SectionCard, adminHref, formatDate } from "../ui";
import { GENDER, RESIDENCE_KIND, RESIDENCE_VERIFICATION, REVIEW, STUDENT_CLASS, formatPrice } from "./labels";

const PAGE_SIZE = 50;
const FILTERS: { value: "all" | ReviewStatus; label: string }[] = [
  { value: "PENDING", label: "À modérer" },
  { value: "APPROVED", label: "Publiées" },
  { value: "REJECTED", label: "Rejetées" },
  { value: "all", label: "Toutes" },
];

export async function ResidencesTab({ status, page: pageParam }: { status?: string; page?: string }) {
  const filter = FILTERS.some((f) => f.value === status) ? (status as "all" | ReviewStatus) : "PENDING";
  const page = Math.max(1, Number(pageParam) || 1);
  const rows = await prisma.residence.findMany({
    where: filter === "all" ? {} : { reviewStatus: filter },
    orderBy: [{ completenessScore: "desc" }, { name: "asc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE + 1,
    select: {
      id: true, name: true, kind: true, studentClassification: true, genderPolicy: true, reviewStatus: true, verificationStatus: true,
      completenessScore: true, city: { select: { name: true } }, source: { select: { name: true } },
    },
  });
  const hasNext = rows.length > PAGE_SIZE;
  const residences = rows.slice(0, PAGE_SIZE);

  return (
    <div>
      <PageTitle>Résidences</PageTitle>
      <FilterChips items={FILTERS.map((f) => ({ href: adminHref({ tab: "residences", status: f.value }), label: f.label, active: filter === f.value }))} />
      {residences.length === 0 ? (
        <EmptyBlock icon={<Building2 className="w-10 h-10 text-line-soft" />}>Aucune résidence dans cette catégorie.</EmptyBlock>
      ) : (
        <AdminTable
          columns={[
            { label: "Résidence" },
            { label: "Ville", className: "hidden md:table-cell" },
            { label: "Public et règle", className: "hidden lg:table-cell" },
            { label: "Statut" },
            { label: "Actions" },
          ]}
        >
          {residences.map((r) => (
            <tr key={r.id} className={`hover:bg-cloud transition-colors ${r.reviewStatus === "PENDING" ? "bg-sand/30" : ""}`}>
              <td className="px-6 py-4">
                <Link href={adminHref({ tab: "residences", id: r.id })} className="font-medium text-ink hover:text-brand-600 block max-w-[260px] truncate">{r.name}</Link>
                <p className="text-xs text-ink-soft">{RESIDENCE_KIND[r.kind]} · {r.source?.name ?? "Saisie manuelle"} · complétude {r.completenessScore} %</p>
              </td>
              <td className="px-4 py-4 text-ink-soft text-xs hidden md:table-cell">{r.city?.name ?? "Non identifiée"}</td>
              <td className="px-4 py-4 text-ink-soft text-xs hidden lg:table-cell">
                {STUDENT_CLASS[r.studentClassification]}
                <span className="block">{GENDER[r.genderPolicy]}</span>
              </td>
              <td className="px-4 py-4">
                <div className="flex flex-col gap-1">
                  <Pill tone={REVIEW[r.reviewStatus].tone}>{REVIEW[r.reviewStatus].label}</Pill>
                  <Pill tone={RESIDENCE_VERIFICATION[r.verificationStatus].tone}>{RESIDENCE_VERIFICATION[r.verificationStatus].label}</Pill>
                </div>
              </td>
              <td className="px-4 py-4">
                <div className="flex gap-1.5 flex-wrap">
                  {r.reviewStatus !== "APPROVED" && <ActionButton action={reviewResidence.bind(null, r.id, "APPROVED")} label="Publier" icon={<CheckCircle className="w-3 h-3" />} tone="success" />}
                  {r.reviewStatus !== "REJECTED" && <ActionButton action={reviewResidence.bind(null, r.id, "REJECTED")} label="Rejeter" icon={<XCircle className="w-3 h-3" />} tone="danger" />}
                </div>
              </td>
            </tr>
          ))}
        </AdminTable>
      )}
      <Pager page={page} hasNext={hasNext} hrefFor={(n) => adminHref({ tab: "residences", status: filter, page: n })} />
    </div>
  );
}

export async function ResidenceDetail({ id }: { id: string }) {
  const r = await prisma.residence.findUnique({
    where: { id },
    include: {
      city: { select: { name: true } },
      region: { select: { name: true } },
      nearestUniversity: { select: { name: true } },
      source: { select: { id: true, name: true } },
      roomTypes: { include: { prices: { orderBy: { observedAt: "desc" }, take: 1 } } },
      sourceRefs: { include: { source: { select: { name: true } } } },
    },
  });
  if (!r) notFound();
  const cities = await prisma.city.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });

  return (
    <div>
      <Link href={adminHref({ tab: "residences" })} className="text-xs text-ink-soft hover:text-ink">← Résidences</Link>
      <PageTitle
        aside={
          <div className="flex gap-1.5 flex-wrap items-start">
            {r.reviewStatus !== "APPROVED" && <ActionButton action={reviewResidence.bind(null, r.id, "APPROVED")} label="Publier" icon={<CheckCircle className="w-3 h-3" />} tone="success" />}
            {r.reviewStatus !== "REJECTED" && <ActionButton action={reviewResidence.bind(null, r.id, "REJECTED")} label="Rejeter" icon={<XCircle className="w-3 h-3" />} tone="danger" />}
          </div>
        }
      >
        <span className="block mt-2">{r.name}</span>
      </PageTitle>

      <SectionCard title="Fiche" aside={<div className="flex gap-1.5"><Pill tone={REVIEW[r.reviewStatus].tone}>{REVIEW[r.reviewStatus].label}</Pill><Pill tone={RESIDENCE_VERIFICATION[r.verificationStatus].tone}>{RESIDENCE_VERIFICATION[r.verificationStatus].label}</Pill></div>}>
        <dl className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Fact label="Type">{RESIDENCE_KIND[r.kind]}</Fact>
          <Fact label="Public">{STUDENT_CLASS[r.studentClassification]}</Fact>
          <Fact label="Règle filles / garçons">
            {GENDER[r.genderPolicy]}
            {r.genderPolicySource && <a href={r.genderPolicySource} target="_blank" rel="noopener noreferrer" className="block text-xs text-brand-600 hover:underline">Source de la règle</a>}
          </Fact>
          <Fact label="Ville">{r.city?.name}</Fact>
          <Fact label="Région">{r.region?.name}</Fact>
          <Fact label="Quartier">{r.neighborhoodName}</Fact>
          <Fact label="Université la plus proche">{r.nearestUniversity ? `${r.nearestUniversity.name}${r.distanceToUniversityM != null ? ` (${(r.distanceToUniversityM / 1000).toFixed(1)} km)` : ""}` : null}</Fact>
          <Fact label="Capacité">{r.capacityBeds != null ? `${r.capacityBeds} lits` : null}</Fact>
          <Fact label="Site web">{r.website && <a href={r.website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-600 hover:underline">Ouvrir <ExternalLink className="w-3 h-3" /></a>}</Fact>
          <Fact label="Téléphone (professionnel)">{r.phone}</Fact>
          <Fact label="Email (professionnel)">{r.email}</Fact>
          <Fact label="Équipements">{r.facilities.length ? r.facilities.join(", ") : null}</Fact>
          <Fact label="Source">{r.source ? <Link href={adminHref({ tab: "sources", id: r.source.id })} className="text-brand-600 hover:underline">{r.source.name}</Link> : "Saisie manuelle"}</Fact>
          <Fact label="Attribution">{r.attribution}</Fact>
          <Fact label="Dernière vérification">{formatDate(r.lastVerifiedAt, true)}</Fact>
          <Fact label="Note de vérification">{r.verificationNote}</Fact>
        </dl>
        {r.roomTypes.length > 0 && (
          <div className="mt-5">
            <AdminTable columns={[{ label: "Chambre" }, { label: "Dernier prix relevé" }]}>
              {r.roomTypes.map((t) => (
                <tr key={t.id}>
                  <td className="px-6 py-3 text-xs text-ink">{t.name}</td>
                  <td className="px-4 py-3 text-xs text-ink-soft">
                    {t.prices[0]?.monthlyPrice != null ? `${formatPrice(t.prices[0].monthlyPrice)} (relevé le ${formatDate(t.prices[0].observedAt)})` : "—"}
                  </td>
                </tr>
              ))}
            </AdminTable>
          </div>
        )}
        {r.sourceRefs.length > 0 && (
          <ul className="mt-4 text-xs text-ink-soft space-y-1">
            {r.sourceRefs.map((s) => (
              <li key={s.id}>
                {s.source.name} : {s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-brand-600 hover:underline break-all">{s.url}</a> : s.externalId}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard title="Corriger et vérifier">
        <ActionForm action={editResidence} submitLabel="Enregistrer" className="grid gap-4 md:grid-cols-2">
          <input type="hidden" name="residenceId" value={r.id} />
          <label className="block md:col-span-2">
            <span className="field-label">Nom</span>
            <input name="name" className="field" defaultValue={r.name} required maxLength={160} />
          </label>
          <label className="block">
            <span className="field-label">Type</span>
            <select name="kind" className="field" defaultValue={r.kind}>
              {Object.entries(RESIDENCE_KIND).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="field-label">Public (selon les informations publiées)</span>
            <select name="studentClassification" className="field" defaultValue={r.studentClassification}>
              {Object.entries(STUDENT_CLASS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="field-label">Règle filles / garçons</span>
            <select name="genderPolicy" className="field" defaultValue={r.genderPolicy}>
              {Object.entries(GENDER).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="field-label">Page où la règle est publiée (obligatoire sauf « Non précisé »)</span>
            <input name="genderPolicySource" type="url" className="field" defaultValue={r.genderPolicySource ?? ""} placeholder="https://" />
          </label>
          <label className="block">
            <span className="field-label">Ville</span>
            <select name="cityId" className="field" defaultValue={r.cityId ?? ""}>
              <option value="">Non identifiée</option>
              {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="field-label">Quartier</span>
            <input name="neighborhoodName" className="field" defaultValue={r.neighborhoodName ?? ""} maxLength={120} />
          </label>
          <label className="block">
            <span className="field-label">Site web</span>
            <input name="website" type="url" className="field" defaultValue={r.website ?? ""} placeholder="https://" />
          </label>
          <label className="block">
            <span className="field-label">Page de réservation</span>
            <input name="bookingUrl" type="url" className="field" defaultValue={r.bookingUrl ?? ""} placeholder="https://" />
          </label>
          <label className="block">
            <span className="field-label">Capacité (lits)</span>
            <input name="capacityBeds" type="number" min={1} className="field" defaultValue={r.capacityBeds ?? ""} />
          </label>
          <label className="block md:col-span-2">
            <span className="field-label">Procédure de candidature</span>
            <textarea name="applicationProcedure" rows={3} className="field" defaultValue={r.applicationProcedure ?? ""} />
          </label>
          <label className="block md:col-span-2">
            <span className="field-label">Note de vérification (comment l&apos;information a été confirmée)</span>
            <input name="verificationNote" className="field" defaultValue={r.verificationNote ?? ""} maxLength={500} />
          </label>
          <label className="flex items-center gap-3 md:col-span-2 text-sm text-ink">
            <input type="checkbox" name="verify" className="h-5 w-5 accent-terracotta" />
            J&apos;ai vérifié ces informations auprès de l&apos;établissement ou sur son site officiel
          </label>
        </ActionForm>
      </SectionCard>
    </div>
  );
}
