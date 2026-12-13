"use server";

// Administrator controls of the discovery agent (/admin/discovered-listings).
// Every action re-reads the ADMIN role on the server, validates its input and is
// audited (AdminReview; PublicationReview for each publication decision). Nothing
// here runs a crawl inside the request: work is queued and continues after the
// response (`after()`), or at the next scheduled tick.

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Prisma, PublicationMode } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth-guard";
import { consumeRateLimit } from "@/lib/rate-limit";
import { prohibitedReason, registrableDomain } from "@/lib/collector/compliance";
import { OVERRIDABLE_FIELDS, assessDraft, readOverrides, type AdminOverrides } from "@/lib/collector/drafts";
import { freshnessBucket } from "@/lib/collector/freshness";
import { assertSafeUrl } from "@/lib/collector/http/ssrf";
import { normalizeMoroccanPhone } from "@/lib/collector/normalize/contact";
import { classify } from "@/lib/collector/normalize/category";
import { cleanText, fold, slugify } from "@/lib/collector/normalize/text";
import { canonicalizeUrl, urlHash } from "@/lib/collector/pipeline/url";
import { applyAdminAction, autoPublishDrafts, type AdminAction } from "@/lib/collector/publication";
import { enqueueJob } from "@/lib/collector/queue";
import { listingCompleteness } from "@/lib/collector/ranking";
import { runCollectorTick } from "@/lib/collector/runner";
import { cancelSession, pauseSession, resumeSession, SESSION_MODES, startSession, type SessionMode } from "@/lib/collector/sessions";
import { setAutoPublish, setScheduler } from "@/lib/collector/settings";
import type { ActionResult } from "./collector";

const BASE = "/admin/discovered-listings";
const AFTER_BUDGET_MS = 240_000;
const id = z.string().min(1).max(64);

function refresh(listingId?: string) {
  revalidatePath(BASE, "layout");
  if (listingId) revalidatePath(`${BASE}/${listingId}`);
}

/** Works through queued jobs after the response, so a session starts at once instead of at the next tick. */
function workAfterResponse() {
  after(async () => {
    try {
      await runCollectorTick({ budgetMs: AFTER_BUDGET_MS, ownerPrefix: "admin", plan: false });
    } catch (e) {
      console.error("[discovery] run after response failed", e instanceof Error ? e.message : e);
    }
  });
}

const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.string().trim().max(max).nullable());
const optionalNumber = (min: number, max: number) =>
  z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().min(min).max(max).nullable());
const optionalInt = (min: number, max: number) =>
  z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().min(min).max(max).nullable());
const optionalDate = z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.date().nullable());
const optionalBool = z.preprocess((v) => (v === "" || v == null ? null : v === "yes"), z.boolean().nullable());
const optionalId = z.preprocess((v) => (v === "" || v == null ? null : v), z.string().max(64).nullable());
const HOUSING = z.preprocess((v) => (v === "" || v == null ? null : v), z.enum(["ROOM", "STUDIO", "APARTMENT", "COLIVING", "HOMESTAY"]).nullable());

function firstIssue(error: z.ZodError): string {
  const i = error.issues[0];
  return `Champ « ${i.path.join(".")} » : ${i.message}`;
}

// ── Sessions and scheduler ──────────────────────────────────────────────────

export async function startDiscoverySession(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  const parsed = z
    .object({
      mode: z.enum(Object.keys(SESSION_MODES) as [SessionMode, ...SessionMode[]]),
      sourceId: optionalId,
      cityId: optionalId,
      regionId: optionalId,
      recentDays: optionalInt(1, 30),
    })
    .safeParse(Object.fromEntries(["mode", "sourceId", "cityId", "regionId", "recentDays"].map((k) => [k, formData.get(k)])));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const v = parsed.data;
  const r = await startSession({ ...v, trigger: "MANUAL", triggeredBy: `admin:${guard.userId}` });
  if (!r.ok) return { error: r.error };
  await prisma.adminReview.create({
    data: { entityType: "SESSION", entityId: r.session.id, action: r.created ? "START" : "START_EXISTING", reviewerId: guard.userId, changes: v as Prisma.InputJsonValue },
  });
  if (r.session.status === "RUNNING") workAfterResponse();
  refresh();
  if (!r.created) return { ok: `Une session identique est déjà en cours : n° ${r.session.number}.` };
  const notes = ((r.session.plan ?? {}) as { notes?: string[] }).notes ?? [];
  return {
    ok: r.session.status === "COMPLETED"
      ? `Session n° ${r.session.number} terminée aussitôt : ${notes.join(" ") || "rien à collecter pour ce périmètre"} (voir son rapport).`
      : `Session n° ${r.session.number} lancée. Elle continue en arrière-plan ; son rapport s'affiche à la fin.`,
  };
}

export async function controlSession(sessionId: string, action: "PAUSE" | "RESUME" | "CANCEL"): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  const sid = id.parse(sessionId);
  const done = action === "PAUSE" ? await pauseSession(sid) : action === "RESUME" ? await resumeSession(sid) : await cancelSession(sid);
  if (!done) return { error: "Cette session ne peut pas changer d'état maintenant." };
  await prisma.adminReview.create({ data: { entityType: "SESSION", entityId: sid, action, reviewerId: guard.userId } });
  if (action === "RESUME") workAfterResponse();
  refresh();
  return { ok: action === "PAUSE" ? "Session en pause." : action === "RESUME" ? "Session reprise." : "Session annulée : son rapport couvre ce qui a été fait." };
}

export async function saveSchedulerSettings(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  const parsed = z
    .object({
      enabled: z.boolean(),
      listingsEveryHours: z.coerce.number().int().min(6).max(168),
      recentEveryHours: z.coerce.number().int().min(6).max(24),
      residencesEveryDays: z.coerce.number().int().min(1).max(30),
      reverifyDraftsEveryDays: z.coerce.number().int().min(1).max(30),
    })
    .safeParse({
      enabled: formData.get("enabled") === "on",
      listingsEveryHours: formData.get("listingsEveryHours"),
      recentEveryHours: formData.get("recentEveryHours"),
      residencesEveryDays: formData.get("residencesEveryDays"),
      reverifyDraftsEveryDays: formData.get("reverifyDraftsEveryDays"),
    });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const saved = await setScheduler(parsed.data, guard.userId);
  await prisma.adminReview.create({ data: { entityType: "ENGINE", entityId: "scheduler", action: "EDIT", reviewerId: guard.userId, changes: saved as Prisma.InputJsonValue } });
  refresh();
  return { ok: saved.enabled ? "Planification enregistrée." : "Planification désactivée : seules les sessions lancées à la main s'exécutent." };
}

/** Switches automatic publication on (catching up on what was collected) or off. */
export async function setAutoPublication(enabled: boolean): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  await setAutoPublish(z.boolean().parse(enabled), guard.userId);
  await prisma.adminReview.create({ data: { entityType: "ENGINE", entityId: "autoPublish", action: enabled ? "ENABLE" : "DISABLE", reviewerId: guard.userId } });
  if (enabled) {
    after(async () => {
      try {
        await autoPublishDrafts({ limit: 2_000 });
      } catch (e) {
        console.error("[discovery] automatic publication failed", e instanceof Error ? e.message : e);
      }
    });
  }
  refresh();
  return {
    ok: enabled
      ? "Publication automatique activée, à votre nom : ce qui a été collecté et passe les contrôles est publié."
      : "Publication automatique désactivée : chaque annonce attend votre décision.",
  };
}

// ── Decisions on one advertisement ──────────────────────────────────────────

const ACTIONS = ["PUBLISH", "APPROVE", "UNPUBLISH", "REJECT", "ARCHIVE", "RESTORE", "NEEDS_CORRECTION", "MARK_DUPLICATE", "REQUEST_VERIFICATION", "VERIFY_AVAILABLE", "VERIFY_UNAVAILABLE", "ACK_CHANGES"] as const;

async function act(reviewerId: string, listingId: string, action: AdminAction, extra: { mode?: PublicationMode; acknowledgeWarnings?: boolean; note?: string | null; duplicateOfId?: string } = {}): Promise<ActionResult> {
  const r = await applyAdminAction({ listingId, reviewerId, action, ...extra });
  if (action === "REQUEST_VERIFICATION" && r.ok) workAfterResponse();
  refresh(listingId);
  return r.ok ? { ok: r.message } : { error: r.error };
}

/** One-click decisions (buttons): no note, no warnings to acknowledge. */
export async function quickListingAction(listingId: string, action: "UNPUBLISH" | "RESTORE" | "REQUEST_VERIFICATION" | "VERIFY_AVAILABLE" | "VERIFY_UNAVAILABLE" | "ACK_CHANGES" | "ARCHIVE" | "REJECT"): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  return act(guard.userId, id.parse(listingId), z.enum(ACTIONS).parse(action));
}

/** Publication and decisions that take a note, a mode or a confirmation (forms). */
export async function decideListing(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  const parsed = z
    .object({
      listingId: id,
      action: z.enum(ACTIONS),
      mode: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.enum(["FULL_LISTING", "DISCOVERY_CARD"]).optional()),
      acknowledgeWarnings: z.boolean(),
      note: optionalText(500),
      duplicateOfId: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.string().max(64).optional()),
    })
    .safeParse({
      listingId: formData.get("listingId"),
      action: formData.get("action"),
      mode: formData.get("mode"),
      acknowledgeWarnings: formData.get("acknowledgeWarnings") === "on",
      note: formData.get("note"),
      duplicateOfId: formData.get("duplicateOfId"),
    });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const { listingId, action, ...extra } = parsed.data;
  return act(guard.userId, listingId, action, extra);
}

/** The same decision on several advertisements. Publishing several needs the count typed back. */
export async function bulkDecision(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  const ids = [...new Set(formData.getAll("ids").map(String))].filter((x) => x.length > 0 && x.length <= 64).slice(0, 100);
  if (!ids.length) return { error: "Sélectionnez au moins une annonce." };
  const parsed = z
    .object({
      action: z.enum(["PUBLISH", "APPROVE", "REJECT", "ARCHIVE", "REQUEST_VERIFICATION"]),
      mode: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.enum(["FULL_LISTING", "DISCOVERY_CARD"]).optional()),
      acknowledgeWarnings: z.boolean(),
      confirmCount: optionalInt(0, 1000),
      note: optionalText(500),
    })
    .safeParse({
      action: formData.get("bulkAction"),
      mode: formData.get("mode"),
      acknowledgeWarnings: formData.get("acknowledgeWarnings") === "on",
      confirmCount: formData.get("confirmCount"),
      note: formData.get("note"),
    });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const v = parsed.data;
  if ((v.action === "PUBLISH" || v.action === "APPROVE") && v.confirmCount !== ids.length) {
    return { error: `Pour ${v.action === "PUBLISH" ? "publier" : "approuver"} plusieurs annonces, tapez leur nombre (${ids.length}) dans la case de confirmation.` };
  }
  let ok = 0;
  const failures: string[] = [];
  for (const listingId of ids) {
    const r = await applyAdminAction({ listingId, reviewerId: guard.userId, action: v.action, mode: v.mode, acknowledgeWarnings: v.acknowledgeWarnings, note: v.note });
    if (r.ok) ok++;
    else failures.push(r.error);
  }
  await prisma.adminReview.create({ data: { entityType: "EXTERNAL_LISTING", entityId: "bulk", action: `BULK_${v.action}`, reviewerId: guard.userId, note: `${ok}/${ids.length}`, changes: { ids } } });
  if (v.action === "REQUEST_VERIFICATION") workAfterResponse();
  refresh();
  const reasons = [...new Set(failures)].slice(0, 3).join(" · ");
  if (!ok) return { error: `Aucune annonce traitée. ${reasons}` };
  return { ok: `${ok} annonce(s) traitée(s) sur ${ids.length}.${failures.length ? ` ${failures.length} refusée(s) : ${reasons}` : ""}` };
}

// ── Corrections ─────────────────────────────────────────────────────────────

const DRAFT_FIELDS = z.object({
  title: z.string().trim().min(3).max(200),
  type: HOUSING,
  isColocation: z.boolean(),
  furnished: optionalBool,
  priceMonthly: optionalNumber(100, 100_000),
  deposit: optionalNumber(0, 200_000),
  agencyFee: optionalNumber(0, 200_000),
  utilitiesIncluded: optionalBool,
  bedrooms: optionalInt(0, 20),
  bathrooms: optionalInt(0, 20),
  sizeM2: optionalNumber(5, 2_000),
  cityId: optionalId,
  neighborhoodName: optionalText(120),
  publishedAt: optionalDate,
  availableFrom: optionalDate,
});

function draftValues(formData: FormData) {
  const raw: Record<string, unknown> = {};
  for (const k of Object.keys(DRAFT_FIELDS.shape)) raw[k] = formData.get(k);
  raw.isColocation = formData.get("isColocation") === "on";
  return raw;
}

/** Corrects a draft. Corrected fields are kept over later collection runs. */
export async function editDraft(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  const listingId = id.parse(formData.get("listingId"));
  const parsed = DRAFT_FIELDS.safeParse(draftValues(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const factsChecked = formData.get("factsChecked") === "on";
  const note = cleanText(formData.get("note"), 500);
  const before = await prisma.externalListing.findUnique({ where: { id: listingId }, include: { source: { select: { complianceDecision: true, isActive: true } } } });
  if (!before) return { error: "Annonce introuvable." };
  const v = parsed.data;
  if (v.publishedAt && v.publishedAt.getTime() > Date.now() + 86_400_000) return { error: "La date de publication ne peut pas être dans le futur." };
  const city = v.cityId ? await prisma.city.findUnique({ where: { id: v.cityId }, select: { id: true, name: true, regionId: true } }) : null;
  if (v.cityId && !city) return { error: "Ville inconnue." };

  const next: Record<string, unknown> = { ...v, cityName: city?.name ?? null, regionId: city?.regionId ?? null };
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  const overrides: AdminOverrides = { ...readOverrides(before.adminOverrides) };
  for (const f of OVERRIDABLE_FIELDS) {
    if (!(f in next)) continue;
    const from = (before as Record<string, unknown>)[f] ?? null;
    const to = next[f] ?? null;
    const a = from instanceof Date ? from.toISOString() : from;
    const b = to instanceof Date ? to.toISOString() : to;
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    changes[f] = { from: a, to: b };
    overrides[f] = b;
  }
  if (factsChecked) {
    overrides.factsCheckedAt = new Date().toISOString();
    overrides.factsCheckedBy = guard.userId;
  }
  if (!Object.keys(changes).length && !factsChecked && !note) return { ok: "Aucun changement." };

  const data: Prisma.ExternalListingUpdateInput = {
    title: v.title,
    titleNorm: fold(v.title),
    type: v.type,
    isColocation: v.isColocation,
    furnished: v.furnished,
    priceMonthly: v.priceMonthly,
    deposit: v.deposit,
    agencyFee: v.agencyFee,
    utilitiesIncluded: v.utilitiesIncluded,
    bedrooms: v.bedrooms,
    bathrooms: v.bathrooms,
    sizeM2: v.sizeM2,
    neighborhoodName: v.neighborhoodName,
    availableFrom: v.availableFrom,
    city: city ? { connect: { id: city.id } } : { disconnect: true },
    region: city ? { connect: { id: city.regionId } } : { disconnect: true },
    cityName: city?.name ?? null,
    adminOverrides: overrides as Prisma.InputJsonValue,
    ...(note ? { reviewNote: note } : {}),
  };
  if ("publishedAt" in changes) {
    data.publishedAt = v.publishedAt;
    data.publishedAtSource = v.publishedAt ? "ADMIN" : null;
    data.publishedAtPrecision = v.publishedAt ? "DAY" : null;
    data.freshness = freshnessBucket(v.publishedAt);
  }
  data.completenessScore = listingCompleteness({
    title: v.title, priceMonthly: v.priceMonthly, cityId: city?.id ?? null, neighborhoodName: v.neighborhoodName, type: v.type,
    furnished: v.furnished, bedrooms: v.bedrooms, sizeM2: v.sizeM2, imageCount: before.imageCount, publishedAt: v.publishedAt,
    hasText: !!before.description && before.description.length > 40, amenities: before.amenities, hasCoords: before.lat != null, availableFrom: v.availableFrom,
  });
  // An undecided draft is assessed again; a decision (approved, published, rejected, archived) stands.
  const undecided = ["DRAFT_CREATED", "PENDING_REVIEW", "NEEDS_CORRECTION", "PERMISSION_PENDING"].includes(before.draftStatus)
    || (before.draftStatus === "DISCOVERED" && factsChecked);
  if (undecided) {
    const a = assessDraft({ origin: before.origin, title: v.title, cityId: city?.id ?? null, priceMonthly: v.priceMonthly, source: before.source });
    data.draftStatus = a.status;
    data.draftReason = a.reason;
  }
  await prisma.externalListing.update({ where: { id: listingId }, data });
  await prisma.adminReview.create({
    data: { entityType: "EXTERNAL_LISTING", entityId: listingId, action: factsChecked ? "EDIT_AND_CHECK_FACTS" : "EDIT", reviewerId: guard.userId, note, changes: changes as Prisma.InputJsonValue },
  });
  await enqueueJob({ type: "RERANK", triggeredBy: `admin:${guard.userId}` });
  if (undecided) await autoPublishDrafts({ ids: [listingId] });
  refresh(listingId);
  return { ok: factsChecked ? "Corrigée, faits confirmés sur l'annonce d'origine." : "Corrigée. Vos corrections sont conservées lors des prochaines collectes." };
}

// ── Manual capture ──────────────────────────────────────────────────────────

const SUBMISSION = DRAFT_FIELDS.extend({
  url: z.string().trim().min(10).max(2_000),
  title: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.string().trim().min(3).max(200).nullable()),
  contactName: optionalText(120),
  contactPhone: optionalText(40),
  contactEmail: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.string().trim().email().max(200).nullable()),
  bookingUrl: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.string().trim().url().max(500).nullable()),
});

/**
 * Records an advertisement an administrator found (a URL pasted from any site,
 * Facebook or Avito included). Sites the agent may not contact are never fetched:
 * the administrator enters the facts they read. On an approved source, the page is
 * read by the agent (COLLECT_URL), with robots.txt and the source's pace.
 */
export async function submitListingUrl(_prev: ActionResult, formData: FormData): Promise<ActionResult & { listingId?: string }> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  if (!(await consumeRateLimit(`submit:${guard.userId}`, 60, 3_600_000))) return { error: "Trop de saisies en une heure : réessayez plus tard." };
  const raw = { ...draftValues(formData), url: formData.get("url"), title: formData.get("title") };
  for (const k of ["contactName", "contactPhone", "contactEmail", "bookingUrl"]) (raw as Record<string, unknown>)[k] = formData.get(k);
  const parsed = SUBMISSION.safeParse(raw);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const v = parsed.data;
  let url: URL;
  try {
    url = assertSafeUrl(v.url);
  } catch (e) {
    return { error: `Adresse refusée : ${(e as Error).message}` };
  }
  const canonical = canonicalizeUrl(url.toString());
  if (!canonical) return { error: "Adresse invalide." };
  const host = new URL(canonical).hostname;
  const domain = registrableDomain(host);
  const parts = domain.split(".");
  const candidates = parts.map((_, i) => parts.slice(i).join(".")).filter((d) => d.includes("."));
  let source = await prisma.housingSource.findFirst({ where: { domain: { in: candidates } }, orderBy: { createdAt: "asc" } });
  if (!source) {
    source = await prisma.housingSource.create({
      data: {
        key: `candidate-${slugify(domain)}`.slice(0, 80),
        name: domain,
        category: "CLASSIFIEDS",
        websiteUrl: `https://${host}/`,
        domain,
        acquisitionMethod: "HTML",
        complianceDecision: prohibitedReason(domain) ? "BLOCKED" : "PENDING_REVIEW",
        complianceReason: prohibitedReason(domain) ?? "Site d'une annonce saisie par un administrateur : conditions et robots.txt à examiner. L'agent ne le contacte pas.",
        notes: `Ajouté le ${new Date().toISOString().slice(0, 10)} par une saisie manuelle.`,
      },
    });
    await prisma.sourcePermission.create({ data: { sourceId: source.id, kind: "DECISION", status: source.complianceDecision, notes: "Créée par une saisie manuelle d'annonce.", reviewedBy: guard.userId } });
  }
  const hash = urlHash(canonical);
  const existing = await prisma.externalListing.findUnique({ where: { sourceId_urlHash: { sourceId: source.id, urlHash: hash } }, select: { id: true } });
  if (existing) return { ok: "Cette annonce est déjà enregistrée.", listingId: existing.id };

  const city = v.cityId ? await prisma.city.findUnique({ where: { id: v.cityId }, select: { id: true, name: true, regionId: true } }) : null;
  const title = v.title ?? `Annonce à compléter — ${domain}`;
  const cls = classify(title, null, { type: v.type });
  const factsChecked = formData.get("factsChecked") === "on";
  const business = formData.get("isBusinessContact") === "on";
  const runnable = source.isActive && source.complianceDecision === "APPROVED" && ["HTML", "JSON_LD", "SITEMAP"].includes(source.acquisitionMethod);
  const overrides: AdminOverrides = {};
  for (const f of OVERRIDABLE_FIELDS) {
    const val = (v as Record<string, unknown>)[f];
    if (val != null && val !== "" && !(f === "isColocation" && val === false)) overrides[f] = val instanceof Date ? val.toISOString() : val;
  }
  if (city) Object.assign(overrides, { cityId: city.id, cityName: city.name, regionId: city.regionId });
  if (factsChecked) Object.assign(overrides, { factsCheckedAt: new Date().toISOString(), factsCheckedBy: guard.userId });
  const assessed = factsChecked ? assessDraft({ origin: "MANUAL", title, cityId: city?.id ?? null, priceMonthly: v.priceMonthly, source }) : null;
  const now = new Date();
  const created = await prisma.externalListing.create({
    data: {
      sourceId: source.id,
      canonicalUrl: canonical,
      urlHash: hash,
      title,
      titleNorm: fold(title),
      type: v.type ?? cls.type,
      isColocation: v.isColocation || cls.isColocation,
      occupancy: cls.occupancy,
      studentRelevance: cls.studentRelevance,
      furnished: v.furnished,
      priceMonthly: v.priceMonthly,
      price: v.priceMonthly,
      pricePeriod: v.priceMonthly != null ? "MONTH" : null,
      deposit: v.deposit,
      agencyFee: v.agencyFee,
      utilitiesIncluded: v.utilitiesIncluded,
      bedrooms: v.bedrooms,
      bathrooms: v.bathrooms,
      sizeM2: v.sizeM2,
      cityId: city?.id ?? null,
      regionId: city?.regionId ?? null,
      cityName: city?.name ?? null,
      neighborhoodName: v.neighborhoodName,
      publishedAt: v.publishedAt,
      publishedAtSource: v.publishedAt ? "ADMIN" : null,
      publishedAtPrecision: v.publishedAt ? "DAY" : null,
      availableFrom: v.availableFrom,
      freshness: freshnessBucket(v.publishedAt, now),
      firstSeenAt: now,
      lastSeenAt: now,
      availabilityStatus: "UNKNOWN",
      availabilityReason: runnable ? "Nouvelle annonce, en attente de vérification." : "Non vérifiée : confirmez sa disponibilité sur l'annonce d'origine.",
      nextVerificationAt: runnable ? now : null,
      // Contact details only when published by a business for enquiries.
      isBusinessContact: business,
      contactName: business ? v.contactName : null,
      contactPhone: business ? normalizeMoroccanPhone(v.contactPhone) : null,
      contactEmail: business ? (v.contactEmail?.toLowerCase() ?? null) : null,
      bookingUrl: v.bookingUrl,
      origin: "MANUAL",
      draftStatus: runnable ? "COLLECTING" : (assessed?.status ?? "DISCOVERED"),
      draftReason: runnable ? "Source approuvée : lecture de la page en cours." : (assessed?.reason ?? "Saisie manuelle : complétez et confirmez les faits."),
      adminOverrides: overrides as Prisma.InputJsonValue,
      completenessScore: listingCompleteness({
        title, priceMonthly: v.priceMonthly, cityId: city?.id ?? null, neighborhoodName: v.neighborhoodName, type: v.type ?? cls.type, furnished: v.furnished,
        bedrooms: v.bedrooms, sizeM2: v.sizeM2, imageCount: 0, publishedAt: v.publishedAt, hasText: false, amenities: cls.amenities, hasCoords: false, availableFrom: v.availableFrom,
      }),
      extractionMeta: { method: "MANUAL", submittedBy: guard.userId, issues: [], fetchedAt: now.toISOString() },
    },
    select: { id: true },
  });
  await prisma.adminReview.create({ data: { entityType: "EXTERNAL_LISTING", entityId: created.id, action: "SUBMIT_URL", reviewerId: guard.userId, note: canonical } });
  if (runnable) {
    await enqueueJob({ type: "COLLECT_URL", sourceId: source.id, scope: { listingIds: [created.id] }, triggeredBy: `admin:${guard.userId}`, priority: 90 });
    workAfterResponse();
  } else {
    await autoPublishDrafts({ ids: [created.id] });
  }
  refresh();
  return {
    ok: runnable
      ? `Annonce enregistrée : ${source.name} est une source approuvée, l'agent lit la page.`
      : `Annonce enregistrée comme brouillon. ${source.name} n'est pas contacté par l'agent : les faits sont ceux que vous avez saisis.`,
    listingId: created.id,
  };
}

// ── Screenshots and photos ──────────────────────────────────────────────────

/** Asks the agent for a private screenshot; only for an approved source, run by a worker with a browser. */
export async function requestAgentScreenshot(listingId: string): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  const l = await prisma.externalListing.findUnique({ where: { id: id.parse(listingId) }, select: { id: true, source: { select: { id: true, name: true, isActive: true, complianceDecision: true } } } });
  if (!l) return { error: "Annonce introuvable." };
  if (!l.source.isActive || l.source.complianceDecision !== "APPROVED") {
    return { error: `${l.source.name} n'autorise pas l'agent à lire ses pages : téléversez votre propre capture.` };
  }
  const { job, created } = await enqueueJob({ type: "CAPTURE_SCREENSHOTS", sourceId: l.source.id, scope: { listingIds: [l.id] }, triggeredBy: `admin:${guard.userId}`, priority: 60, maxAttempts: 2 });
  await prisma.adminReview.create({ data: { entityType: "EXTERNAL_LISTING", entityId: l.id, action: "REQUEST_SCREENSHOT", reviewerId: guard.userId, note: job.id } });
  refresh(l.id);
  return { ok: created ? "Capture demandée : elle sera faite par le worker qui dispose d'un navigateur." : "Une capture est déjà en file." };
}

export async function deleteScreenshot(screenshotId: string): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  const s = await prisma.listingScreenshot.findUnique({ where: { id: id.parse(screenshotId) } });
  if (!s) return { error: "Capture introuvable." };
  await prisma.listingScreenshot.delete({ where: { id: s.id } });
  await removeBlobIfUnused(s.blobId);
  await prisma.adminReview.create({ data: { entityType: "EXTERNAL_LISTING", entityId: s.listingId, action: "DELETE_SCREENSHOT", reviewerId: guard.userId } });
  refresh(s.listingId);
  return { ok: "Capture supprimée." };
}

/** Allows or withdraws public display of one picture. Allowing needs the permission it rests on. */
export async function setImageReuse(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  const imageId = id.parse(formData.get("imageId"));
  const allow = formData.get("reuseAllowed") === "on";
  const basis = cleanText(formData.get("permissionBasis"), 300);
  if (allow && (!basis || basis.length < 10)) return { error: "Indiquez l'autorisation qui permet de publier cette photo (accord, date, personne)." };
  const img = await prisma.externalListingImage.findUnique({ where: { id: imageId }, select: { id: true, listingId: true, blobId: true } });
  if (!img) return { error: "Photo introuvable." };
  if (allow && !img.blobId) return { error: "Seule une photo conservée par Bayt-Talib peut être affichée." };
  await prisma.externalListingImage.update({ where: { id: img.id }, data: { reuseAllowed: allow, permissionBasis: allow ? basis : null } });
  await prisma.adminReview.create({ data: { entityType: "EXTERNAL_LISTING", entityId: img.listingId, action: allow ? "ALLOW_IMAGE" : "DISALLOW_IMAGE", reviewerId: guard.userId, note: basis } });
  refresh(img.listingId);
  return { ok: allow ? "Photo autorisée à l'affichage public." : "Photo retirée de l'affichage public." };
}

export async function deleteImage(imageId: string): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  const img = await prisma.externalListingImage.findUnique({ where: { id: id.parse(imageId) } });
  if (!img) return { error: "Photo introuvable." };
  if (img.origin === "SOURCE") return { error: "Une photo lue sur la source suit la source ; retirez plutôt son autorisation." };
  await prisma.externalListingImage.delete({ where: { id: img.id } });
  for (const b of [img.blobId, img.thumbBlobId]) if (b) await removeBlobIfUnused(b);
  const imageCount = await prisma.externalListingImage.count({ where: { listingId: img.listingId } });
  await prisma.externalListing.update({ where: { id: img.listingId }, data: { imageCount } });
  await prisma.adminReview.create({ data: { entityType: "EXTERNAL_LISTING", entityId: img.listingId, action: "DELETE_IMAGE", reviewerId: guard.userId } });
  refresh(img.listingId);
  return { ok: "Photo supprimée." };
}

async function removeBlobIfUnused(blobId: string) {
  const [shots, images, thumbs] = await Promise.all([
    prisma.listingScreenshot.count({ where: { blobId } }),
    prisma.externalListingImage.count({ where: { blobId } }),
    prisma.externalListingImage.count({ where: { thumbBlobId: blobId } }),
  ]);
  if (!shots && !images && !thumbs) await prisma.mediaBlob.delete({ where: { id: blobId } }).catch(() => undefined);
}

