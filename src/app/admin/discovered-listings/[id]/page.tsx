import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Camera, CheckCircle2, EyeOff, ExternalLink, RefreshCw, RotateCcw, Trash2, XCircle } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { FRESHNESS_LABELS } from "@/lib/collector/freshness";
import { readOverrides } from "@/lib/collector/drafts";
import { getChecklists } from "@/lib/collector/publication";
import type { RankReason } from "@/lib/collector/ranking";
import {
  decideListing, deleteImage, deleteScreenshot, editDraft, quickListingAction, requestAgentScreenshot, setImageReuse,
} from "@/lib/actions/discovery";
import { ActionButton, ActionForm } from "@/components/admin/ActionControls";
import { ACTION_BUTTON, ACTION_TONE, AdminTable, Fact, PageTitle, Pill, SectionCard, adminHref, formatDate } from "@/components/admin/ui";
import {
  AVAILABILITY, CHECK_LEVEL, CONTENT, DRAFT, DUP_CONFIDENCE, DUP_STATUS, HOUSING_TYPE, IMAGES, MODE, ORIGIN, formatPrice,
} from "@/components/admin/collector/labels";
import DiscoveryShell from "@/components/admin/discovery/Shell";
import { DISCOVERY_BASE, permissionOf, provenanceOf } from "@/components/admin/discovery/DraftCard";
import MediaUploadForm from "@/components/admin/discovery/MediaUploadForm";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const dateInput = (d: Date | null) => (d ? new Date(d).toISOString().slice(0, 10) : "");
const yesNo = (v: boolean | null) => (v == null ? null : v ? "Oui" : "Non");

export default async function DiscoveredListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-z0-9]{10,40}$/i.test(id)) notFound();
  const l = await prisma.externalListing.findUnique({
    where: { id },
    include: {
      source: { select: { id: true, name: true, complianceDecision: true, complianceReason: true, isActive: true, contentPolicy: true, imagePolicy: true } },
      city: { select: { name: true } },
      region: { select: { name: true } },
      nearestUniversity: { select: { name: true } },
      images: { orderBy: { order: "asc" } },
      screenshots: { orderBy: { capturedAt: "desc" } },
      changes: { orderBy: { detectedAt: "desc" }, take: 20 },
      verificationLogs: { orderBy: { checkedAt: "desc" }, take: 10 },
      publicationReviews: { orderBy: { createdAt: "desc" }, take: 20 },
      firstSession: { select: { id: true, number: true, label: true } },
      duplicatesAsFirst: { include: { listingB: { select: { id: true, title: true, source: { select: { name: true } } } } } },
      duplicatesAsSecond: { include: { listingA: { select: { id: true, title: true, source: { select: { name: true } } } } } },
      property: { select: { listings: { where: { id: { not: id } }, select: { id: true, title: true, source: { select: { name: true } } } } } },
    },
  });
  if (!l) notFound();
  const [checks, cities, history, sameCity] = await Promise.all([
    getChecklists(id),
    prisma.city.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.adminReview.findMany({ where: { entityType: "EXTERNAL_LISTING", entityId: id }, orderBy: { createdAt: "desc" }, take: 20 }),
    l.cityId
      ? prisma.externalListing.findMany({ where: { cityId: l.cityId, id: { not: id } }, orderBy: { firstSeenAt: "desc" }, take: 30, select: { id: true, title: true, source: { select: { name: true } } } })
      : Promise.resolve([]),
  ]);
  const people = new Map(
    (await prisma.user.findMany({
      where: { id: { in: [...new Set([...l.publicationReviews.map((r) => r.reviewerId), ...history.map((h) => h.reviewerId), l.sitePublishedById].filter((x): x is string => !!x))] } },
      select: { id: true, name: true, email: true },
    })).map((u) => [u.id, u.name ?? u.email ?? u.id]),
  );
  const ds = DRAFT[l.draftStatus];
  const av = AVAILABILITY[l.availabilityStatus];
  const perm = permissionOf(l.source);
  const overrides = readOverrides(l.adminOverrides);
  const reasons = (Array.isArray(l.rankReasons) ? l.rankReasons : []) as unknown as RankReason[];
  const pairs = [...l.duplicatesAsFirst.map((d) => ({ ...d, other: d.listingB })), ...l.duplicatesAsSecond.map((d) => ({ ...d, other: d.listingA }))];
  const dupOptions = [...new Map([...pairs.map((p) => p.other), ...sameCity].map((o) => [o.id, o])).values()];
  const decided = l.draftStatus === "REJECTED" || l.draftStatus === "ARCHIVED";
  const canAgentCapture = l.source.isActive && l.source.complianceDecision === "APPROVED";
  const stored = l.images.filter((i) => i.blobId);
  const referenced = l.images.filter((i) => !i.blobId);
  const meta = (l.extractionMeta ?? {}) as Record<string, unknown>;

  return (
    <DiscoveryShell active="discovered">
      <Link href={DISCOVERY_BASE} className="text-xs text-ink-soft hover:text-ink">← Annonces découvertes</Link>
      <PageTitle
        aside={
          <div className="flex gap-1.5 flex-wrap items-start max-w-md">
            {l.draftStatus === "PUBLISHED" && (
              <ActionButton action={quickListingAction.bind(null, l.id, "UNPUBLISH")} label="Retirer du site" icon={<EyeOff className="w-3 h-3" />} tone="warning" confirm="Retirer cette annonce du site ? Elle reste approuvée." />
            )}
            {decided && <ActionButton action={quickListingAction.bind(null, l.id, "RESTORE")} label="Restaurer" icon={<RotateCcw className="w-3 h-3" />} tone="info" />}
            {!decided && <ActionButton action={quickListingAction.bind(null, l.id, "REQUEST_VERIFICATION")} label="Demander une re-vérification" icon={<RefreshCw className="w-3 h-3" />} tone="info" />}
            <a href={l.canonicalUrl} target="_blank" rel="noopener noreferrer nofollow" className={`${ACTION_BUTTON} ${ACTION_TONE.neutral}`}>
              <ExternalLink className="w-3 h-3" aria-hidden="true" /> Annonce d&apos;origine<span className="sr-only"> (nouvel onglet)</span>
            </a>
          </div>
        }
      >
        <span className="block mt-2">{l.title}</span>
      </PageTitle>

      <SectionCard title="Brouillon" aside={<div className="flex gap-1.5 flex-wrap"><Pill tone={ds.tone}>{ds.label}</Pill><Pill tone={av.tone}>{av.label}</Pill><Pill tone={perm.tone}>{perm.label}</Pill></div>}>
        {l.draftReason && <p className="text-sm text-ink mb-4">{l.draftReason}</p>}
        <dl className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Fact label="Origine">{ORIGIN[l.origin]}</Fact>
          <Fact label="Source">
            <Link href={adminHref({ tab: "sources", id: l.source.id })} className="text-brand-600 hover:underline">{l.source.name}</Link>
          </Fact>
          <Fact label="Décision de conformité de la source">{l.source.complianceReason}</Fact>
          <Fact label="Reprise autorisée">{`${CONTENT[l.source.contentPolicy]} · photos : ${IMAGES[l.source.imagePolicy].toLowerCase()}`}</Fact>
          <Fact label="Publiée à la source">{l.publishedAt ? `${formatDate(l.publishedAt, l.publishedAtPrecision === "EXACT")} (${provenanceOf(l.publishedAtSource)}${l.publishedAtPrecision === "APPROXIMATE" ? ", approximative" : ""})` : "Date inconnue"}</Fact>
          <Fact label="Fraîcheur">{FRESHNESS_LABELS[l.freshness]}</Fact>
          <Fact label="Découverte par l'agent">{formatDate(l.firstSeenAt, true)}</Fact>
          <Fact label="Vue pour la dernière fois">{formatDate(l.lastSeenAt, true)}</Fact>
          <Fact label="Session de découverte">
            {l.firstSession ? <Link href={`${DISCOVERY_BASE}/sessions/${l.firstSession.id}`} className="text-brand-600 hover:underline">n° {l.firstSession.number} — {l.firstSession.label}</Link> : null}
          </Fact>
          <Fact label="Publiée sur Bayt-Talib">
            {l.sitePublishedAt ? `${formatDate(l.sitePublishedAt, true)} par ${people.get(l.sitePublishedById ?? "") ?? "?"}${l.publicationMode ? ` (${MODE[l.publicationMode]})` : ""}` : "Non"}
          </Fact>
          <Fact label="Faits vérifiés par un administrateur">{overrides.factsCheckedAt ? `Le ${formatDate(new Date(overrides.factsCheckedAt), true)}` : "Non"}</Fact>
          <Fact label="Champs corrigés">{Object.keys(overrides).filter((k) => !k.startsWith("facts")).join(", ") || null}</Fact>
        </dl>
      </SectionCard>

      <SectionCard title="Annonce">
        <dl className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Fact label="Type">{l.type ? `${HOUSING_TYPE[l.type]}${l.isColocation ? " (colocation)" : ""}` : l.isColocation ? "Colocation" : null}</Fact>
          <Fact label="Loyer mensuel">{l.priceMonthly != null ? formatPrice(l.priceMonthly) : null}</Fact>
          <Fact label="Prix affiché">{l.price != null ? `${l.price} ${l.currency}${l.pricePeriod ? ` / ${l.pricePeriod}` : ""}` : null}</Fact>
          <Fact label="Caution">{l.deposit != null ? formatPrice(l.deposit) : null}</Fact>
          <Fact label="Frais d'agence">{l.agencyFee != null ? formatPrice(l.agencyFee) : null}</Fact>
          <Fact label="Charges">{l.additionalCharges}</Fact>
          <Fact label="Charges comprises">{yesNo(l.utilitiesIncluded)}</Fact>
          <Fact label="Meublé">{yesNo(l.furnished)}</Fact>
          <Fact label="Région">{l.region?.name}</Fact>
          <Fact label="Ville">{l.city?.name ?? l.cityName}</Fact>
          <Fact label="Quartier">{l.neighborhoodName}</Fact>
          <Fact label="Adresse (professionnels seulement)">{l.address}</Fact>
          <Fact label="Université la plus proche">{l.nearestUniversity ? `${l.nearestUniversity.name}${l.distanceToUniversityM != null ? ` (${(l.distanceToUniversityM / 1000).toFixed(1)} km)` : ""}` : null}</Fact>
          <Fact label="Chambres / salles de bain">{l.bedrooms != null || l.bathrooms != null ? `${l.bedrooms ?? "?"} / ${l.bathrooms ?? "?"}` : null}</Fact>
          <Fact label="Surface">{l.sizeM2 != null ? `${l.sizeM2} m²` : null}</Fact>
          <Fact label="Disponible à partir du">{l.availableFrom ? formatDate(l.availableFrom) : null}</Fact>
          <Fact label="Équipements">{l.amenities.length ? l.amenities.join(", ") : null}</Fact>
          <Fact label="Contact">{l.isBusinessContact ? [l.contactName, l.contactPhone, l.contactEmail].filter(Boolean).join(" · ") || null : "Particulier : coordonnées non conservées"}</Fact>
          <Fact label="Réservation">{l.bookingUrl ? <a href={l.bookingUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-brand-600 hover:underline break-all">{l.bookingUrl}</a> : null}</Fact>
          <Fact label="Identifiant à la source">{l.sourceListingId}</Fact>
        </dl>
        {l.description && <p className="text-sm text-ink mt-5 whitespace-pre-line">{l.description}</p>}
      </SectionCard>

      <section id="publier" className="scroll-mt-8">
        <SectionCard title="Publier sur Bayt-Talib">
          {l.draftStatus === "PUBLISHED" ? (
            <p className="text-sm text-ink">Publiée {l.publicationMode ? `en ${MODE[l.publicationMode].toLowerCase()}` : ""} le {formatDate(l.sitePublishedAt, true)}. « Retirer du site » la masque sans perdre votre approbation.</p>
          ) : decided ? (
            <p className="text-sm text-ink">Rejetée ou archivée : restaurez-la pour pouvoir la publier.</p>
          ) : checks ? (
            <div className="space-y-6">
              {checks.modes.map((m) => {
                const c = checks.checklists[m];
                return (
                  <div key={m}>
                    <h3 className="text-sm font-semibold text-ink mb-2">
                      {MODE[m]} — {c.canPublish ? (c.warnings ? `publiable, ${c.warnings} avertissement(s)` : "publiable") : "bloquée"}
                    </h3>
                    <ul className="grid md:grid-cols-2 gap-2 text-sm">
                      {c.items.map((i) => (
                        <li key={i.key} className="flex items-start justify-between gap-3 rounded-xl bg-cloud px-4 py-2">
                          <span><span className="text-ink">{i.label}</span><span className="block text-xs text-ink-soft">{i.detail}</span></span>
                          <Pill tone={CHECK_LEVEL[i.level].tone}>{CHECK_LEVEL[i.level].label}</Pill>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
              <ActionForm action={decideListing} submitLabel="Valider ma décision" className="grid gap-4 md:grid-cols-3 items-end">
                <input type="hidden" name="listingId" value={l.id} />
                <label className="block">
                  <span className="field-label">Décision</span>
                  <select name="action" className="field" defaultValue="PUBLISH">
                    <option value="PUBLISH">Publier maintenant</option>
                    {l.draftStatus !== "APPROVED" && <option value="APPROVE">Approuver sans publier</option>}
                  </select>
                </label>
                <label className="block">
                  <span className="field-label">Mode de publication</span>
                  <select name="mode" className="field" defaultValue={checks.defaultMode}>
                    {checks.modes.map((m) => <option key={m} value={m}>{MODE[m]}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="field-label">Note (facultatif)</span>
                  <input name="note" className="field" maxLength={500} />
                </label>
                <label className="flex items-center gap-3 text-sm text-ink md:col-span-3">
                  <input type="checkbox" name="acknowledgeWarnings" className="h-5 w-5 accent-terracotta" />
                  J&apos;ai lu les avertissements ci-dessus
                </label>
              </ActionForm>
            </div>
          ) : null}
        </SectionCard>
      </section>

      <section id="corriger" className="scroll-mt-8">
        <SectionCard title="Corriger les informations">
          <p className="text-xs text-ink-soft mb-4">Vos corrections sont conservées : une nouvelle collecte ne les remplace pas, et toute modification faite par la source est enregistrée à part.</p>
          <ActionForm action={editDraft} submitLabel="Enregistrer" className="grid gap-4 md:grid-cols-4">
            <input type="hidden" name="listingId" value={l.id} />
            <label className="block md:col-span-4">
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
              <span className="field-label">Caution (MAD)</span>
              <input name="deposit" type="number" min={0} className="field" defaultValue={l.deposit ?? ""} />
            </label>
            <label className="block">
              <span className="field-label">Frais d&apos;agence (MAD)</span>
              <input name="agencyFee" type="number" min={0} className="field" defaultValue={l.agencyFee ?? ""} />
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
              <span className="field-label">Publiée à la source le</span>
              <input name="publishedAt" type="date" className="field" defaultValue={dateInput(l.publishedAt)} />
            </label>
            <label className="block">
              <span className="field-label">Disponible à partir du</span>
              <input name="availableFrom" type="date" className="field" defaultValue={dateInput(l.availableFrom)} />
            </label>
            <label className="block">
              <span className="field-label">Meublé</span>
              <select name="furnished" className="field" defaultValue={l.furnished == null ? "" : l.furnished ? "yes" : "no"}>
                <option value="">Non précisé</option>
                <option value="yes">Oui</option>
                <option value="no">Non</option>
              </select>
            </label>
            <label className="block">
              <span className="field-label">Charges comprises</span>
              <select name="utilitiesIncluded" className="field" defaultValue={l.utilitiesIncluded == null ? "" : l.utilitiesIncluded ? "yes" : "no"}>
                <option value="">Non précisé</option>
                <option value="yes">Oui</option>
                <option value="no">Non</option>
              </select>
            </label>
            <label className="block">
              <span className="field-label">Chambres</span>
              <input name="bedrooms" type="number" min={0} max={20} className="field" defaultValue={l.bedrooms ?? ""} />
            </label>
            <label className="block">
              <span className="field-label">Salles de bain</span>
              <input name="bathrooms" type="number" min={0} max={20} className="field" defaultValue={l.bathrooms ?? ""} />
            </label>
            <label className="block">
              <span className="field-label">Surface (m²)</span>
              <input name="sizeM2" type="number" min={5} max={2000} className="field" defaultValue={l.sizeM2 ?? ""} />
            </label>
            <label className="flex items-center gap-3 text-sm text-ink self-end pb-3">
              <input type="checkbox" name="isColocation" defaultChecked={l.isColocation} className="h-5 w-5 accent-terracotta" />
              Colocation
            </label>
            <label className="block md:col-span-4">
              <span className="field-label">Note de revue (interne)</span>
              <input name="note" className="field" maxLength={500} defaultValue={l.reviewNote ?? ""} />
            </label>
            <label className="flex items-center gap-3 text-sm text-ink md:col-span-4">
              <input type="checkbox" name="factsChecked" className="h-5 w-5 accent-terracotta" />
              J&apos;ai vérifié ces informations sur l&apos;annonce d&apos;origine (nécessaire pour une carte de découverte)
            </label>
          </ActionForm>
        </SectionCard>
      </section>

      {!decided && (
        <SectionCard title="Autres décisions">
          <div className="grid gap-6 md:grid-cols-2">
            <ActionForm action={decideListing} submitLabel="Marquer à corriger">
              <input type="hidden" name="listingId" value={l.id} />
              <input type="hidden" name="action" value="NEEDS_CORRECTION" />
              <label className="block">
                <span className="field-label">Ce qui est à corriger</span>
                <input name="note" className="field" required maxLength={500} />
              </label>
            </ActionForm>
            <ActionForm action={decideListing} submitLabel="Marquer comme doublon">
              <input type="hidden" name="listingId" value={l.id} />
              <input type="hidden" name="action" value="MARK_DUPLICATE" />
              <label className="block">
                <span className="field-label">Doublon de</span>
                <select name="duplicateOfId" className="field" required defaultValue="">
                  <option value="" disabled>Choisissez l&apos;annonce de référence</option>
                  {dupOptions.map((o) => <option key={o.id} value={o.id}>{`${o.title.slice(0, 80)} (${o.source.name})`}</option>)}
                </select>
              </label>
            </ActionForm>
            <ActionForm action={decideListing} submitLabel="Rejeter">
              <input type="hidden" name="listingId" value={l.id} />
              <input type="hidden" name="action" value="REJECT" />
              <label className="block">
                <span className="field-label">Motif du rejet (facultatif)</span>
                <input name="note" className="field" maxLength={500} />
              </label>
            </ActionForm>
            <ActionForm action={decideListing} submitLabel="Archiver">
              <input type="hidden" name="listingId" value={l.id} />
              <input type="hidden" name="action" value="ARCHIVE" />
              <label className="block">
                <span className="field-label">Motif (facultatif)</span>
                <input name="note" className="field" maxLength={500} />
              </label>
            </ActionForm>
          </div>
        </SectionCard>
      )}

      <SectionCard title="Disponibilité">
        <dl className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
          <Fact label="État">{av.label}</Fact>
          <Fact label="Raison">{l.availabilityReason}</Fact>
          <Fact label="Dernière vérification">{l.lastVerifiedAt ? formatDate(l.lastVerifiedAt, true) : "Jamais"}</Fact>
          <Fact label="Re-vérification demandée">{l.verificationRequestedAt ? formatDate(l.verificationRequestedAt, true) : "Non"}</Fact>
        </dl>
        <div className="flex gap-1.5 flex-wrap">
          <ActionButton action={quickListingAction.bind(null, l.id, "VERIFY_AVAILABLE")} label="Vérifiée à la main : disponible" icon={<CheckCircle2 className="w-3 h-3" />} tone="success" />
          <ActionButton action={quickListingAction.bind(null, l.id, "VERIFY_UNAVAILABLE")} label="Vérifiée à la main : indisponible" icon={<XCircle className="w-3 h-3" />} tone="danger" />
        </div>
      </SectionCard>

      <SectionCard title={`Photos (${l.images.length})`}>
        <p className="text-xs text-ink-soft mb-4">Une photo n&apos;est affichée sur le site que si sa réutilisation est autorisée et l&apos;annonce publiée en annonce complète. Les photos seulement référencées par la source ne sont pas conservées.</p>
        {stored.length > 0 && (
          <ul className="grid gap-4 md:grid-cols-3 mb-6">
            {stored.map((img) => (
              <li key={img.id} className="rounded-xl ring-1 ring-line-soft overflow-hidden">
                <div className="relative h-36 bg-cloud">
                  <Image src={`/api/admin/media/${img.thumbBlobId ?? img.blobId}`} alt={img.attribution ?? `Photo de l'annonce « ${l.title} »`} fill unoptimized sizes="33vw" className="object-cover" />
                </div>
                <div className="p-3 space-y-2 text-xs">
                  <p className="text-ink-soft">{img.origin === "SOURCE" ? "Lue sur la source" : "Ajoutée par un administrateur"} · {formatDate(img.collectedAt, true)}{img.width ? ` · ${img.width}×${img.height}` : ""}</p>
                  <Pill tone={img.reuseAllowed ? "success" : "neutral"}>{img.reuseAllowed ? "Affichage public autorisé" : "Privée"}</Pill>
                  {img.permissionBasis && <p className="text-ink-soft">{img.permissionBasis}</p>}
                  <ActionForm action={setImageReuse} submitLabel="Enregistrer" className="space-y-2">
                    <input type="hidden" name="imageId" value={img.id} />
                    <label className="flex items-center gap-3 text-sm text-ink">
                      <input type="checkbox" name="reuseAllowed" defaultChecked={img.reuseAllowed} className="h-5 w-5 accent-terracotta" />
                      Publication autorisée
                    </label>
                    <input name="permissionBasis" className="field" maxLength={300} defaultValue={img.permissionBasis ?? ""} aria-label="Autorisation (accord, date, personne)" placeholder="Autorisation (accord, date, personne)" />
                  </ActionForm>
                  {img.origin !== "SOURCE" && <ActionButton action={deleteImage.bind(null, img.id)} label="Supprimer" icon={<Trash2 className="w-3 h-3" />} tone="danger" confirm="Supprimer cette photo ?" />}
                </div>
              </li>
            ))}
          </ul>
        )}
        {referenced.length > 0 && (
          <ul className="mb-6 space-y-1 text-xs">
            {referenced.map((img) => (
              <li key={img.id} className="text-ink-soft break-all">
                Référencée à la source, non conservée :{" "}
                <a href={img.url} target="_blank" rel="noopener noreferrer nofollow" className="text-brand-600 hover:underline">{img.url}</a>
              </li>
            ))}
          </ul>
        )}
        <MediaUploadForm listingId={l.id} kind="photo" />
      </SectionCard>

      <SectionCard
        title={`Captures d'écran privées (${l.screenshots.length})`}
        aside={canAgentCapture ? <ActionButton action={requestAgentScreenshot.bind(null, l.id)} label="Capture par l'agent" icon={<Camera className="w-3 h-3" />} tone="info" /> : undefined}
      >
        <p className="text-xs text-ink-soft mb-4">
          Documentation de l&apos;annonce pour la revue, jamais affichée sur le site.
          {canAgentCapture ? "" : ` ${l.source.name} n'autorise pas l'agent à lire ses pages : ajoutez votre propre capture.`}
        </p>
        {l.screenshots.length > 0 && (
          <ul className="grid gap-4 md:grid-cols-2 mb-6">
            {l.screenshots.map((s) => (
              <li key={s.id} className="rounded-xl ring-1 ring-line-soft overflow-hidden">
                <a href={`/api/admin/media/${s.blobId}`} target="_blank" rel="noopener noreferrer" className="relative block h-56 bg-cloud">
                  <Image src={`/api/admin/media/${s.blobId}`} alt={`Capture d'écran privée de l'annonce « ${l.title} »`} fill unoptimized sizes="50vw" className="object-cover object-top" />
                </a>
                <div className="p-3 flex items-center justify-between gap-2 text-xs">
                  <span className="text-ink-soft">{s.method === "AGENT_CAPTURE" ? "Agent" : `Ajoutée par ${people.get(s.capturedById ?? "") ?? "un administrateur"}`} · {formatDate(s.capturedAt, true)}{s.note ? ` · ${s.note}` : ""}</span>
                  <ActionButton action={deleteScreenshot.bind(null, s.id)} label="Supprimer" icon={<Trash2 className="w-3 h-3" />} tone="danger" confirm="Supprimer cette capture ?" />
                </div>
              </li>
            ))}
          </ul>
        )}
        <MediaUploadForm listingId={l.id} kind="screenshot" />
      </SectionCard>

      <SectionCard
        title={`Modifications à la source (${l.changes.length})`}
        aside={l.changes.some((c) => !c.reviewedAt) ? <ActionButton action={quickListingAction.bind(null, l.id, "ACK_CHANGES")} label="Marquer comme examinées" icon={<CheckCircle2 className="w-3 h-3" />} tone="success" /> : undefined}
      >
        {l.changes.length === 0 ? (
          <p className="text-sm text-ink-soft">Aucune modification depuis la découverte.</p>
        ) : (
          <AdminTable columns={[{ label: "Date" }, { label: "Champs modifiés" }, { label: "État" }]}>
            {l.changes.map((c) => (
              <tr key={c.id}>
                <td className="px-6 py-3 text-xs text-ink-soft whitespace-nowrap">{formatDate(c.detectedAt, true)}</td>
                <td className="px-4 py-3 text-xs text-ink">
                  {Object.entries(c.changes as Record<string, { from: unknown; to: unknown }>).map(([k, v]) => (
                    <span key={k} className="block break-words">{k} : {String(v.from ?? "—")} → {String(v.to ?? "—")}</span>
                  ))}
                </td>
                <td className="px-4 py-3">
                  <Pill tone={c.reviewedAt ? "neutral" : "warning"}>{c.reviewedAt ? "Examinée" : c.wasPublished ? "À examiner (publiée)" : "À examiner"}</Pill>
                </td>
              </tr>
            ))}
          </AdminTable>
        )}
      </SectionCard>

      {(pairs.length > 0 || (l.property?.listings.length ?? 0) > 0) && (
        <SectionCard title="Doublons">
          {l.property && l.property.listings.length > 0 && (
            <p className="text-sm text-ink mb-4">
              Groupée avec : {l.property.listings.map((o, i) => (
                <span key={o.id}>{i > 0 && ", "}<Link href={`${DISCOVERY_BASE}/${o.id}`} className="text-brand-600 hover:underline">{o.title}</Link> ({o.source.name})</span>
              ))}
            </p>
          )}
          {pairs.length > 0 && (
            <AdminTable columns={[{ label: "Autre annonce" }, { label: "Score" }, { label: "Statut" }]}>
              {pairs.map((p) => (
                <tr key={p.id}>
                  <td className="px-6 py-3 text-xs"><Link href={`${DISCOVERY_BASE}/${p.other.id}`} className="text-ink hover:text-brand-600">{p.other.title}</Link> <span className="text-ink-soft">({p.other.source.name})</span></td>
                  <td className="px-4 py-3"><Pill tone={DUP_CONFIDENCE[p.confidence].tone}>{`${Math.round(p.score * 100)} % · ${DUP_CONFIDENCE[p.confidence].label}`}</Pill></td>
                  <td className="px-4 py-3"><Pill tone={DUP_STATUS[p.status].tone}>{DUP_STATUS[p.status].label}</Pill></td>
                </tr>
              ))}
            </AdminTable>
          )}
          <p className="text-xs text-ink-soft mt-3">Les paires à examiner se confirment ou se séparent dans <Link href={adminHref({ tab: "duplicates" })} className="text-brand-600 hover:underline">Doublons</Link>.</p>
        </SectionCard>
      )}

      <SectionCard title="Vérifications">
        {l.verificationLogs.length === 0 ? (
          <p className="text-sm text-ink-soft">Jamais vérifiée depuis la découverte.</p>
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

      <SectionCard title="Détails d'extraction">
        <dl className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
          <Fact label="Méthode">{typeof meta.method === "string" ? meta.method : null}</Fact>
          <Fact label="Complétude">{`${l.completenessScore} %`}</Fact>
          <Fact label="Classement">{`${l.rankScore.toFixed(1)} / 100`}</Fact>
          <Fact label="Requête de recherche">{typeof meta.query === "string" ? meta.query : null}</Fact>
        </dl>
        {Array.isArray(meta.issues) && meta.issues.length > 0 && (
          <ul className="mb-4 space-y-1 text-sm text-ink list-disc pl-5">
            {(meta.issues as unknown[]).map((i, n) => <li key={n}>{String(i)}</li>)}
          </ul>
        )}
        {typeof meta.snippet === "string" && meta.snippet && (
          <p className="text-xs text-ink-soft mb-4">Extrait du moteur de recherche (privé, jamais publié) : {meta.snippet}</p>
        )}
        {reasons.length > 0 && (
          <ul className="grid md:grid-cols-2 gap-2 text-sm mb-4">
            {reasons.map((r) => (
              <li key={r.key} className="flex justify-between gap-4 rounded-xl bg-cloud px-4 py-2">
                <span className="text-ink">{r.label}</span>
                <span className="text-ink-soft whitespace-nowrap">{r.points.toFixed(1)} / {r.max}</span>
              </li>
            ))}
          </ul>
        )}
        <pre className="text-xs text-ink bg-cloud rounded-xl p-4 overflow-x-auto whitespace-pre-wrap break-words max-h-96">
          {JSON.stringify({ sourceListingId: l.sourceListingId, extraction: l.extractionMeta, adminOverrides: l.adminOverrides, fingerprint: l.fingerprint }, null, 2)}
        </pre>
        {l.publicationReviews.length > 0 && (
          <div className="mt-4">
            <AdminTable columns={[{ label: "Décision" }, { label: "Par" }, { label: "Statut" }, { label: "Note", className: "hidden md:table-cell" }]}>
              {l.publicationReviews.map((r) => (
                <tr key={r.id}>
                  <td className="px-6 py-3 text-xs text-ink whitespace-nowrap">{formatDate(r.createdAt, true)} · {r.action}{r.mode ? ` (${MODE[r.mode]})` : ""}</td>
                  <td className="px-4 py-3 text-xs text-ink-soft">{people.get(r.reviewerId) ?? r.reviewerId}</td>
                  <td className="px-4 py-3 text-xs text-ink-soft">{DRAFT[r.fromStatus].label} → {DRAFT[r.toStatus].label}</td>
                  <td className="px-4 py-3 text-xs text-ink-soft hidden md:table-cell">{r.note}</td>
                </tr>
              ))}
            </AdminTable>
          </div>
        )}
        {history.length > 0 && (
          <ul className="mt-4 space-y-1 text-xs text-ink-soft">
            {history.map((h) => <li key={h.id}>{formatDate(h.createdAt, true)} — {h.action} par {people.get(h.reviewerId) ?? h.reviewerId}{h.note ? ` : ${h.note}` : ""}</li>)}
          </ul>
        )}
      </SectionCard>
    </DiscoveryShell>
  );
}
