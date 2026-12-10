// Decides which recurring jobs are due. Runs at the start of every tick; enqueueJob
// never duplicates a job that is already queued or running.

import type { CollectionJobType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAdapter } from "./adapters";
import { enqueueJob } from "./queue";
import { getPauseState, getSchedule } from "./settings";

const MIN = 60_000;

export async function planScheduledJobs(now = new Date()): Promise<{ planned: string[]; paused: boolean }> {
  const planned: string[] = [];
  if ((await getPauseState()).paused) return { planned, paused: true };
  const schedule = await getSchedule();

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
      if (due("DISCOVER_LISTINGS", s.id, Math.max(s.discoveryIntervalMinutes, 15))) await plan("DISCOVER_LISTINGS", s.id, 5);
      const dueVerification = await prisma.externalListing.count({
        where: { sourceId: s.id, nextVerificationAt: { lte: now }, availabilityStatus: { notIn: ["REMOVED", "EXPIRED"] } },
      });
      if (dueVerification > 0 && due("VERIFY_LISTINGS", s.id, 60)) await plan("VERIFY_LISTINGS", s.id, 3);
    }
    if (adapter.produces.includes("residences") && due("DISCOVER_RESIDENCES", s.id, schedule.discoverResidencesMinutes)) {
      await plan("DISCOVER_RESIDENCES", s.id, 2);
    }
    if (adapter.produces.includes("universities") && due("SYNC_UNIVERSITIES", s.id, schedule.syncUniversitiesMinutes)) {
      await plan("SYNC_UNIVERSITIES", s.id, 4);
    }
  }

  if (due("RERANK", null, schedule.rerankMinutes)) await plan("RERANK", null, 1);
  if (due("DEDUPE", null, 24 * 60)) await plan("DEDUPE", null, 1);
  if (due("REVIEW_STALE", null, schedule.reviewStaleMinutes)) await plan("REVIEW_STALE", null, 0);
  if (due("REFRESH_COMPLIANCE", null, schedule.refreshComplianceMinutes)) await plan("REFRESH_COMPLIANCE", null, 6);
  return { planned, paused: false };
}
