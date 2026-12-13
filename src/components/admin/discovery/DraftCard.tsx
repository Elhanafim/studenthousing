// One advertisement found by the discovery agent, as the review dashboard shows it.
// Pictures come from the admin-only media route: nothing on this card is public.

import Image from "next/image";
import Link from "next/link";
import { Archive, ExternalLink, ImageOff, RefreshCw, Send, XCircle, Eye } from "lucide-react";
import type { ComplianceDecision, ContentPolicy } from "@prisma/client";
import { FRESHNESS_LABELS } from "@/lib/collector/freshness";
import { quickListingAction } from "@/lib/actions/discovery";
import type { DraftCard as DraftCardRow } from "@/lib/queries/discovery";
import { ActionButton } from "../ActionControls";
import { ACTION_BUTTON, ACTION_TONE, Pill, formatDate, type Tone } from "../ui";
import { AVAILABILITY, CONTENT, DRAFT, HOUSING_TYPE, ORIGIN, formatPrice } from "../collector/labels";

export const DISCOVERY_BASE = "/admin/discovered-listings";

const PROVENANCE: Record<string, string> = {
  PAGE_TEXT: "date affichée sur l'annonce",
  RELATIVE_TEXT: "durée affichée sur l'annonce",
  SEARCH_ENGINE: "estimée par le moteur de recherche",
  ADMIN: "relevée par un administrateur",
  FEED: "flux de la source",
  API: "API de la source",
};

/** Where the publication date comes from, in words. Never the date the agent found the ad. */
export function provenanceOf(source: string | null): string {
  if (!source) return "source";
  if (source.startsWith("JSON_LD")) return "données structurées de la page";
  if (source.startsWith("META")) return "balises de la page";
  return PROVENANCE[source] ?? source;
}

export function permissionOf(s: { complianceDecision: ComplianceDecision; isActive: boolean; contentPolicy: ContentPolicy }): { label: string; tone: Tone } {
  if (s.complianceDecision === "APPROVED" && s.isActive) return { label: `Reprise : ${CONTENT[s.contentPolicy].toLowerCase()}`, tone: "success" };
  return { label: "Carte de découverte seulement", tone: "warning" };
}

function issuesOf(meta: unknown): string[] {
  const issues = (meta as { issues?: unknown } | null)?.issues;
  return Array.isArray(issues) ? issues.filter((i): i is string => typeof i === "string") : [];
}

export default function DraftCard({ l }: { l: DraftCardRow }) {
  const ds = DRAFT[l.draftStatus];
  const av = AVAILABILITY[l.availabilityStatus];
  const perm = permissionOf(l.source);
  const pendingDup = l.duplicatesAsFirst.length + l.duplicatesAsSecond.length;
  const photo = l.images[0];
  const shot = l.screenshots[0];
  const preview = photo ? (photo.thumbBlobId ?? photo.blobId) : (shot?.blobId ?? null);
  const issues = issuesOf(l.extractionMeta);
  const city = l.city?.name ?? l.cityName;
  const undecided = !["PUBLISHED", "REJECTED", "ARCHIVED"].includes(l.draftStatus);
  const detail = `${DISCOVERY_BASE}/${l.id}`;

  return (
    <article className="bg-white rounded-2xl ring-1 ring-line-soft overflow-hidden flex flex-col">
      <div className="relative h-40 bg-cloud">
        {preview ? (
          <Image
            src={`/api/admin/media/${preview}`}
            alt={photo ? `Photo de l'annonce « ${l.title} »` : `Capture d'écran privée de l'annonce « ${l.title} »`}
            fill
            unoptimized
            sizes="(min-width: 768px) 50vw, 100vw"
            className="object-cover"
          />
        ) : (
          <div className="h-full flex flex-col items-center justify-center gap-2 text-ink-soft">
            <ImageOff className="w-6 h-6" aria-hidden="true" />
            <span className="text-xs">{l._count.images ? `${l._count.images} photo(s) référencée(s), non conservée(s)` : "Aucune photo ni capture"}</span>
          </div>
        )}
        {!photo && shot && <span className="absolute left-3 top-3"><Pill tone="neutral">Capture privée</Pill></span>}
      </div>

      <div className="p-5 flex flex-col gap-3 flex-1">
        <div className="flex items-start gap-3">
          <input
            type="checkbox"
            name="ids"
            value={l.id}
            form="bulk-form"
            className="h-5 w-5 accent-terracotta mt-0.5 shrink-0"
            aria-label={`Sélectionner « ${l.title} »`}
          />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-ink">
              <Link href={detail} className="hover:text-brand-600 line-clamp-2">{l.title}</Link>
            </h2>
            <p className="text-xs text-ink-soft mt-0.5">
              {[l.type ? HOUSING_TYPE[l.type] : null, l.isColocation ? "colocation" : null, [l.neighborhoodName, city].filter(Boolean).join(", ") || "Ville non identifiée"]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </div>

        <p className="text-sm text-ink">
          {l.priceMonthly != null ? <>{formatPrice(l.priceMonthly)} <span className="text-ink-soft">/ mois</span></> : <span className="text-ink-soft">Loyer non indiqué</span>}
        </p>

        <div className="flex flex-wrap gap-1.5">
          <Pill tone={ds.tone}>{ds.label}</Pill>
          <Pill tone={av.tone}>{av.label}</Pill>
          <Pill tone={perm.tone}>{perm.label}</Pill>
          {pendingDup > 0 && <Pill tone="warning">{`Doublon possible (${pendingDup})`}</Pill>}
          {l.propertyId && <Pill tone="info">Groupée avec un doublon</Pill>}
          {l._count.changes > 0 && <Pill tone="warning">{`Modifiée à la source (${l._count.changes})`}</Pill>}
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
          <div>
            <dt className="text-ink-soft">Publiée à la source</dt>
            <dd className="text-ink">
              {l.publishedAt ? `${formatDate(l.publishedAt)} (${provenanceOf(l.publishedAtSource)})` : "Date inconnue"}
              {l.publishedAt && <span className="block text-ink-soft">{FRESHNESS_LABELS[l.freshness]}</span>}
            </dd>
          </div>
          <div>
            <dt className="text-ink-soft">Découverte par l&apos;agent</dt>
            <dd className="text-ink">{formatDate(l.firstSeenAt, true)}</dd>
          </div>
          <div>
            <dt className="text-ink-soft">Source</dt>
            <dd className="text-ink">{l.source.name}<span className="block text-ink-soft">{ORIGIN[l.origin]}</span></dd>
          </div>
          <div>
            <dt className="text-ink-soft">Qualité de l&apos;extraction</dt>
            <dd className="text-ink">
              Complétude {l.completenessScore} %
              <span className="block text-ink-soft">{issues.length ? `${issues.length} point(s) à vérifier` : "Aucun problème relevé"}</span>
            </dd>
          </div>
        </dl>

        {l.draftReason && <p className="text-xs text-ink-soft">{l.draftReason}</p>}

        <div className="flex gap-1.5 flex-wrap mt-auto pt-2">
          <Link href={detail} className={`${ACTION_BUTTON} ${ACTION_TONE.neutral}`}>
            <Eye className="w-3 h-3" aria-hidden="true" /> Examiner
          </Link>
          {undecided || l.draftStatus === "APPROVED" ? (
            <Link href={`${detail}#publier`} className={`${ACTION_BUTTON} ${ACTION_TONE.success}`}>
              <Send className="w-3 h-3" aria-hidden="true" /> Publier…
            </Link>
          ) : null}
          {l.draftStatus !== "REJECTED" && l.draftStatus !== "ARCHIVED" && (
            <ActionButton action={quickListingAction.bind(null, l.id, "REQUEST_VERIFICATION")} label="Vérifier" icon={<RefreshCw className="w-3 h-3" />} tone="info" />
          )}
          {l.draftStatus !== "ARCHIVED" && (
            <ActionButton action={quickListingAction.bind(null, l.id, "ARCHIVE")} label="Archiver" icon={<Archive className="w-3 h-3" />} tone="neutral" confirm="Archiver cette annonce ? Elle quitte la file de revue (et le site si elle était publiée)." />
          )}
          {l.draftStatus !== "REJECTED" && (
            <ActionButton action={quickListingAction.bind(null, l.id, "REJECT")} label="Rejeter" icon={<XCircle className="w-3 h-3" />} tone="danger" confirm="Rejeter cette annonce ? L'enregistrement est conservé." />
          )}
          <a href={l.canonicalUrl} target="_blank" rel="noopener noreferrer nofollow" className={`${ACTION_BUTTON} ${ACTION_TONE.neutral}`}>
            <ExternalLink className="w-3 h-3" aria-hidden="true" /> Original<span className="sr-only"> (nouvel onglet)</span>
          </a>
        </div>
      </div>
    </article>
  );
}
