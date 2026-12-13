// Discovery sessions: one run of the agent over a set of sources, started by an
// administrator ("Start new housing discovery session") or by the scheduler.
//
//   start ──► RUNNING: one job per runnable source (and the search engine, if configured)
//         └─► ASSESSING: once every collection job has ended, duplicate detection, then
//                        assessment of the new drafts (and picture downloads where allowed)
//         └─► COMPLETED: the report is measured in the database and stored
//   PAUSED: the session's queued jobs are not picked up until it is resumed
//   CANCELLED: its queued and running jobs are cancelled; the report covers what ran
//
// A session creates drafts. Whether they then go online automatically or wait for an
// administrator is the publication setting's choice (publication.ts, autoPublishDrafts).

import type { CollectionJobType, CollectionSession, HousingSource, Prisma, SessionTrigger } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAdapter } from "./adapters";
import type { JobScope, Produces } from "./adapters/types";
import { buildSearchQueries } from "./geo/queries";
import { enqueueJob } from "./queue";
import { getPauseState, searchLeadsConfig } from "./settings";

export const SESSION_MODES = {
  ALL: "Toutes les sources",
  LISTINGS: "Annonces : toutes les sources",
  SOURCE: "Une source",
  CITY: "Une ville",
  REGION: "Une région",
  RESIDENCES: "Résidences privées et universitaires",
  RECENT: "Annonces publiées récemment",
  RETRY: "Relancer les collectes échouées",
} as const;
export type SessionMode = keyof typeof SESSION_MODES;

export type StartSessionInput = {
  mode: SessionMode;
  trigger: SessionTrigger;
  triggeredBy: string;
  sourceId?: string | null;
  cityId?: string | null;
  regionId?: string | null;
  recentDays?: number | null;
  /** Scheduled sessions skip sources whose own interval (discoveryIntervalMinutes) has not elapsed. */
  onlyDue?: boolean;
};

export type SessionPlan = {
  runs: { sourceId: string | null; source: string; jobs: string[] }[];
  notAccessible: { sourceId: string; source: string; decision: string; reason: string }[];
  deferred: { sourceId: string; source: string; nextDueAt: string }[];
  search: { configured: boolean; reason?: string; queries?: number };
  retried: number;
  notes: string[];
};

const ACTIVE_STATUSES = ["RUNNING", "PAUSED", "ASSESSING"] as const;
const COLLECTION_TYPES: CollectionJobType[] = ["DISCOVER_LISTINGS", "DISCOVER_RESIDENCES", "SYNC_UNIVERSITIES", "DISCOVER_LEADS", "COLLECT_URL"];
const JOB_FOR: Record<Produces, CollectionJobType> = {
  listings: "DISCOVER_LISTINGS",
  residences: "DISCOVER_RESIDENCES",
  universities: "SYNC_UNIVERSITIES",
};

/** What a source would provide, from its adapter or, without one, from its category. */
export function sourceProvides(s: Pick<HousingSource, "adapterKey" | "supportedCategories" | "category">): Produces[] {
  const adapter = getAdapter(s.adapterKey);
  if (adapter) return adapter.produces;
  if (s.supportedCategories.includes("RESIDENCE")) return ["residences"];
  if (s.supportedCategories.includes("UNIVERSITY")) return ["universities"];
  if (s.category === "RESIDENCE_OPERATOR" || s.category === "PUBLIC_INSTITUTION" || s.category === "UNIVERSITY") return ["residences"];
  return ["listings"];
}

function wantedData(mode: SessionMode): Produces[] {
  switch (mode) {
    case "ALL":
    case "SOURCE":
      return ["listings", "residences", "universities"];
    case "LISTINGS":
    case "RECENT":
      return ["listings"];
    case "RESIDENCES":
      return ["residences"];
    case "CITY":
    case "REGION":
      return ["listings", "residences"];
    case "RETRY":
      return [];
  }
}

function usesSearch(mode: SessionMode): boolean {
  return mode === "ALL" || mode === "LISTINGS" || mode === "RECENT" || mode === "CITY" || mode === "REGION";
}

const DECISION_LABEL: Record<string, string> = { APPROVED: "Approuvée", BLOCKED: "Bloquée", PENDING_REVIEW: "En revue" };

/** Why a source cannot be collected now, or null when it can. */
export function notRunnableReason(s: HousingSource): string | null {
  if (s.complianceDecision !== "APPROVED") return s.complianceReason || "Revue de conformité non terminée.";
  if (!s.isActive) return "Source approuvée mais désactivée par un administrateur.";
  if (!getAdapter(s.adapterKey)) return "Aucun adaptateur de collecte pour cette source.";
  return null;
}

async function labelFor(input: StartSessionInput): Promise<string> {
  const base = SESSION_MODES[input.mode];
  if (input.mode === "SOURCE" && input.sourceId) {
    const s = await prisma.housingSource.findUnique({ where: { id: input.sourceId }, select: { name: true } });
    return `${base} : ${s?.name ?? "?"}`;
  }
  if (input.mode === "CITY" && input.cityId) {
    const c = await prisma.city.findUnique({ where: { id: input.cityId }, select: { name: true } });
    return `${base} : ${c?.name ?? "?"}`;
  }
  if (input.mode === "REGION" && input.regionId) {
    const r = await prisma.region.findUnique({ where: { id: input.regionId }, select: { name: true } });
    return `${base} : ${r?.name ?? "?"}`;
  }
  if (input.mode === "RECENT") return `${base} (${input.recentDays ?? 7} jours)`;
  return base;
}

export type StartResult = { ok: true; session: CollectionSession; created: boolean } | { ok: false; error: string };

/** Plans and starts a session. Returns the active session with the same scope if there is one. */
export async function startSession(input: StartSessionInput): Promise<StartResult> {
  if ((await getPauseState()).paused) return { ok: false, error: "La collecte est en pause : reprenez-la avant de lancer une session." };
  if (input.mode === "SOURCE" && !input.sourceId) return { ok: false, error: "Choisissez une source." };
  if (input.mode === "CITY" && !input.cityId) return { ok: false, error: "Choisissez une ville." };
  if (input.mode === "REGION" && !input.regionId) return { ok: false, error: "Choisissez une région." };
  const recentDays = input.mode === "RECENT" ? Math.min(30, Math.max(1, input.recentDays ?? 7)) : null;
  const scopeJson = {
    ...(input.sourceId && input.mode === "SOURCE" ? { sourceId: input.sourceId } : {}),
    ...(input.cityId && input.mode === "CITY" ? { cityIds: [input.cityId] } : {}),
    ...(input.regionId && input.mode === "REGION" ? { regionId: input.regionId } : {}),
    ...(recentDays ? { recentDays } : {}),
  };

  const same = await prisma.collectionSession.findFirst({
    where: { mode: input.mode, status: { in: [...ACTIVE_STATUSES] }, scope: { equals: scopeJson } },
    orderBy: { startedAt: "desc" },
  });
  if (same) return { ok: true, session: same, created: false };

  const session = await prisma.collectionSession.create({
    data: {
      trigger: input.trigger,
      mode: input.mode,
      label: await labelFor(input),
      scope: scopeJson,
      triggeredBy: input.triggeredBy,
    },
  });
  const plan: SessionPlan = { runs: [], notAccessible: [], deferred: [], search: { configured: false }, retried: 0, notes: [] };
  const jobScope: JobScope | null = scopeJson.cityIds ? { cityIds: scopeJson.cityIds } : scopeJson.regionId ? { regionId: scopeJson.regionId } : null;
  const triggeredBy = `session:${session.number}`;
  const now = Date.now();

  if (input.mode === "RETRY") {
    const failed = await prisma.collectionJob.findMany({
      where: { status: "FAILED", type: { in: COLLECTION_TYPES }, finishedAt: { gte: new Date(now - 14 * 86_400_000) } },
      orderBy: { finishedAt: "desc" },
      take: 100,
      include: { source: { select: { name: true } } },
    });
    for (const j of failed) {
      const r = await prisma.collectionJob.updateMany({
        where: { id: j.id, status: "FAILED" },
        data: { status: "QUEUED", attempts: 0, runAfter: new Date(), finishedAt: null, sessionId: session.id },
      });
      if (r.count) {
        plan.retried++;
        plan.runs.push({ sourceId: j.sourceId, source: j.source?.name ?? "Moteur de recherche", jobs: [j.type] });
      }
    }
    if (!plan.retried) plan.notes.push("Aucune collecte échouée ces 14 derniers jours.");
  } else {
    const wanted = new Set(wantedData(input.mode));
    const sources = await prisma.housingSource.findMany({
      where: input.mode === "SOURCE" ? { id: input.sourceId! } : {},
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
    });
    for (const s of sources) {
      const relevant = sourceProvides(s).filter((p) => wanted.has(p));
      if (!relevant.length) continue;
      const why = notRunnableReason(s);
      if (why) {
        plan.notAccessible.push({ sourceId: s.id, source: s.name, decision: DECISION_LABEL[s.complianceDecision] ?? s.complianceDecision, reason: why });
        continue;
      }
      if (input.onlyDue && s.lastDiscoveryAt) {
        const next = s.lastDiscoveryAt.getTime() + Math.max(15, s.discoveryIntervalMinutes) * 60_000;
        if (next > now) {
          plan.deferred.push({ sourceId: s.id, source: s.name, nextDueAt: new Date(next).toISOString() });
          continue;
        }
      }
      const adapter = getAdapter(s.adapterKey)!;
      const jobs: string[] = [];
      for (const p of relevant.filter((x) => adapter.produces.includes(x))) {
        await enqueueJob({ type: JOB_FOR[p], sourceId: s.id, scope: p === "universities" ? null : jobScope, triggeredBy, priority: 40, sessionId: session.id });
        jobs.push(JOB_FOR[p]);
      }
      if (jobs.length) plan.runs.push({ sourceId: s.id, source: s.name, jobs });
    }

    if (usesSearch(input.mode)) {
      const cfg = searchLeadsConfig();
      if (cfg.configured) {
        const cityNames = await citiesInScope(scopeJson);
        const queries = buildSearchQueries({ cities: cityNames ?? undefined }).length;
        plan.search = { configured: true, queries };
        await enqueueJob({
          type: "DISCOVER_LEADS",
          scope: { ...(jobScope ?? {}), ...(recentDays ? { recentDays } : {}) },
          triggeredBy,
          priority: 30,
          sessionId: session.id,
          maxAttempts: 3,
        });
        plan.runs.push({ sourceId: null, source: "Moteur de recherche (Brave Search API)", jobs: ["DISCOVER_LEADS"] });
      } else {
        plan.search = { configured: false, reason: cfg.reason };
      }
    }
    if (!plan.runs.length) plan.notes.push("Aucune source accessible pour ce périmètre : rien à collecter.");
  }

  await prisma.collectionSession.update({ where: { id: session.id }, data: { plan: plan as unknown as Prisma.InputJsonValue } });
  // Nothing to run: the session ends now, with a report that says why.
  if (!plan.runs.length) await finalizeSession(session.id, "COMPLETED");
  const fresh = await prisma.collectionSession.findUniqueOrThrow({ where: { id: session.id } });
  return { ok: true, session: fresh, created: true };
}

/** City names covered by a scope, or null for the whole country. */
export async function citiesInScope(scope: { cityIds?: string[]; regionId?: string }): Promise<string[] | null> {
  if (scope.cityIds?.length) return (await prisma.city.findMany({ where: { id: { in: scope.cityIds } }, select: { name: true } })).map((c) => c.name);
  if (scope.regionId) return (await prisma.city.findMany({ where: { regionId: scope.regionId }, select: { name: true } })).map((c) => c.name);
  return null;
}

// ── Progress ────────────────────────────────────────────────────────────────

/** Moves a session to its next phase when its jobs are done. Safe to call from several workers. */
export async function advanceSession(sessionId: string): Promise<void> {
  const s = await prisma.collectionSession.findUnique({ where: { id: sessionId } });
  if (!s || (s.status !== "RUNNING" && s.status !== "ASSESSING")) return;
  const active = await prisma.collectionJob.count({ where: { sessionId, status: { in: ["QUEUED", "RUNNING"] } } });
  if (active > 0) return;

  if (s.status === "RUNNING") {
    const [touched, fresh] = await Promise.all([
      prisma.externalListing.count({ where: { lastSessionId: sessionId } }),
      prisma.externalListing.count({ where: { draftStatus: "DRAFT_CREATED" } }),
    ]);
    const imageSources = await prisma.housingSource.findMany({
      where: { isActive: true, complianceDecision: "APPROVED", imagePolicy: "STORE", externalListings: { some: { lastSessionId: sessionId } } },
      select: { id: true },
    });
    if (!touched && !fresh && !imageSources.length) {
      await finalizeSession(sessionId, "COMPLETED");
      return;
    }
    // Only one worker moves the session on.
    const moved = await prisma.collectionSession.updateMany({ where: { id: sessionId, status: "RUNNING" }, data: { status: "ASSESSING" } });
    if (!moved.count) return;
    const by = `session:${s.number}`;
    await enqueueJob({ type: "DEDUPE", triggeredBy: by, priority: 35, sessionId });
    for (const src of imageSources) await enqueueJob({ type: "COLLECT_IMAGES", sourceId: src.id, triggeredBy: by, priority: 20, sessionId });
    return;
  }
  await finalizeSession(sessionId, "COMPLETED");
}

/** Called at the start of every tick: sessions whose last job ended elsewhere move on. */
export async function advanceActiveSessions(): Promise<void> {
  const sessions = await prisma.collectionSession.findMany({ where: { status: { in: ["RUNNING", "ASSESSING"] } }, select: { id: true } });
  for (const s of sessions) await advanceSession(s.id);
}

export async function pauseSession(sessionId: string): Promise<boolean> {
  const r = await prisma.collectionSession.updateMany({ where: { id: sessionId, status: { in: ["RUNNING", "ASSESSING"] } }, data: { status: "PAUSED", pausedAt: new Date() } });
  return r.count === 1;
}

export async function resumeSession(sessionId: string): Promise<boolean> {
  const s = await prisma.collectionSession.findUnique({ where: { id: sessionId }, select: { status: true } });
  if (s?.status !== "PAUSED") return false;
  const dedupeQueued = await prisma.collectionJob.count({ where: { sessionId, type: "DEDUPE" } });
  await prisma.collectionSession.updateMany({ where: { id: sessionId, status: "PAUSED" }, data: { status: dedupeQueued ? "ASSESSING" : "RUNNING", pausedAt: null } });
  return true;
}

export async function cancelSession(sessionId: string): Promise<boolean> {
  const s = await prisma.collectionSession.findUnique({ where: { id: sessionId }, select: { status: true } });
  if (!s || !ACTIVE_STATUSES.includes(s.status as (typeof ACTIVE_STATUSES)[number])) return false;
  await prisma.collectionJob.updateMany({
    where: { sessionId, status: { in: ["QUEUED", "RUNNING"] } },
    data: { status: "CANCELLED", finishedAt: new Date(), leaseOwner: null, leaseExpiresAt: null },
  });
  await finalizeSession(sessionId, "CANCELLED");
  return true;
}

// ── Report ──────────────────────────────────────────────────────────────────

export type SessionReport = {
  measuredAt: string;
  durationSeconds: number | null;
  jobs: { total: number; succeeded: number; failed: number; cancelled: number; active: number };
  sourcesChecked: { source: string; jobs: string[]; outcome: string; requests: number }[];
  sourcesNotAccessible: { source: string; reason: string }[];
  urlsDiscovered: number;
  searchResults: number;
  newDrafts: number;
  newDraftsByStatus: Record<string, number>;
  updatedAdvertisements: number;
  unchangedAdvertisements: number;
  rejectedItems: number;
  rejectionReasons: Record<string, number>;
  duplicates: { autoLinked: number; toReview: number };
  imagesCollected: number;
  residences: { created: number; updated: number; unchanged: number; rejected: number };
  universities: { created: number; updated: number; unchanged: number; rejected: number };
  requests: number;
  errors: { source: string; job: string; message: string }[];
  itemErrors: number;
};

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** Counts read from the session's jobs and from the database. Nothing is estimated. */
export async function measureSession(sessionId: string): Promise<SessionReport> {
  const s = await prisma.collectionSession.findUniqueOrThrow({ where: { id: sessionId } });
  const jobs = await prisma.collectionJob.findMany({ where: { sessionId }, include: { source: { select: { name: true } } }, orderBy: { createdAt: "asc" } });
  const plan = (s.plan ?? {}) as Partial<SessionPlan>;

  const r: SessionReport = {
    measuredAt: new Date().toISOString(),
    durationSeconds: s.finishedAt ? Math.round((s.finishedAt.getTime() - s.startedAt.getTime()) / 1000) : null,
    jobs: { total: jobs.length, succeeded: 0, failed: 0, cancelled: 0, active: 0 },
    sourcesChecked: [],
    sourcesNotAccessible: (plan.notAccessible ?? []).map((x) => ({ source: x.source, reason: x.reason })),
    urlsDiscovered: 0,
    searchResults: 0,
    newDrafts: 0,
    newDraftsByStatus: {},
    updatedAdvertisements: 0,
    unchangedAdvertisements: 0,
    rejectedItems: 0,
    rejectionReasons: {},
    duplicates: { autoLinked: 0, toReview: 0 },
    imagesCollected: 0,
    residences: { created: 0, updated: 0, unchanged: 0, rejected: 0 },
    universities: { created: 0, updated: 0, unchanged: 0, rejected: 0 },
    requests: 0,
    errors: [],
    itemErrors: 0,
  };
  if (plan.search && !plan.search.configured && plan.search.reason) r.sourcesNotAccessible.push({ source: "Moteur de recherche", reason: plan.search.reason });

  const bySource = new Map<string, SessionReport["sourcesChecked"][number]>();
  for (const j of jobs) {
    if (j.status === "SUCCEEDED") r.jobs.succeeded++;
    else if (j.status === "FAILED") r.jobs.failed++;
    else if (j.status === "CANCELLED") r.jobs.cancelled++;
    else r.jobs.active++;
    const st = (j.stats ?? {}) as Record<string, unknown>;
    const name = j.source?.name ?? (j.type === "DISCOVER_LEADS" ? "Moteur de recherche" : "Base de données");
    r.requests += n(st.requests) + (j.type === "DISCOVER_LEADS" ? n(st.queries) : 0);
    r.itemErrors += n(st.itemErrors);
    if (j.type === "DISCOVER_LISTINGS" || j.type === "COLLECT_URL") {
      r.urlsDiscovered += n(st.created) + n(st.updated) + n(st.unchanged) + n(st.rejected) + n(st.seen);
      r.updatedAdvertisements += n(st.updated);
      r.unchangedAdvertisements += n(st.unchanged) + n(st.seen);
      r.rejectedItems += n(st.rejected);
      for (const [k, v] of Object.entries(st)) if (k.startsWith("rejected:")) r.rejectionReasons[k.slice(9)] = (r.rejectionReasons[k.slice(9)] ?? 0) + n(v);
    } else if (j.type === "DISCOVER_LEADS") {
      r.searchResults += n(st.results);
      r.urlsDiscovered += n(st.adLike);
    } else if (j.type === "DISCOVER_RESIDENCES" || j.type === "SYNC_UNIVERSITIES") {
      const t = j.type === "DISCOVER_RESIDENCES" ? r.residences : r.universities;
      t.created += n(st.created);
      t.updated += n(st.updated);
      t.unchanged += n(st.unchanged);
      t.rejected += n(st.rejected);
    } else if (j.type === "DEDUPE") {
      r.duplicates.autoLinked += n(st.linked);
      r.duplicates.toReview += n(st.medium);
    }
    if (j.status === "FAILED" && j.lastError) r.errors.push({ source: name, job: j.type, message: j.lastError.slice(0, 500) });
    if (COLLECTION_TYPES.includes(j.type)) {
      const row = bySource.get(name) ?? { source: name, jobs: [], outcome: "", requests: 0 };
      row.jobs.push(j.type);
      row.requests += n(st.requests) + (j.type === "DISCOVER_LEADS" ? n(st.queries) : 0);
      row.outcome = [row.outcome, j.status === "SUCCEEDED" ? "réussie" : j.status === "FAILED" ? `échec : ${(j.lastError ?? "").slice(0, 160)}` : j.status === "CANCELLED" ? "annulée" : "en cours"]
        .filter(Boolean)
        .join(" ; ");
      bySource.set(name, row);
    }
  }
  r.sourcesChecked = [...bySource.values()];
  for (const f of jobs.filter((j) => j.status === "FAILED" && j.source)) {
    if (!r.sourcesNotAccessible.some((x) => x.source === f.source!.name)) r.sourcesNotAccessible.push({ source: f.source!.name, reason: (f.lastError ?? "Échec").slice(0, 300) });
  }

  const [newDrafts, byStatus, images] = await Promise.all([
    prisma.externalListing.count({ where: { firstSessionId: sessionId } }),
    prisma.externalListing.groupBy({ by: ["draftStatus"], where: { firstSessionId: sessionId }, _count: { _all: true } }),
    prisma.externalListingImage.count({ where: { listing: { lastSessionId: sessionId }, collectedAt: { gte: s.startedAt } } }),
  ]);
  r.newDrafts = newDrafts;
  r.newDraftsByStatus = Object.fromEntries(byStatus.map((b) => [b.draftStatus, b._count._all]));
  r.imagesCollected = images;
  return r;
}

export async function finalizeSession(sessionId: string, status: "COMPLETED" | "CANCELLED"): Promise<void> {
  const finishedAt = new Date();
  await prisma.collectionSession.update({ where: { id: sessionId }, data: { status, finishedAt } });
  const report = await measureSession(sessionId);
  await prisma.collectionSession.update({ where: { id: sessionId }, data: { report: report as unknown as Prisma.InputJsonValue } });
}
