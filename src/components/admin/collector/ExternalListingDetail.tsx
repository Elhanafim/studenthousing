import Link from "next/link";
import { notFound } from "next/navigation";
import { Ban, CheckCircle, ExternalLink, RefreshCw, XCircle } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { FRESHNESS_LABELS } from "@/lib/collector/freshness";
import type { RankReason } from "@/lib/collector/ranking";
import { editExternalListing, markListingUnavailable, reviewExternalListing, verifyListingNow } from "@/lib/actions/collector";
import { ActionButton, ActionForm } from "../ActionControls";
import { AdminTable, Fact, PageTitle, Pill, SectionCard, adminHref, formatDate } from "../ui";
import { AVAILABILITY, CONTENT, DUP_CONFIDENCE, DUP_STATUS, HOUSING_TYPE, IMAGES, REVIEW, formatPrice } from "./labels";

export default async function ExternalListingDetail({ id }: { id: string }) {
  const l = await prisma.externalListing.findUnique({
    where: { id },
    include: {
      source: { select: { id: true, name: true, contentPolicy: true, imagePolicy: true } },
      city: { select: { name: true } },
      region: { select: { name: true } },
      nearestUniversity: { select: { name: true } },
      verificationLogs: { orderBy: { checkedAt: "desc" }, take: 10 },
      duplicatesAsFirst: { include: { listingB: { select: { id: true, title: true, source: { select: { name: true } } } } } },
      duplicatesAsSecond: { include: { listingA: { select: { id: true, title: true, source: { select: { name: true } } } } } },
      property: { select: { listings: { where: { id: { not: id } }, select: { id: true, title: true, canonicalUrl: true, source: { select: { name: true } } } } } },
    },
  });
  if (!l) notFound();
  const cities = await prisma.city.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });
  const history = await prisma.adminReview.findMany({ where: { entityType: "EXTERNAL_LISTING", entityId: id }, orderBy: { createdAt: "desc" }, take: 10 });
  const reasons = (Array.isArray(l.rankReasons) ? l.rankReasons : []) as unknown as RankReason[];
  const pairs = [
    ...l.duplicatesAsFirst.map((d) => ({ ...d, other: d.listingB })),
    ...l.duplicatesAsSecond.map((d) => ({ ...d, other: d.listingA })),
  ];
  const av = AVAILABILITY[l.availabilityStatus];
  const rv = REVIEW[l.reviewStatus];

  return (
    <div>
      <Link href={adminHref({ tab: "imported" })} className="text-xs text-ink-soft hover:text-ink">← Annonces importées</Link>
      <PageTitle
        aside={
          <div className="flex gap-1.5 flex-wrap items-start max-w-md">
            {l.reviewStatus !== "APPROVED" && <ActionButton action={reviewExternalListing.bind(null, l.id, "APPROVED")} label="Publier" icon={<CheckCircle className="w-3 h-3" />} tone="success" />}
            {l.reviewStatus !== "REJECTED" && <ActionButton action={reviewExternalListing.bind(null, l.id, "REJECTED")} label="Rejeter" icon={<XCircle className="w-3 h-3" />} tone="danger" />}
            <ActionButton action={verifyListingNow.bind(null, l.id)} label="Vérifier maintenant" icon={<RefreshCw className="w-3 h-3" />} tone="info" />
            {l.availabilityStatus !== "UNAVAILABLE" && <ActionButton action={markListingUnavailable.bind(null, l.id)} label="Marquer indisponible" icon={<Ban className="w-3 h-3" />} tone="neutral" />}
          </div>
        }
      >
        <span className="block mt-2">{l.title}</span>
      </PageTitle>

      <SectionCard title="Annonce" aside={<div className="flex gap-1.5"><Pill tone={rv.tone}>{rv.label}</Pill><Pill tone={av.tone}>{av.label}</Pill></div>}>
        <dl className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Fact label="Source">
            <Link href={adminHref({ tab: "sources", id: l.source.id })} className="text-brand-600 hover:underline">{l.source.name}</Link>
          </Fact>
          <Fact label="Annonce d'origine">
            <a href={l.canonicalUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-brand-600 hover:underline break-all">
              Ouvrir <ExternalLink className="w-3 h-3" />
            </a>
          </Fact>
          <Fact label="Type">{l.type ? HOUSING_TYPE[l.type] : null}{l.isColocation ? " (colocation)" : ""}</Fact>
          <Fact label="Loyer mensuel">{l.priceMonthly != null ? formatPrice(l.priceMonthly) : null}</Fact>
          <Fact label="Prix affiché">{l.price != null ? `${l.price} ${l.currency}${l.pricePeriod ? ` / ${l.pricePeriod}` : ""}` : null}</Fact>
          <Fact label="Ville">{l.city?.name ?? l.cityName}</Fact>
          <Fact label="Région">{l.region?.name}</Fact>
          <Fact label="Quartier">{l.neighborhoodName}</Fact>
          <Fact label="Université la plus proche">{l.nearestUniversity ? `${l.nearestUniversity.name}${l.distanceToUniversityM != null ? ` (${(l.distanceToUniversityM / 1000).toFixed(1)} km)` : ""}` : null}</Fact>
          <Fact label="Précision de la position">{l.geoPrecision}</Fact>
          <Fact label="Meublé">{l.furnished == null ? null : l.furnished ? "Oui" : "Non"}</Fact>
          <Fact label="Surface">{l.sizeM2 != null ? `${l.sizeM2} m²` : null}</Fact>
          <Fact label="Publiée le">{l.publishedAt ? `${formatDate(l.publishedAt, true)} (${l.publishedAtSource ?? "?"}, ${l.publishedAtPrecision ?? "?"})` : "Date de publication inconnue"}</Fact>
          <Fact label="Fraîcheur">{FRESHNESS_LABELS[l.freshness]}</Fact>
          <Fact label="Vue pour la première fois">{formatDate(l.firstSeenAt, true)}</Fact>
          <Fact label="Dernière vérification">{formatDate(l.lastVerifiedAt, true)}</Fact>
          <Fact label="Disponibilité : raison">{l.availabilityReason}</Fact>
          <Fact label="Contact">{l.isBusinessContact ? [l.contactName, l.contactPhone, l.contactEmail].filter(Boolean).join(" · ") || null : "Particulier : coordonnées non conservées"}</Fact>
          <Fact label="Reprise du texte">{CONTENT[l.source.contentPolicy]}</Fact>
          <Fact label="Photos">{`${IMAGES[l.source.imagePolicy]} (${l.imageCount})`}</Fact>
        </dl>
        {l.description && (
          <p className="text-sm text-ink mt-5 whitespace-pre-line">{l.description}</p>
        )}
      </SectionCard>

      <SectionCard title={`Classement : ${l.rankScore.toFixed(1)} / 100 — complétude ${l.completenessScore} %`}>
        {reasons.length === 0 ? (
          <p className="text-sm text-ink-soft">Pas encore classée.</p>
        ) : (
          <ul className="grid md:grid-cols-2 gap-2 text-sm">
            {reasons.map((r) => (
              <li key={r.key} className="flex justify-between gap-4 rounded-xl bg-cloud px-4 py-2">
                <span className="text-ink">{r.label}</span>
                <span className="text-ink-soft whitespace-nowrap">{r.points.toFixed(1)} / {r.max}</span>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard title="Corriger">
        <ActionForm action={editExternalListing} submitLabel="Enregistrer" className="grid gap-4 md:grid-cols-2">
          <input type="hidden" name="listingId" value={l.id} />
          <label className="block md:col-span-2">
            <span className="field-label">Titre</span>
            <input name="title" className="field" defaultValue={l.title} required maxLength={200} />
          </label>
          <label className="block">
            <span className="field-label">Type</span>
            <select name="type" className="field" defaultValue={l.type ?? ""}>
              <option value="">Non précisé</option>
              {Object.entries(HOUSING_TYPE).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="field-label">Loyer mensuel (MAD)</span>
            <input name="priceMonthly" type="number" min={100} max={100000} className="field" defaultValue={l.priceMonthly ?? ""} />
          </label>
          <label className="block">
            <span className="field-label">Ville</span>
            <select name="cityId" className="field" defaultValue={l.cityId ?? ""}>
              <option value="">Non identifiée</option>
              {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="field-label">Quartier</span>
            <input name="neighborhoodName" className="field" defaultValue={l.neighborhoodName ?? ""} maxLength={120} />
          </label>
          <label className="block">
            <span className="field-label">Meublé</span>
            <select name="furnished" className="field" defaultValue={l.furnished == null ? "" : l.furnished ? "yes" : "no"}>
              <option value="">Non précisé</option>
              <option value="yes">Oui</option>
              <option value="no">Non</option>
            </select>
          </label>
          <label className="flex items-center gap-3 text-sm text-ink self-end pb-3">
            <input type="checkbox" name="isColocation" defaultChecked={l.isColocation} className="h-5 w-5 accent-terracotta" />
            Colocation
          </label>
          <label className="block md:col-span-2">
            <span className="field-label">Note de modération (interne)</span>
            <input name="note" className="field" maxLength={500} defaultValue={l.reviewNote ?? ""} />
          </label>
        </ActionForm>
      </SectionCard>

      {(pairs.length > 0 || (l.property?.listings.length ?? 0) > 0) && (
        <SectionCard title="Doublons">
          {l.property && l.property.listings.length > 0 && (
            <p className="text-sm text-ink mb-4">
              Groupée avec : {l.property.listings.map((o, i) => (
                <span key={o.id}>{i > 0 && ", "}<Link href={adminHref({ tab: "imported", id: o.id })} className="text-brand-600 hover:underline">{o.title}</Link> ({o.source.name})</span>
              ))}
            </p>
          )}
          {pairs.length > 0 && (
            <AdminTable columns={[{ label: "Autre annonce" }, { label: "Score" }, { label: "Statut" }]}>
              {pairs.map((p) => (
                <tr key={p.id}>
                  <td className="px-6 py-3 text-xs"><Link href={adminHref({ tab: "imported", id: p.other.id })} className="text-ink hover:text-brand-600">{p.other.title}</Link> <span className="text-ink-soft">({p.other.source.name})</span></td>
                  <td className="px-4 py-3"><Pill tone={DUP_CONFIDENCE[p.confidence].tone}>{`${Math.round(p.score * 100)} % · ${DUP_CONFIDENCE[p.confidence].label}`}</Pill></td>
                  <td className="px-4 py-3"><Pill tone={DUP_STATUS[p.status].tone}>{DUP_STATUS[p.status].label}</Pill></td>
                </tr>
              ))}
            </AdminTable>
          )}
        </SectionCard>
      )}

      <SectionCard title="Vérifications">
        {l.verificationLogs.length === 0 ? (
          <p className="text-sm text-ink-soft">Jamais vérifiée depuis l&apos;import.</p>
        ) : (
          <AdminTable columns={[{ label: "Date" }, { label: "Résultat" }, { label: "Détail", className: "hidden md:table-cell" }]}>
            {l.verificationLogs.map((v) => (
              <tr key={v.id}>
                <td className="px-6 py-3 text-xs text-ink-soft whitespace-nowrap">{formatDate(v.checkedAt, true)}</td>
                <td className="px-4 py-3 text-xs text-ink">{v.outcome}{v.httpStatus ? ` (HTTP ${v.httpStatus})` : ""}</td>
                <td className="px-4 py-3 text-xs text-ink-soft hidden md:table-cell">{AVAILABILITY[v.previousStatus].label} → {AVAILABILITY[v.newStatus].label} · {v.reason}</td>
              </tr>
            ))}
          </AdminTable>
        )}
      </SectionCard>

      <SectionCard title="Métadonnées d'extraction">
        <pre className="text-xs text-ink bg-cloud rounded-xl p-4 overflow-x-auto whitespace-pre-wrap break-words max-h-96">
          {JSON.stringify({ sourceListingId: l.sourceListingId, extraction: l.extractionMeta, fingerprint: l.fingerprint }, null, 2)}
        </pre>
        {history.length > 0 && (
          <ul className="mt-4 space-y-1 text-xs text-ink-soft">
            {history.map((h) => <li key={h.id}>{formatDate(h.createdAt, true)} — {h.action}{h.note ? ` : ${h.note}` : ""}</li>)}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}
