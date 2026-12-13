// One "tick" of the engine: reclaim dead leases, plan recurring jobs, then run queued
// jobs until the time budget is spent. Long jobs checkpoint and continue on the next
// tick, so no request ever runs longer than the serverless limit.

import type { CollectionJob } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ComplianceError } from "./compliance";
import { COLLECTOR } from "./config";
import { HANDLERS } from "./handlers";
import { JobLostError, PermanentError, type HandlerContext, type HandlerResult, type Stats } from "./handlers/types";
import { FetchError } from "./http/fetcher";
import { RobotsDisallowedError } from "./http/source-http";
import { JobLogger } from "./log";
import { checkpoint, claimNextJob, completeJob, continueJob, failJob, newWorkerId, reclaimExpiredLeases } from "./queue";
import { planScheduledJobs } from "./scheduler";
import { pageCapturer } from "./screenshots";
import { advanceActiveSessions, advanceSession } from "./sessions";
import { getPauseState } from "./settings";

export type TickSummary = {
  owner: string;
  paused: boolean;
  reclaimed: number;
  planned: string[];
  jobs: { id: string; type: string; outcome: "SUCCEEDED" | "CONTINUED" | "RETRY" | "FAILED" | "LOST"; ms: number; error?: string }[];
};

function isPermanent(err: unknown): boolean {
  return err instanceof PermanentError || err instanceof ComplianceError || err instanceof RobotsDisallowedError;
}

function isRetryable(err: unknown): boolean {
  if (err instanceof FetchError) return err.retryable;
  return !isPermanent(err);
}

async function recordSourceRun(job: CollectionJob, ok: boolean, items: number, error?: string) {
  if (!job.sourceId || job.type === "TEST_SOURCE") return;
  const s = await prisma.housingSource.findUnique({ where: { id: job.sourceId }, select: { totalRuns: true, failedRuns: true, avgItemsPerRun: true } });
  if (!s) return;
  const totalRuns = s.totalRuns + 1;
  const failedRuns = s.failedRuns + (ok ? 0 : 1);
  await prisma.housingSource.update({
    where: { id: job.sourceId },
    data: {
      totalRuns,
      failedRuns,
      errorRate: failedRuns / totalRuns,
      avgItemsPerRun: ok ? (s.avgItemsPerRun * (totalRuns - failedRuns - 1) + items) / Math.max(1, totalRuns - failedRuns) : s.avgItemsPerRun,
      ...(ok ? { lastSuccessAt: new Date() } : { lastFailureAt: new Date(), lastFailureMessage: error?.slice(0, 2_000) }),
    },
  });
}

export async function runJob(job: CollectionJob, owner: string, tickDeadline: number): Promise<TickSummary["jobs"][number]> {
  const started = Date.now();
  const log = new JobLogger(job.id, job.sourceId);
  const deadline = Math.min(tickDeadline, started + COLLECTOR.runner.leaseMs - 30_000);
  type CheckpointData = Parameters<typeof checkpoint>[2];
  let lastWrite = 0;
  // Checkpoints closer than 5 s apart are held back, not dropped: the last one is written
  // before a failure is recorded, so a retry does not redo work that was already finished.
  let held: CheckpointData | null = null;
  const ctx: HandlerContext = {
    job,
    owner,
    deadline,
    log,
    timeLeft: () => deadline - Date.now(),
    async checkpoint(data) {
      if (Date.now() - lastWrite < 5_000) {
        held = data as CheckpointData;
        return;
      }
      lastWrite = Date.now();
      held = null;
      const ok = await checkpoint(job.id, owner, data as CheckpointData);
      if (!ok) throw new JobLostError();
    },
  };
  log.info(`Début ${job.type}${job.attempts ? ` (nouvel essai ${job.attempts + 1})` : ""}${job.cursor ? " — reprise" : ""}`);
  let result: HandlerResult;
  try {
    result = await HANDLERS[job.type](ctx);
  } catch (err) {
    if (err instanceof JobLostError) {
      log.warn(err.message);
      await log.flush();
      return { id: job.id, type: job.type, outcome: "LOST", ms: Date.now() - started };
    }
    const message = (err as Error).message ?? String(err);
    log.error(`Échec : ${message}`);
    await log.flush();
    if (held) await checkpoint(job.id, owner, held);
    const outcome = await failJob(job, owner, message, isRetryable(err));
    if (outcome === "FAILED") await recordSourceRun(job, false, 0, message);
    return { id: job.id, type: job.type, outcome, ms: Date.now() - started, error: message };
  }

  if (result.kind === "continue") {
    await continueJob(job.id, owner, { cursor: result.cursor, stats: result.stats as Record<string, unknown>, done: result.done, total: result.total, delayMs: result.delayMs });
    log.info("Pause : la tâche reprendra au prochain passage");
    await log.flush();
    return { id: job.id, type: job.type, outcome: "CONTINUED", ms: Date.now() - started };
  }
  await completeJob(job.id, owner, result.stats as Record<string, unknown>);
  await recordSourceRun(job, true, result.items ?? 0);
  log.info(`Terminé : ${summarize(result.stats)}`);
  await log.flush();
  return { id: job.id, type: job.type, outcome: "SUCCEEDED", ms: Date.now() - started };
}

function summarize(stats: Stats): string {
  return Object.entries(stats)
    .filter(([, v]) => typeof v === "number" && v !== 0)
    .map(([k, v]) => `${k}=${v}`)
    .join(", ") || "aucun changement";
}

export async function runCollectorTick(opts: { budgetMs?: number; ownerPrefix?: string; plan?: boolean; jobId?: string } = {}): Promise<TickSummary> {
  const owner = newWorkerId(opts.ownerPrefix ?? "tick");
  const deadline = Date.now() + (opts.budgetMs ?? COLLECTOR.runner.tickBudgetMs);
  const summary: TickSummary = { owner, paused: false, reclaimed: 0, planned: [], jobs: [] };
  summary.reclaimed = await reclaimExpiredLeases();
  await advanceActiveSessions();
  const pause = await getPauseState();
  summary.paused = pause.paused;
  if (!pause.paused && opts.plan !== false) summary.planned = (await planScheduledJobs()).planned;

  while (deadline - Date.now() > 20_000 && summary.jobs.length < COLLECTOR.runner.maxJobsPerTick) {
    // While paused, only an admin's explicit source test may run.
    // Screenshot jobs wait for a worker that has a browser engine (screenshots.ts).
    const job = await claimNextJob(owner, {
      types: pause.paused ? ["TEST_SOURCE"] : undefined,
      excludeTypes: pageCapturer() ? undefined : ["CAPTURE_SCREENSHOTS"],
      jobId: opts.jobId,
    });
    if (!job) break;
    summary.jobs.push(await runJob(job, owner, deadline));
    if (job.sessionId) await advanceSession(job.sessionId);
    if (opts.jobId) break;
  }
  return summary;
}

