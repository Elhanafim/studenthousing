"use server";

// Admin controls for the collection engine. Every action re-checks the admin role,
// validates its input, and leaves an audit row (AdminReview, SourcePermission).
// Long work never runs inside the request: a job is queued, and `after()` works
// through it once the response has been sent, within the route's time limit.

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth-guard";
import { adapterExists } from "@/lib/collector/adapters";
import { evaluateCompliance, registrableDomain } from "@/lib/collector/compliance";
import { cancelJob, enqueueJob, retryJob } from "@/lib/collector/queue";
import { runCollectorTick } from "@/lib/collector/runner";
import { setPaused } from "@/lib/collector/settings";
import { linkListingsById, separateFromProperty } from "@/lib/collector/dedupe/run";
import type { JobScope } from "@/lib/collector/adapters/types";

export type ActionResult = { ok?: string; error?: string };

/** Time an admin-triggered run may take after the response; the route allows 300 s. */
const AFTER_BUDGET_MS = 240_000;

const SOURCE_JOB_TYPES = ["DISCOVER_LISTINGS", "DISCOVER_RESIDENCES", "SYNC_UNIVERSITIES", "VERIFY_LISTINGS"] as const;
const MAINTENANCE_JOB_TYPES = ["DEDUPE", "RERANK", "REVIEW_STALE", "REFRESH_COMPLIANCE", "DISCOVER_SOURCES"] as const;

function refresh() {
  revalidatePath("/admin");
}

/** Works through one queued job after the response, so the admin sees real progress in « Tâches ». */
function runAfterResponse(jobId: string) {
  after(async () => {
    try {
      await runCollectorTick({ budgetMs: AFTER_BUDGET_MS, ownerPrefix: "admin", plan: false, jobId });
    } catch (e) {
      console.error("[collector] admin run failed", e instanceof Error ? e.message : e);
    }
  });
}

async function audit(entityType: string, entityId: string, action: string, reviewerId: string, note?: string | null, changes?: Prisma.InputJsonValue) {
  await prisma.adminReview.create({ data: { entityType, entityId, action, reviewerId, note: note || null, changes } });
}

const id = z.string().min(1).max(64);

// ── Engine ──────────────────────────────────────────────────────────────────

export async function pauseCollector(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  const reason = z.string().max(300).optional().parse(formData.get("reason") || undefined);
  await setPaused(true, guard.userId, reason);
  await audit("ENGINE", "collector", "PAUSE", guard.userId, reason);
  refresh();
  return { ok: "Collecte en pause. Les tests de source restent possibles." };
}

export async function resumeCollector(): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  await setPaused(false, guard.userId);
  await audit("ENGINE", "collector", "RESUME", guard.userId);
  refresh();
  return { ok: "Collecte reprise." };
}

export async function runMaintenance(type: (typeof MAINTENANCE_JOB_TYPES)[number]): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  const t = z.enum(MAINTENANCE_JOB_TYPES).parse(type);
  if (t === "DISCOVER_SOURCES" && !process.env.BRAVE_SEARCH_API_KEY) {
    return { error: "La recherche de sources demande la variable BRAVE_SEARCH_API_KEY (API Brave Search)." };
  }
  const { job, created } = await enqueueJob({ type: t, triggeredBy: `admin:${guard.userId}`, priority: 50 });
  runAfterResponse(job.id);
  refresh();
  return { ok: created ? "Tâche lancée. Suivez-la dans « Tâches »." : "Cette tâche est déjà en file ou en cours." };
}

/** Runs one kind of collection for one source, or for every active source, optionally limited to a region or cities. */
export async function runScoped(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  const parsed = z
    .object({
      type: z.enum(SOURCE_JOB_TYPES),
      sourceId: z.string().max(64).optional(),
      regionId: z.string().max(64).optional(),
      cityId: z.string().max(64).optional(),
    })
    .safeParse({
      type: formData.get("type"),
      sourceId: formData.get("sourceId") || undefined,
      regionId: formData.get("regionId") || undefined,
      cityId: formData.get("cityId") || undefined,
    });
  if (!parsed.success) return { error: "Choisissez un type de collecte valide." };
  const { type, sourceId, regionId, cityId } = parsed.data;

  const sources = await prisma.housingSource.findMany({
    where: { isActive: true, complianceDecision: "APPROVED", ...(sourceId ? { id: sourceId } : {}) },
    select: { id: true, name: true, adapterKey: true },
  });
  if (!sources.length) return { error: sourceId ? "Cette source n'est pas active." : "Aucune source active." };

  const scope: JobScope | null = cityId ? { cityIds: [cityId] } : regionId ? { regionId } : null;
  const ids: string[] = [];
  let created = 0;
  for (const s of sources) {
    const r = await enqueueJob({ type, sourceId: s.id, scope, triggeredBy: `admin:${guard.userId}`, priority: 50 });
    ids.push(r.job.id);
    if (r.created) created++;
  }
  if (ids.length === 1) runAfterResponse(ids[0]);
  await audit("ENGINE", "collector", "RUN", guard.userId, null, { type, sourceId: sourceId ?? null, regionId: regionId ?? null, cityId: cityId ?? null, jobs: ids.length });
  refresh();
  return {
    ok:
      ids.length === 1
        ? created ? "Collecte lancée. Suivez-la dans « Tâches »." : "Cette collecte est déjà en file ou en cours."
        : `${created} tâche(s) ajoutée(s) pour ${sources.length} source(s) ; la planification les exécute dans les 15 minutes.`,
  };
}

export async function cancelCollectionJob(jobId: string): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  const done = await cancelJob(id.parse(jobId));
  if (done) await audit("JOB", jobId, "CANCEL", guard.userId);
  refresh();
  return done ? { ok: "Tâche annulée." } : { error: "Cette tâche n'est plus en file ni en cours." };
}

export async function retryCollectionJob(jobId: string): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  const done = await retryJob(id.parse(jobId));
  if (done) {
    await audit("JOB", jobId, "RETRY", guard.userId);
    runAfterResponse(jobId);
  }
  refresh();
  return done ? { ok: "Tâche relancée." } : { error: "Seule une tâche échouée ou annulée peut être relancée." };
}

// ── Sources ─────────────────────────────────────────────────────────────────

const CATEGORY = z.enum(["MARKETPLACE", "CLASSIFIEDS", "AGENCY", "AGGREGATOR", "RESIDENCE_OPERATOR", "UNIVERSITY", "PUBLIC_INSTITUTION", "OPEN_DATA", "PARTNER_FEED", "SOCIAL_MEDIA", "MANUAL"]);
const METHOD = z.enum(["OFFICIAL_API", "OPEN_DATA_API", "PARTNER_FEED", "RSS", "SITEMAP", "JSON_LD", "HTML", "MANUAL"]);

const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.string().trim().max(max).nullable());
const optionalUrl = z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.string().trim().url().max(500).nullable());
const intIn = (min: number, max: number) => z.coerce.number().int().min(min).max(max);

const SOURCE_FIELDS = z.object({
  name: z.string().trim().min(2).max(120),
  websiteUrl: z.string().trim().url().max(500),
  category: CATEGORY,
  acquisitionMethod: METHOD,
  adapterKey: optionalText(60),
  config: optionalText(5000),
  apiAvailability: z.enum(["OFFICIAL_PUBLIC", "PARTNER_ONLY", "NONE", "UNKNOWN"]),
  permissionStatus: z.enum(["GRANTED", "OPEN_LICENSE", "NOT_REQUIRED", "UNKNOWN", "DENIED"]),
  permissionEvidence: optionalText(2000),
  robotsStatus: z.enum(["ALLOWED", "PARTIAL", "DISALLOWED", "NOT_APPLICABLE", "UNREACHABLE", "UNKNOWN"]),
  robotsNotes: optionalText(2000),
  termsStatus: z.enum(["PERMITS", "SILENT", "PROHIBITS", "NOT_REVIEWED", "NOT_APPLICABLE"]),
  termsUrl: optionalUrl,
  termsNotes: optionalText(2000),
  contentPolicy: z.enum(["FULL", "EXCERPT", "FACTS_ONLY", "LINK_ONLY"]),
  imagePolicy: z.enum(["STORE", "HOTLINK", "NONE"]),
  trustLevel: intIn(0, 100),
  discoveryIntervalMinutes: intIn(60, 43_200),
  verifyIntervalMinutes: intIn(60, 43_200),
  minRequestIntervalMs: intIn(1000, 600_000),
  maxRequestsPerRun: intIn(1, 5000),
  supportedCities: optionalText(2000),
  autoApprove: z.boolean(),
  notes: optionalText(4000),
});

function sourceFormValues(formData: FormData) {
  const raw: Record<string, unknown> = {};
  for (const key of Object.keys(SOURCE_FIELDS.shape)) raw[key] = formData.get(key);
  raw.autoApprove = formData.get("autoApprove") === "on";
  return raw;
}

function firstIssue(error: z.ZodError): string {
  const i = error.issues[0];
  return `Champ « ${i.path.join(".")} » : ${i.message}`;
}

export async function saveSource(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  const sourceId = id.parse(formData.get("sourceId"));
  const parsed = SOURCE_FIELDS.safeParse(sourceFormValues(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const v = parsed.data;

  let config: Prisma.InputJsonValue | undefined;
  if (v.config) {
    try {
      config = JSON.parse(v.config) as Prisma.InputJsonValue;
    } catch {
      return { error: "La configuration doit être du JSON valide." };
    }
  }
  if (v.adapterKey && !adapterExists(v.adapterKey)) return { error: `Adaptateur inconnu : ${v.adapterKey}` };

  const before = await prisma.housingSource.findUnique({ where: { id: sourceId } });
  if (!before) return { error: "Source introuvable." };

  const domain = registrableDomain(v.websiteUrl);
  const next = {
    ...v,
    domain,
    supportedCities: (v.supportedCities ?? "").split(",").map((c) => c.trim().toLowerCase()).filter(Boolean),
    config,
  };
  const check = evaluateCompliance({ ...before, ...next, adapterKey: next.adapterKey }, adapterExists);
  // A source can stay active only while its review supports collection (also a DB constraint).
  const isActive = before.isActive && check.decision === "APPROVED";
  const now = new Date();

  const reviewRows: Prisma.SourcePermissionCreateManyInput[] = [];
  const row = (kind: Prisma.SourcePermissionCreateManyInput["kind"], status: string, notes?: string | null, evidenceUrl?: string | null) =>
    reviewRows.push({ sourceId, kind, status, notes: notes ?? null, evidenceUrl: evidenceUrl ?? null, reviewedBy: guard.userId });
  if (before.permissionStatus !== v.permissionStatus || before.permissionEvidence !== v.permissionEvidence) {
    row(v.permissionStatus === "GRANTED" ? "PERMISSION_GRANTED" : before.permissionStatus === "GRANTED" ? "PERMISSION_REVOKED" : "DECISION", v.permissionStatus, v.permissionEvidence);
  }
  if (before.termsStatus !== v.termsStatus || before.termsNotes !== v.termsNotes) row("TERMS_REVIEW", v.termsStatus, v.termsNotes, v.termsUrl);
  if (before.robotsStatus !== v.robotsStatus) row("ROBOTS_CHECK", v.robotsStatus, v.robotsNotes);
  if (before.apiAvailability !== v.apiAvailability) row("API_CHECK", v.apiAvailability);
  if (before.complianceDecision !== check.decision) row("DECISION", check.decision, check.reasons.join(" "));

  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const [k, to] of Object.entries(next)) {
    const from = (before as Record<string, unknown>)[k];
    if (JSON.stringify(from ?? null) !== JSON.stringify(to ?? null)) changes[k] = { from: from ?? null, to: to ?? null };
  }

  await prisma.$transaction([
    prisma.housingSource.update({
      where: { id: sourceId },
      data: {
        ...next,
        config: next.config === undefined ? Prisma.DbNull : next.config,
        complianceDecision: check.decision,
        complianceReason: check.reasons.join(" "),
        isActive,
        termsReviewedAt: before.termsStatus !== v.termsStatus || before.termsNotes !== v.termsNotes ? now : before.termsReviewedAt,
        robotsCheckedAt: before.robotsStatus !== v.robotsStatus ? now : before.robotsCheckedAt,
      },
    }),
    prisma.sourcePermission.createMany({ data: reviewRows }),
    prisma.adminReview.create({
      data: { entityType: "SOURCE", entityId: sourceId, action: "EDIT", reviewerId: guard.userId, changes: changes as Prisma.InputJsonValue },
    }),
  ]);
  refresh();
  if (before.isActive && !isActive) return { error: `Enregistré, mais la source a été désactivée : ${check.reasons.join(" ")}` };
  return { ok: `Enregistré. Décision de conformité : ${DECISION_LABEL[check.decision]}.` };
}

const DECISION_LABEL = { APPROVED: "approuvée", BLOCKED: "bloquée", PENDING_REVIEW: "en revue" } as const;

export async function createSource(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  const parsed = z
    .object({
      key: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{1,59}$/, "lettres minuscules, chiffres et tirets"),
      name: z.string().trim().min(2).max(120),
      websiteUrl: z.string().trim().url().max(500),
      category: CATEGORY,
      acquisitionMethod: METHOD,
    })
    .safeParse({
      key: formData.get("key"),
      name: formData.get("name"),
      websiteUrl: formData.get("websiteUrl"),
      category: formData.get("category"),
      acquisitionMethod: formData.get("acquisitionMethod"),
    });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const v = parsed.data;
  if (await prisma.housingSource.findUnique({ where: { key: v.key }, select: { id: true } })) return { error: "Cette clé existe déjà." };

  const draft = {
    ...v,
    domain: registrableDomain(v.websiteUrl),
    adapterKey: null,
    permissionStatus: "UNKNOWN" as const,
    permissionEvidence: null,
    robotsStatus: "UNKNOWN" as const,
    termsStatus: "NOT_REVIEWED" as const,
    contentPolicy: "LINK_ONLY" as const,
    imagePolicy: "NONE" as const,
  };
  const check = evaluateCompliance(draft, adapterExists);
  const source = await prisma.housingSource.create({
    data: { ...draft, complianceDecision: check.decision, complianceReason: check.reasons.join(" "), isActive: false },
  });
  await prisma.sourcePermission.create({
    data: { sourceId: source.id, kind: "DECISION", status: check.decision, notes: `Ajoutée par un administrateur. ${check.reasons.join(" ")}`, reviewedBy: guard.userId },
  });
  await audit("SOURCE", source.id, "CREATE", guard.userId);
  refresh();
  return { ok: `Source ajoutée (${DECISION_LABEL[check.decision]}). Complétez sa revue de conformité avant de l'activer.` };
}

export async function setSourceActive(sourceId: string, active: boolean): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  const source = await prisma.housingSource.findUnique({ where: { id: id.parse(sourceId) } });
  if (!source) return { error: "Source introuvable." };
  if (active) {
    const check = evaluateCompliance(source, adapterExists);
    if (check.decision !== "APPROVED") {
      await prisma.housingSource.update({ where: { id: source.id }, data: { complianceDecision: check.decision, complianceReason: check.reasons.join(" ") } });
      refresh();
      return { error: `Activation impossible : ${check.reasons.join(" ")}` };
    }
    await prisma.housingSource.update({ where: { id: source.id }, data: { isActive: true, complianceDecision: "APPROVED", complianceReason: check.reasons.join(" ") } });
  } else {
    await prisma.housingSource.update({ where: { id: source.id }, data: { isActive: false } });
  }
  await prisma.sourcePermission.create({
    data: { sourceId: source.id, kind: "DECISION", status: active ? "ACTIVATED" : "DEACTIVATED", notes: "Par un administrateur.", reviewedBy: guard.userId },
  });
  await audit("SOURCE", source.id, active ? "ACTIVATE" : "DEACTIVATE", guard.userId);
  refresh();
  return { ok: active ? "Source activée." : "Source désactivée." };
}

export async function runSource(sourceId: string, type: (typeof SOURCE_JOB_TYPES)[number]): Promise<ActionResult> {
  const fd = new FormData();
  fd.set("type", type);
  fd.set("sourceId", sourceId);
  return runScoped({}, fd);
}

/** Dry run: a few requests, nothing stored but the report. Allowed while paused; never contacts a blocked source. */
export async function testSource(sourceId: string): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  const source = await prisma.housingSource.findUnique({ where: { id: id.parse(sourceId) }, select: { id: true, complianceDecision: true } });
  if (!source) return { error: "Source introuvable." };
  if (source.complianceDecision === "BLOCKED") return { error: "Source bloquée : elle n'est jamais contactée, même pour un test." };
  const { job, created } = await enqueueJob({ type: "TEST_SOURCE", sourceId: source.id, triggeredBy: `admin:${guard.userId}`, priority: 100, maxAttempts: 1 });
  runAfterResponse(job.id);
  refresh();
  return { ok: created ? "Test lancé : le rapport s'affiche sur cette page en fin d'exécution." : "Un test est déjà en cours." };
}

// ── Imported listings ───────────────────────────────────────────────────────

export async function reviewExternalListing(listingId: string, decision: "APPROVED" | "REJECTED"): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  const d = z.enum(["APPROVED", "REJECTED"]).parse(decision);
  await prisma.externalListing.update({
    where: { id: id.parse(listingId) },
    data: { reviewStatus: d, reviewedAt: new Date(), reviewedById: guard.userId },
  });
  await audit("EXTERNAL_LISTING", listingId, d === "APPROVED" ? "APPROVE" : "REJECT", guard.userId);
  refresh();
  return { ok: d === "APPROVED" ? "Annonce publiée." : "Annonce rejetée." };
}

export async function markListingUnavailable(listingId: string): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  await prisma.externalListing.update({
    where: { id: id.parse(listingId) },
    data: { availabilityStatus: "UNAVAILABLE", availabilityReason: "Marquée indisponible par un administrateur." },
  });
  await audit("EXTERNAL_LISTING", listingId, "MARK_UNAVAILABLE", guard.userId);
  refresh();
  return { ok: "Annonce marquée indisponible." };
}

/** Re-checks one advertisement on its source now (respecting robots.txt and rate limits). */
export async function verifyListingNow(listingId: string): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  const l = await prisma.externalListing.findUnique({
    where: { id: id.parse(listingId) },
    select: { id: true, source: { select: { id: true, isActive: true, complianceDecision: true } } },
  });
  if (!l) return { error: "Annonce introuvable." };
  if (!l.source.isActive || l.source.complianceDecision !== "APPROVED") return { error: "Sa source n'est pas active : aucune requête n'est envoyée." };
  const { job } = await enqueueJob({ type: "VERIFY_LISTINGS", sourceId: l.source.id, scope: { listingIds: [l.id] }, triggeredBy: `admin:${guard.userId}`, priority: 100 });
  runAfterResponse(job.id);
  await audit("EXTERNAL_LISTING", l.id, "VERIFY", guard.userId);
  refresh();
  return { ok: "Vérification lancée." };
}

const LISTING_EDIT = z.object({
  listingId: id,
  title: z.string().trim().min(3).max(200),
  type: z.preprocess((v) => (v === "" ? null : v), z.enum(["ROOM", "STUDIO", "APARTMENT", "COLIVING", "HOMESTAY"]).nullable()),
  priceMonthly: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().min(100).max(100_000).nullable()),
  cityId: z.preprocess((v) => (v === "" ? null : v), z.string().max(64).nullable()),
  neighborhoodName: optionalText(120),
  furnished: z.preprocess((v) => (v === "" || v == null ? null : v === "yes"), z.boolean().nullable()),
  isColocation: z.boolean(),
  note: optionalText(500),
});

export async function editExternalListing(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  const parsed = LISTING_EDIT.safeParse({
    listingId: formData.get("listingId"),
    title: formData.get("title"),
    type: formData.get("type"),
    priceMonthly: formData.get("priceMonthly"),
    cityId: formData.get("cityId"),
    neighborhoodName: formData.get("neighborhoodName"),
    furnished: formData.get("furnished"),
    isColocation: formData.get("isColocation") === "on",
    note: formData.get("note"),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const { listingId, note, ...v } = parsed.data;
  const before = await prisma.externalListing.findUnique({ where: { id: listingId } });
  if (!before) return { error: "Annonce introuvable." };
  const city = v.cityId ? await prisma.city.findUnique({ where: { id: v.cityId }, select: { id: true, name: true, regionId: true } }) : null;
  const data = {
    ...v,
    cityName: city?.name ?? (v.cityId ? before.cityName : null),
    regionId: city?.regionId ?? (v.cityId ? before.regionId : null),
  };
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const [k, to] of Object.entries(data)) {
    const from = (before as Record<string, unknown>)[k];
    if (JSON.stringify(from ?? null) !== JSON.stringify(to ?? null)) changes[k] = { from: from ?? null, to: to ?? null };
  }
  if (!Object.keys(changes).length) return { ok: "Aucun changement." };
  await prisma.externalListing.update({ where: { id: listingId }, data: { ...data, reviewNote: note ?? before.reviewNote } });
  await audit("EXTERNAL_LISTING", listingId, "EDIT", guard.userId, note, changes as Prisma.InputJsonValue);
  // Scores depend on the edited fields: recompute them in the background.
  await enqueueJob({ type: "RERANK", triggeredBy: `admin:${guard.userId}` });
  refresh();
  return { ok: "Annonce corrigée. Les scores seront recalculés." };
}

// ── Duplicates ──────────────────────────────────────────────────────────────

export async function resolveDuplicate(candidateId: string, decision: "CONFIRMED" | "REJECTED"): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  const d = z.enum(["CONFIRMED", "REJECTED"]).parse(decision);
  const c = await prisma.duplicateCandidate.findUnique({ where: { id: id.parse(candidateId) } });
  if (!c) return { error: "Paire introuvable." };
  if (d === "CONFIRMED") {
    await linkListingsById(c.listingAId, c.listingBId);
  } else if (c.status === "AUTO_LINKED" || c.status === "CONFIRMED") {
    // The pair was grouped: take the second advertisement out of the group. Both records stay.
    await separateFromProperty(c.listingBId);
  }
  await prisma.duplicateCandidate.update({ where: { id: c.id }, data: { status: d, reviewedById: guard.userId, reviewedAt: new Date() } });
  await audit("DUPLICATE", c.id, d === "CONFIRMED" ? "MERGE" : "SEPARATE", guard.userId);
  refresh();
  return { ok: d === "CONFIRMED" ? "Annonces regroupées : chacune garde son lien, ses dates et son statut." : "Annonces séparées." };
}

// ── Residences ──────────────────────────────────────────────────────────────

export async function reviewResidence(residenceId: string, decision: "APPROVED" | "REJECTED"): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  const d = z.enum(["APPROVED", "REJECTED"]).parse(decision);
  await prisma.residence.update({ where: { id: id.parse(residenceId) }, data: { reviewStatus: d, reviewedAt: new Date(), reviewedById: guard.userId } });
  await audit("RESIDENCE", residenceId, d === "APPROVED" ? "APPROVE" : "REJECT", guard.userId);
  refresh();
  return { ok: d === "APPROVED" ? "Résidence publiée." : "Résidence rejetée." };
}

const RESIDENCE_EDIT = z
  .object({
    residenceId: id,
    name: z.string().trim().min(2).max(160),
    kind: z.enum(["PRIVATE_STUDENT_RESIDENCE", "PUBLIC_UNIVERSITY_RESIDENCE", "UNIVERSITY_CAMPUS_HOUSING", "FOYER", "INTERNAT", "COLIVING", "OTHER"]),
    studentClassification: z.enum(["STUDENT_ONLY_CONFIRMED", "STUDENT_ORIENTED", "NOT_CONFIRMED"]),
    genderPolicy: z.enum(["MIXED", "FEMALE_ONLY", "MALE_ONLY", "SEPARATE_BUILDINGS", "NOT_SPECIFIED"]),
    genderPolicySource: optionalUrl,
    cityId: z.preprocess((v) => (v === "" ? null : v), z.string().max(64).nullable()),
    neighborhoodName: optionalText(120),
    website: optionalUrl,
    bookingUrl: optionalUrl,
    applicationProcedure: optionalText(3000),
    capacityBeds: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().min(1).max(20_000).nullable()),
    verify: z.boolean(),
    verificationNote: optionalText(500),
  })
  .refine((v) => v.genderPolicy === "NOT_SPECIFIED" || !!v.genderPolicySource, {
    message: "indiquez la page où la résidence publie cette règle",
    path: ["genderPolicySource"],
  });

export async function editResidence(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const guard = await requireAdmin();
  if (!guard.ok) return { error: guard.error };
  const raw: Record<string, unknown> = {};
  for (const k of ["residenceId", "name", "kind", "studentClassification", "genderPolicy", "genderPolicySource", "cityId", "neighborhoodName", "website", "bookingUrl", "applicationProcedure", "capacityBeds", "verificationNote"]) {
    raw[k] = formData.get(k);
  }
  raw.verify = formData.get("verify") === "on";
  const parsed = RESIDENCE_EDIT.safeParse(raw);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const { residenceId, verify, ...v } = parsed.data;
  const before = await prisma.residence.findUnique({ where: { id: residenceId } });
  if (!before) return { error: "Résidence introuvable." };
  const city = v.cityId ? await prisma.city.findUnique({ where: { id: v.cityId }, select: { regionId: true } }) : null;
  const data = { ...v, regionId: city?.regionId ?? (v.cityId ? before.regionId : null) };
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const [k, to] of Object.entries(data)) {
    const from = (before as Record<string, unknown>)[k];
    if (JSON.stringify(from ?? null) !== JSON.stringify(to ?? null)) changes[k] = { from: from ?? null, to: to ?? null };
  }
  await prisma.residence.update({
    where: { id: residenceId },
    data: { ...data, ...(verify ? { verificationStatus: "ADMIN_VERIFIED", lastVerifiedAt: new Date() } : {}) },
  });
  await audit("RESIDENCE", residenceId, verify ? "VERIFY" : "EDIT", guard.userId, v.verificationNote, changes as Prisma.InputJsonValue);
  refresh();
  return { ok: verify ? "Résidence corrigée et marquée vérifiée." : "Résidence corrigée." };
}
