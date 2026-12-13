// Decides which recurring work is due. Runs at the start of every tick; enqueueJob
// never duplicates a job that is already queued or running, and startSession never
// starts a second active session with the same scope.
//
// Discovery runs as scheduled sessions (sessions.ts), with the cadences an
// administrator sets (CollectorSetting "scheduler"). Scheduled work only discovers
// and prepares drafts: nothing here, or in what it starts, can publish.

import type { CollectionJobType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAdapter } from "./adapters";
import { enqueueJob } from "./queue";
import { startSession, type SessionMode } from "./sessions";
import { getPauseState, getSchedule, getScheduler, getWatermark, setWatermark } from "./settings";

const MIN = 60_000;
const HOUR = 60 * MIN;

export async function planScheduledJobs(now = new Date()): Promise<{ planned: string[]; paused: boolean; disabled?: boolean }> {
  const planned: string[] = [];
  if ((await getPauseState()).paused) return { planned, paused: true };
  const scheduler = await getScheduler();
  if (!scheduler.enabled) return { planned, paused: false, disabled: true };
  const schedule = await getSchedule();

  // ── Scheduled discovery sessions ──
  const lastStart = async (mode: SessionMode) =>
    (await prisma.collectionSession.findFirst({ where: { trigger: "SCHEDULED", mode }, orderBy: { startedAt: "desc" }, select: { startedAt: true } }))?.startedAt;
  const activeModes = new Set(
    (await prisma.collectionSession.findMany({ where: { trigger: "SCHEDULED", status: { in: ["RUNNING", "PAUSED", "ASSESSING"] } }, select: { mode: true } })).map((s) => s.mode),
  );
  const dueSession = async (mode: SessionMode, everyMs: number) => {
    if (activeModes.has(mode)) return false;
    const at = await lastStart(mode);
    return !at || now.getTime() - at.getTime() >= everyMs;
  };
  const start = async (mode: SessionMode, extra: { recentDays?: number } = {}) => {
    const r = await startSession({ mode, trigger: "SCHEDULED", triggeredBy: "scheduler", onlyDue: mode !== "RECENT", ...extra });
    if (r.ok && r.created) {
      planned.push(`SESSION:${mode}#${r.session.number}`);
      activeModes.add(mode);
    }
  };
  if (await dueSession("LISTINGS", scheduler.listingsEveryHours * HOUR)) await start("LISTINGS");
  else if (!activeModes.has("LISTINGS") && (await dueSession("RECENT", scheduler.recentEveryHours * HOUR))) await start("RECENT", { recentDays: 3 });
  if (await dueSession("RESIDENCES", scheduler.residencesEveryDays * 24 * HOUR)) await start("RESIDENCES");

  // ── Recurring jobs outside sessions ──
  const last = await prisma.collectionJob.groupBy({
    by: ["type", "sourceId"],
    where: { status: { not: "CANCELLED" }, triggeredBy: "scheduler" },
    _max: { createdAt: true },
  });
  const lastRun = new Map(last.map((r) => [`${r.type}|${r.sourceId ?? ""}`, r._max.createdAt]));
  const due = (type: CollectionJobType, sourceId: string | null, minutes: number) => {
    const at = lastRun.get(`${type}|${sourceId ?? ""}`);
    return !at || now.getTime() - at.getTime() >= minutes * MIN;
  };
  const plan = async (type: CollectionJobType, sourceId: string | null, priority = 0) => {
    const { created } = await enqueueJob({ type, sourceId, priority, triggeredBy: "scheduler" });
    if (created) planned.push(`${type}${sourceId ? `:${sourceId}` : ""}`);
  };

  const sources = await prisma.housingSource.findMany({ where: { isActive: true, complianceDecision: "APPROVED" } });
  for (const s of sources) {
    const adapter = getAdapter(s.adapterKey);
    if (!adapter) continue;
    if (adapter.produces.includes("listings")) {
      const dueVerification = await prisma.externalListing.count({
        where: { sourceId: s.id, nextVerificationAt: { lte: now }, availabilityStatus: { notIn: ["REMOVED", "EXPIRED"] } },
      });
      if (dueVerification > 0 && due("VERIFY_LISTINGS", s.id, 60)) await plan("VERIFY_LISTINGS", s.id, 3);
    }
    if (adapter.produces.includes("universities") && due("SYNC_UNIVERSITIES", s.id, schedule.syncUniversitiesMinutes)) {
      await plan("SYNC_UNIVERSITIES", s.id, 4);
    }
  }

  // Drafts from sources the agent may contact, not checked for a few days, are checked again.
  const reverifyAt = await getWatermark("reverify-drafts");
  if (!reverifyAt || now.getTime() - new Date(reverifyAt).getTime() >= 24 * HOUR) {
    const cutoff = new Date(now.getTime() - scheduler.reverifyDraftsEveryDays * 24 * HOUR);
    const r = await prisma.externalListing.updateMany({
      where: {
        draftStatus: { in: ["PENDING_REVIEW", "NEEDS_CORRECTION", "PERMISSION_PENDING", "APPROVED"] },
        availabilityStatus: { notIn: ["REMOVED", "EXPIRED"] },
        source: { isActive: true, complianceDecision: "APPROVED" },
        OR: [{ lastVerifiedAt: { lt: cutoff } }, { lastVerifiedAt: null, firstSeenAt: { lt: cutoff } }],
        nextVerificationAt: { not: null, gt: now },
      },
      data: { nextVerificationAt: now },
    });
    if (r.count) planned.push(`REVERIFY_DRAFTS:${r.count}`);
    await setWatermark("reverify-drafts", now.toISOString());
  }

  if (due("RERANK", null, schedule.rerankMinutes)) await plan("RERANK", null, 1);
  if (due("DEDUPE", null, 24 * 60)) await plan("DEDUPE", null, 1);
  if (due("REVIEW_STALE", null, schedule.reviewStaleMinutes)) await plan("REVIEW_STALE", null, 0);
  if (due("REFRESH_COMPLIANCE", null, schedule.refreshComplianceMinutes)) await plan("REFRESH_COMPLIANCE", null, 6);
  return { planned, paused: false };
}
