// Database side of the draft workflow. Two kinds of writers:
//   • the agent: assessPendingDrafts() moves DRAFT_CREATED drafts to the state their
//     content supports (ready for review, to correct, permission pending). It never
//     approves or publishes anything;
//   • an administrator, through applyAdminAction(): publish, approve, unpublish,
//     reject, archive, restore, ask for a correction, mark as a duplicate, verify.
// Every administrator decision writes a PublicationReview (with the checks at that
// moment) and an AdminReview. The database refuses PUBLISHED without an ADMIN publisher.

import type { DraftStatus, ExternalListing, Prisma, PublicationMode } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { linkListingsById } from "./dedupe/run";
import {
  allowedModes, assessDraft, defaultMode, publicationChecklist, readOverrides,
  type Checklist, type ChecklistInput,
} from "./drafts";
import { enqueueJob } from "./queue";
import { getAutoPublish } from "./settings";

// ── Agent: assessment ───────────────────────────────────────────────────────

/** Moves fresh drafts to the state their content supports. Runs after duplicate detection. */
export async function assessPendingDrafts(limit = 2_000): Promise<Record<string, number>> {
  const rows = await prisma.externalListing.findMany({
    where: { draftStatus: "DRAFT_CREATED" },
    select: { id: true, origin: true, title: true, cityId: true, priceMonthly: true, source: { select: { complianceDecision: true, isActive: true } } },
    take: limit,
  });
  const counts: Record<string, number> = {};
  for (const r of rows) {
    const a = assessDraft({ origin: r.origin, title: r.title, cityId: r.cityId, priceMonthly: r.priceMonthly, source: r.source });
    // Guarded on the state read: an administrator's decision taken meanwhile is never overwritten.
    const done = await prisma.externalListing.updateMany({ where: { id: r.id, draftStatus: "DRAFT_CREATED" }, data: { draftStatus: a.status, draftReason: a.reason } });
    if (done.count) counts[a.status] = (counts[a.status] ?? 0) + 1;
  }
  return counts;
}

// ── Automatic publication ───────────────────────────────────────────────────

const GONE = ["UNAVAILABLE", "REMOVED", "EXPIRED"] as const;

/** The administrator automatic publications are recorded under, or null when there is none. */
async function autoPublisher(byUserId: string | null | undefined): Promise<{ id: string; label: string } | null> {
  if (byUserId) {
    const u = await prisma.user.findFirst({ where: { id: byUserId, role: "ADMIN" }, select: { id: true, name: true, email: true } });
    if (u) return { id: u.id, label: u.name ?? u.email ?? u.id };
  }
  // Switched on by default: recorded under the oldest administrator account.
  const first = await prisma.user.findFirst({ where: { role: "ADMIN" }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, email: true } });
  return first ? { id: first.id, label: first.name ?? first.email ?? first.id } : null;
}

export type AutoPublishResult = { enabled: boolean; published: number; fullListings: number; cards: number; skipped: number; skippedReasons: Record<string, number> };

/**
 * When automatic publication is on, publishes every draft that passes the automatic
 * checks: a full listing where the source permits reuse, otherwise a discovery card.
 * Never touches what an administrator decided: rejected, archived, unpublished, or
 * sent back for correction. A draft that fails (no city, gone at the source, already
 * public through a duplicate…) stays a draft, with the reason counted.
 */
export async function autoPublishDrafts(opts: { ids?: string[]; limit?: number } = {}): Promise<AutoPublishResult> {
  const out: AutoPublishResult = { enabled: false, published: 0, fullListings: 0, cards: 0, skipped: 0, skippedReasons: {} };
  const setting = await getAutoPublish();
  if (!setting.enabled) return out;
  out.enabled = true;
  const publisher = await autoPublisher(setting.byUserId);
  if (!publisher) {
    out.skippedReasons["aucun compte administrateur"] = 1;
    return out;
  }
  const rows = await prisma.externalListing.findMany({
    where: {
      ...(opts.ids ? { id: { in: opts.ids } } : {}),
      draftStatus: { in: ["DISCOVERED", "PENDING_REVIEW", "NEEDS_CORRECTION", "PERMISSION_PENDING", "APPROVED"] },
      availabilityStatus: { notIn: [...GONE] },
      publicationReviews: { none: { action: { in: ["UNPUBLISH", "NEEDS_CORRECTION", "REJECT", "ARCHIVE"] } } },
    },
    orderBy: { firstSeenAt: "asc" },
    take: opts.limit ?? 500,
    select: CHECK_SELECT,
  });
  const now = new Date();
  for (const l of rows) {
    const input = await checklistInput(l);
    let done = false;
    for (const mode of allowedModes(l)) {
      const checklist = publicationChecklist(input, mode, now, { automatic: true });
      if (!checklist.canPublish) continue;
      // Re-read the state in the same write: a decision taken meanwhile wins.
      const r = await prisma.externalListing.updateMany({
        where: { id: l.id, draftStatus: l.draftStatus },
        data: {
          draftStatus: "PUBLISHED", publicationMode: mode, sitePublishedAt: now, sitePublishedById: publisher.id,
          draftReason: null, reviewedAt: now, reviewedById: publisher.id,
        },
      });
      if (!r.count) break;
      await prisma.publicationReview.create({
        data: {
          listingId: l.id, action: "AUTO_PUBLISH", fromStatus: l.draftStatus, toStatus: "PUBLISHED", mode,
          checklist: checklist as unknown as Prisma.InputJsonValue, reviewerId: publisher.id,
          note: `Publication automatique (réglage au nom de ${publisher.label}).`,
        },
      });
      out.published++;
      if (mode === "FULL_LISTING") out.fullListings++;
      else out.cards++;
      done = true;
      break;
    }
    if (!done) {
      out.skipped++;
      const first = allowedModes(l)
        .map((m) => publicationChecklist(input, m, now, { automatic: true }).items.find((i) => i.level === "block")?.label)
        .find(Boolean) ?? "état modifié pendant la publication";
      out.skippedReasons[first] = (out.skippedReasons[first] ?? 0) + 1;
    }
  }
  return out;
}

// ── Checks ──────────────────────────────────────────────────────────────────

const CHECK_SELECT = {
  id: true, draftStatus: true, origin: true, title: true, canonicalUrl: true, cityId: true, priceMonthly: true,
  availabilityStatus: true, lastVerifiedAt: true, publishedAt: true, completenessScore: true, adminOverrides: true, propertyId: true,
  source: { select: { id: true, name: true, complianceDecision: true, isActive: true } },
} satisfies Prisma.ExternalListingSelect;

type CheckRow = Prisma.ExternalListingGetPayload<{ select: typeof CHECK_SELECT }>;

async function checklistInput(l: CheckRow): Promise<ChecklistInput> {
  const [imagesTotal, imagesReusable, pendingDuplicates, groupPublished, unreviewedChanges] = await Promise.all([
    prisma.externalListingImage.count({ where: { listingId: l.id, status: { not: "BROKEN" } } }),
    prisma.externalListingImage.count({ where: { listingId: l.id, status: { not: "BROKEN" }, reuseAllowed: true } }),
    prisma.duplicateCandidate.count({ where: { status: "PENDING", OR: [{ listingAId: l.id }, { listingBId: l.id }] } }),
    l.propertyId
      ? prisma.externalListing.findMany({ where: { propertyId: l.propertyId, id: { not: l.id }, draftStatus: "PUBLISHED" }, select: { title: true, source: { select: { name: true } } }, take: 3 })
      : Promise.resolve([]),
    prisma.listingChange.count({ where: { listingId: l.id, reviewedAt: null } }),
  ]);
  return {
    draftStatus: l.draftStatus,
    origin: l.origin,
    title: l.title,
    canonicalUrl: l.canonicalUrl,
    cityId: l.cityId,
    priceMonthly: l.priceMonthly,
    availabilityStatus: l.availabilityStatus,
    lastVerifiedAt: l.lastVerifiedAt,
    publishedAt: l.publishedAt,
    completenessScore: l.completenessScore,
    imagesTotal,
    imagesReusable,
    adminOverrides: readOverrides(l.adminOverrides),
    source: l.source,
    pendingDuplicates,
    publishedInGroup: groupPublished.map((g) => `${g.title} (${g.source.name})`),
    unreviewedChanges,
  };
}

/** The checks of one draft, for the review screen. */
export async function getChecklists(listingId: string): Promise<{ modes: PublicationMode[]; defaultMode: PublicationMode; checklists: Record<string, Checklist> } | null> {
  const l = await prisma.externalListing.findUnique({ where: { id: listingId }, select: CHECK_SELECT });
  if (!l) return null;
  const input = await checklistInput(l);
  const modes = allowedModes(l);
  const checklists: Record<string, Checklist> = {};
  for (const m of ["FULL_LISTING", "DISCOVERY_CARD"] as const) checklists[m] = publicationChecklist(input, m);
  return { modes, defaultMode: defaultMode(l), checklists };
}

// ── Administrator actions ───────────────────────────────────────────────────

export type AdminAction =
  | "PUBLISH" | "APPROVE" | "UNPUBLISH" | "REJECT" | "ARCHIVE" | "RESTORE" | "NEEDS_CORRECTION" | "MARK_DUPLICATE"
  | "REQUEST_VERIFICATION" | "VERIFY_AVAILABLE" | "VERIFY_UNAVAILABLE" | "ACK_CHANGES";

export type ActionInput = {
  listingId: string;
  reviewerId: string;
  action: AdminAction;
  mode?: PublicationMode;
  /** Required to publish or approve a draft that has warnings. */
  acknowledgeWarnings?: boolean;
  note?: string | null;
  /** MARK_DUPLICATE: the advertisement this one duplicates. */
  duplicateOfId?: string;
};

export type ActionOutcome = { ok: true; message: string; status: DraftStatus } | { ok: false; error: string; checklist?: Checklist };

const UNDECIDED: DraftStatus[] = ["DISCOVERED", "COLLECTING", "DRAFT_CREATED", "PENDING_REVIEW", "NEEDS_CORRECTION", "PERMISSION_PENDING"];

async function record(
  l: Pick<ExternalListing, "id" | "draftStatus">,
  to: DraftStatus,
  input: ActionInput,
  data: Prisma.ExternalListingUpdateInput,
  extra: { mode?: PublicationMode | null; checklist?: Checklist | null } = {},
): Promise<void> {
  await prisma.$transaction([
    prisma.externalListing.update({ where: { id: l.id }, data: { ...data, draftStatus: to, reviewedAt: new Date(), reviewedById: input.reviewerId } }),
    prisma.publicationReview.create({
      data: {
        listingId: l.id,
        action: input.action,
        fromStatus: l.draftStatus,
        toStatus: to,
        mode: extra.mode ?? null,
        checklist: (extra.checklist ?? undefined) as Prisma.InputJsonValue | undefined,
        reviewerId: input.reviewerId,
        note: input.note || null,
      },
    }),
    prisma.adminReview.create({
      data: {
        entityType: "EXTERNAL_LISTING",
        entityId: l.id,
        action: input.action,
        reviewerId: input.reviewerId,
        note: input.note || null,
        changes: { draftStatus: { from: l.draftStatus, to }, ...(extra.mode ? { mode: extra.mode } : {}) },
      },
    }),
  ]);
}

/** One administrator decision on one advertisement. The caller has checked the ADMIN role. */
export async function applyAdminAction(input: ActionInput): Promise<ActionOutcome> {
  const l = await prisma.externalListing.findUnique({ where: { id: input.listingId }, select: { ...CHECK_SELECT, verificationRequestedAt: true, source: { select: { ...CHECK_SELECT.source.select, adapterKey: true } } } });
  if (!l) return { ok: false, error: "Annonce introuvable." };
  const now = new Date();

  switch (input.action) {
    case "PUBLISH":
    case "APPROVE": {
      const mode = input.mode ?? defaultMode(l);
      if (!allowedModes(l).includes(mode)) return { ok: false, error: "Cette source n'autorise que la carte de découverte." };
      if (l.draftStatus === "PUBLISHED") return { ok: false, error: "Déjà publiée." };
      if (input.action === "APPROVE" && l.draftStatus === "APPROVED") return { ok: false, error: "Déjà approuvée." };
      const checklist = publicationChecklist(await checklistInput(l), mode, now);
      if (!checklist.canPublish) {
        const blocking = checklist.items.filter((i) => i.level === "block").map((i) => i.detail);
        return { ok: false, error: `Publication impossible : ${blocking.join(" ")}`, checklist };
      }
      if (checklist.warnings > 0 && !input.acknowledgeWarnings) {
        return { ok: false, error: `${checklist.warnings} avertissement(s) : confirmez les avoir lus.`, checklist };
      }
      if (input.action === "APPROVE") {
        await record(l, "APPROVED", input, { publicationMode: mode, draftReason: null }, { mode, checklist });
        return { ok: true, message: "Annonce approuvée. Elle n'est pas encore publique : utilisez « Publier ».", status: "APPROVED" };
      }
      await record(
        l,
        "PUBLISHED",
        input,
        { publicationMode: mode, sitePublishedAt: now, sitePublishedById: input.reviewerId, draftReason: null, archivedAt: null },
        { mode, checklist },
      );
      // The administrator has seen the listing as it is now: pending source changes are reviewed.
      await prisma.listingChange.updateMany({ where: { listingId: l.id, reviewedAt: null }, data: { reviewedAt: now, reviewedById: input.reviewerId } });
      return { ok: true, message: mode === "DISCOVERY_CARD" ? "Publiée en carte de découverte." : "Annonce publiée.", status: "PUBLISHED" };
    }
    case "UNPUBLISH": {
      if (l.draftStatus !== "PUBLISHED") return { ok: false, error: "Cette annonce n'est pas publiée." };
      await record(l, "APPROVED", input, { draftReason: input.note || "Retirée du site par un administrateur." });
      return { ok: true, message: "Retirée du site. Elle reste approuvée et peut être republiée.", status: "APPROVED" };
    }
    case "REJECT": {
      if (l.draftStatus === "REJECTED") return { ok: false, error: "Déjà rejetée." };
      await record(l, "REJECTED", input, { draftReason: input.note || null });
      return { ok: true, message: "Annonce rejetée. L'enregistrement est conservé.", status: "REJECTED" };
    }
    case "ARCHIVE": {
      if (l.draftStatus === "ARCHIVED") return { ok: false, error: "Déjà archivée." };
      await record(l, "ARCHIVED", input, { archivedAt: now, draftReason: input.note || null });
      return { ok: true, message: "Annonce archivée.", status: "ARCHIVED" };
    }
    case "RESTORE": {
      if (l.draftStatus !== "REJECTED" && l.draftStatus !== "ARCHIVED") return { ok: false, error: "Seule une annonce rejetée ou archivée se restaure." };
      const a = assessDraft({ origin: l.origin, title: l.title, cityId: l.cityId, priceMonthly: l.priceMonthly, source: l.source });
      await record(l, a.status, input, { archivedAt: null, draftReason: a.reason });
      return { ok: true, message: "Annonce restaurée parmi les brouillons.", status: a.status };
    }
    case "NEEDS_CORRECTION": {
      if (!input.note?.trim()) return { ok: false, error: "Indiquez ce qui est à corriger." };
      await record(l, "NEEDS_CORRECTION", input, { draftReason: input.note.trim() });
      return { ok: true, message: l.draftStatus === "PUBLISHED" ? "Retirée du site et marquée à corriger." : "Marquée à corriger.", status: "NEEDS_CORRECTION" };
    }
    case "MARK_DUPLICATE": {
      const otherId = input.duplicateOfId?.trim();
      if (!otherId || otherId === l.id) return { ok: false, error: "Choisissez l'annonce dont celle-ci est le doublon." };
      const other = await prisma.externalListing.findUnique({ where: { id: otherId }, select: { id: true, title: true } });
      if (!other) return { ok: false, error: "Annonce de référence introuvable." };
      await linkListingsById(l.id, other.id);
      const [a, b] = l.id < other.id ? [l.id, other.id] : [other.id, l.id];
      await prisma.duplicateCandidate.upsert({
        where: { listingAId_listingBId: { listingAId: a, listingBId: b } },
        create: { listingAId: a, listingBId: b, score: 1, confidence: "HIGH", signals: { manual: true }, status: "CONFIRMED", reviewedById: input.reviewerId, reviewedAt: now },
        update: { status: "CONFIRMED", reviewedById: input.reviewerId, reviewedAt: now },
      });
      // Both records stay; this one leaves the review queue (and the site) as a confirmed duplicate.
      await record(l, "ARCHIVED", { ...input, note: input.note || `Doublon de « ${other.title} »` }, { archivedAt: now, draftReason: `Doublon de « ${other.title} » (${other.id}).` });
      return { ok: true, message: "Marquée comme doublon et archivée. Les deux annonces sont conservées et regroupées.", status: "ARCHIVED" };
    }
    case "REQUEST_VERIFICATION": {
      const runnable = l.source.isActive && l.source.complianceDecision === "APPROVED" && !!l.source.adapterKey;
      await prisma.externalListing.update({ where: { id: l.id }, data: { verificationRequestedAt: now, ...(runnable ? { nextVerificationAt: now } : {}) } });
      await prisma.adminReview.create({ data: { entityType: "EXTERNAL_LISTING", entityId: l.id, action: "REQUEST_VERIFICATION", reviewerId: input.reviewerId, note: input.note || null } });
      if (runnable) {
        const { job } = await enqueueJob({ type: "VERIFY_LISTINGS", sourceId: l.source.id, scope: { listingIds: [l.id] }, triggeredBy: `admin:${input.reviewerId}`, priority: 100 });
        return { ok: true, message: `Vérification lancée sur ${l.source.name} (tâche ${job.id}).`, status: l.draftStatus };
      }
      return {
        ok: true,
        message: `${l.source.name} n'est pas une source que l'agent peut contacter : ouvrez l'annonce d'origine et confirmez sa disponibilité à la main.`,
        status: l.draftStatus,
      };
    }
    case "VERIFY_AVAILABLE":
    case "VERIFY_UNAVAILABLE": {
      const available = input.action === "VERIFY_AVAILABLE";
      const status = available ? "AVAILABLE" : "UNAVAILABLE";
      const day = now.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Casablanca" });
      const reason = available
        ? `Vérifiée à la main sur ${l.source.name} par un administrateur le ${day}.`
        : `Indisponible sur ${l.source.name}, d'après un administrateur le ${day}.`;
      const prev = await prisma.externalListing.findUniqueOrThrow({ where: { id: l.id }, select: { availabilityStatus: true } });
      await prisma.$transaction([
        prisma.externalListing.update({
          where: { id: l.id },
          data: { availabilityStatus: status, availabilityReason: reason, lastVerifiedAt: now, verificationRequestedAt: null, consecutiveGoneChecks: 0, consecutiveErrorChecks: 0 },
        }),
        prisma.verificationLog.create({
          data: { listingId: l.id, outcome: available ? "OK" : "RENTED", previousStatus: prev.availabilityStatus, newStatus: status, reason: `Vérification manuelle${input.note ? ` : ${input.note}` : ""}` },
        }),
        prisma.adminReview.create({ data: { entityType: "EXTERNAL_LISTING", entityId: l.id, action: input.action, reviewerId: input.reviewerId, note: input.note || null } }),
      ]);
      return { ok: true, message: available ? "Disponibilité confirmée." : "Marquée indisponible.", status: l.draftStatus };
    }
    case "ACK_CHANGES": {
      const r = await prisma.listingChange.updateMany({ where: { listingId: l.id, reviewedAt: null }, data: { reviewedAt: now, reviewedById: input.reviewerId } });
      await prisma.adminReview.create({ data: { entityType: "EXTERNAL_LISTING", entityId: l.id, action: "ACK_CHANGES", reviewerId: input.reviewerId, note: `${r.count} modification(s)` } });
      return { ok: true, message: `${r.count} modification(s) marquée(s) comme examinée(s).`, status: l.draftStatus };
    }
  }
}

/** True for states an administrator has not decided yet. */
export function isUndecided(s: DraftStatus): boolean {
  return UNDECIDED.includes(s);
}
