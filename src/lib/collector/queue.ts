// Database-backed job queue. Several workers (scheduled ticks, the CLI worker) can
// run at once: a job is leased with FOR UPDATE SKIP LOCKED, every write is guarded
// by the lease owner, and a lease that expires (crashed worker) is reclaimed.

import { randomUUID } from "node:crypto";
import type { CollectionJob, CollectionJobType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { COLLECTOR } from "./config";
import type { JobScope } from "./adapters/types";

export type EnqueueInput = {
  type: CollectionJobType;
  sourceId?: string | null;
  scope?: JobScope | null;
  priority?: number;
  runAfter?: Date;
  triggeredBy: string;
  maxAttempts?: number;
  /** Discovery session the job belongs to (sessions.ts). */
  sessionId?: string | null;
};

function scopeKey(scope: JobScope | null | undefined): string {
  if (!scope) return "";
  const norm = {
    cityIds: scope.cityIds?.length ? [...scope.cityIds].sort() : undefined,
    regionId: scope.regionId || undefined,
    listingIds: scope.listingIds?.length ? [...scope.listingIds].sort() : undefined,
    recentDays: scope.recentDays || undefined,
  };
  return JSON.stringify(norm);
}

/**
 * Adds a job unless the same job (type, source, scope) is already queued or running.
 * An advisory lock makes the check-then-insert safe across concurrent ticks.
 */
export async function enqueueJob(input: EnqueueInput): Promise<{ job: CollectionJob; created: boolean }> {
  const key = `${input.type}|${input.sourceId ?? ""}|${scopeKey(input.scope)}`;
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
    const active = await tx.collectionJob.findMany({
      where: { type: input.type, sourceId: input.sourceId ?? null, status: { in: ["QUEUED", "RUNNING"] } },
      take: 50,
    });
    const same = active.find((j) => scopeKey(j.scope as JobScope | null) === scopeKey(input.scope));
    if (same) {
      // The same work is already planned: a session that asks for it follows that job.
      if (input.sessionId && !same.sessionId) {
        const job = await tx.collectionJob.update({ where: { id: same.id }, data: { sessionId: input.sessionId } });
        return { job, created: false };
      }
      return { job: same, created: false };
    }
    const job = await tx.collectionJob.create({
      data: {
        type: input.type,
        sourceId: input.sourceId ?? null,
        scope: (input.scope ?? undefined) as Prisma.InputJsonValue | undefined,
        priority: input.priority ?? 0,
        runAfter: input.runAfter ?? new Date(),
        triggeredBy: input.triggeredBy,
        maxAttempts: input.maxAttempts ?? 5,
        sessionId: input.sessionId ?? null,
      },
    });
    return { job, created: true };
  });
}

export function newWorkerId(prefix: string): string {
  return `${prefix}:${randomUUID().slice(0, 8)}`;
}

/** Leases the next runnable job. `types` restricts the job types (used while paused). Jobs of a paused session wait. */
export async function claimNextJob(owner: string, opts: { types?: CollectionJobType[]; excludeTypes?: CollectionJobType[]; jobId?: string } = {}): Promise<CollectionJob | null> {
  const leaseUntil = new Date(Date.now() + COLLECTOR.runner.leaseMs);
  const typeFilter = opts.types?.length ? opts.types : null;
  const excluded = opts.excludeTypes?.length ? opts.excludeTypes : null;
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    UPDATE "CollectionJob"
       SET "status" = 'RUNNING',
           "leaseOwner" = ${owner},
           "leaseExpiresAt" = ${leaseUntil},
           "startedAt" = COALESCE("startedAt", now()),
           "updatedAt" = now()
     WHERE "id" = (
       SELECT "id" FROM "CollectionJob"
        WHERE "status" = 'QUEUED'
          AND "runAfter" <= now()
          AND (${opts.jobId ?? null}::text IS NULL OR "id" = ${opts.jobId ?? null})
          AND (${typeFilter}::text[] IS NULL OR "type"::text = ANY(${typeFilter}::text[]))
          AND (${excluded}::text[] IS NULL OR NOT ("type"::text = ANY(${excluded}::text[])))
          AND ("sessionId" IS NULL OR NOT EXISTS (
                SELECT 1 FROM "CollectionSession" s WHERE s."id" = "CollectionJob"."sessionId" AND s."status" = 'PAUSED'))
        ORDER BY "priority" DESC, "runAfter" ASC, "createdAt" ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 1
     )
    RETURNING "id"`;
  if (!rows.length) return null;
  return prisma.collectionJob.findUnique({ where: { id: rows[0].id } });
}

/** Extends the lease. Returns false when the job was cancelled or taken over. */
export async function heartbeat(jobId: string, owner: string): Promise<boolean> {
  const r = await prisma.collectionJob.updateMany({
    where: { id: jobId, leaseOwner: owner, status: "RUNNING" },
    data: { leaseExpiresAt: new Date(Date.now() + COLLECTOR.runner.leaseMs) },
  });
  return r.count === 1;
}

/**
 * `attempts` counts failures in a row without progress: when a job moves its progress
 * forward, the failures before that no longer count toward maxAttempts. A long job
 * against flaky servers (Overpass) keeps going as long as each retry gets further.
 */
async function resetAttemptsOnProgress(jobId: string, owner: string, done: number | undefined): Promise<void> {
  if (done === undefined) return;
  await prisma.$executeRaw`
    UPDATE "CollectionJob" SET "attempts" = 0
     WHERE "id" = ${jobId} AND "leaseOwner" = ${owner} AND "attempts" > 0 AND "progressDone" < ${done}`;
}

export async function checkpoint(jobId: string, owner: string, data: { cursor?: unknown; done?: number; total?: number | null; stats?: Record<string, unknown> }): Promise<boolean> {
  await resetAttemptsOnProgress(jobId, owner, data.done);
  const r = await prisma.collectionJob.updateMany({
    where: { id: jobId, leaseOwner: owner, status: "RUNNING" },
    data: {
      cursor: data.cursor === undefined ? undefined : (data.cursor as Prisma.InputJsonValue),
      progressDone: data.done,
      progressTotal: data.total === undefined ? undefined : data.total,
      stats: data.stats as Prisma.InputJsonValue | undefined,
      leaseExpiresAt: new Date(Date.now() + COLLECTOR.runner.leaseMs),
    },
  });
  return r.count === 1;
}

export async function completeJob(jobId: string, owner: string, stats: Record<string, unknown>): Promise<void> {
  await prisma.collectionJob.updateMany({
    where: { id: jobId, leaseOwner: owner },
    data: {
      status: "SUCCEEDED",
      finishedAt: new Date(),
      leaseOwner: null,
      leaseExpiresAt: null,
      cursor: undefined,
      stats: stats as Prisma.InputJsonValue,
      lastError: null,
    },
  });
}

/** The job ran out of time with work left: give it back with its cursor. */
export async function continueJob(jobId: string, owner: string, data: { cursor: unknown; stats: Record<string, unknown>; done?: number; total?: number | null; delayMs?: number }): Promise<void> {
  await resetAttemptsOnProgress(jobId, owner, data.done);
  await prisma.collectionJob.updateMany({
    where: { id: jobId, leaseOwner: owner },
    data: {
      status: "QUEUED",
      leaseOwner: null,
      leaseExpiresAt: null,
      runAfter: new Date(Date.now() + (data.delayMs ?? 0)),
      cursor: (data.cursor ?? undefined) as Prisma.InputJsonValue | undefined,
      stats: data.stats as Prisma.InputJsonValue,
      progressDone: data.done,
      progressTotal: data.total === undefined ? undefined : data.total,
    },
  });
}

export function backoffMs(attempts: number): number {
  const { backoffBaseMs, backoffMaxMs } = COLLECTOR.runner;
  return Math.min(backoffMaxMs, backoffBaseMs * 2 ** Math.max(0, attempts - 1));
}

/** Records a failure: retried with exponential backoff until maxAttempts, unless not retryable. */
export async function failJob(job: CollectionJob, owner: string, error: string, retryable: boolean, stats?: Record<string, unknown>): Promise<"RETRY" | "FAILED"> {
  // Read the count again: a checkpoint during this run may have reset it.
  const current = await prisma.collectionJob.findUnique({ where: { id: job.id }, select: { attempts: true } });
  const attempts = (current?.attempts ?? job.attempts) + 1;
  const final = !retryable || attempts >= job.maxAttempts;
  await prisma.collectionJob.updateMany({
    where: { id: job.id, leaseOwner: owner },
    data: {
      attempts,
      status: final ? "FAILED" : "QUEUED",
      finishedAt: final ? new Date() : null,
      runAfter: final ? undefined : new Date(Date.now() + backoffMs(attempts)),
      leaseOwner: null,
      leaseExpiresAt: null,
      lastError: error.slice(0, 4_000),
      stats: stats as Prisma.InputJsonValue | undefined,
    },
  });
  return final ? "FAILED" : "RETRY";
}

/** Jobs whose worker died: back to the queue (counted as a failed attempt). */
export async function reclaimExpiredLeases(): Promise<number> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    UPDATE "CollectionJob"
       SET "attempts" = "attempts" + 1,
           "status" = CASE WHEN "attempts" + 1 >= "maxAttempts" THEN 'FAILED'::"CollectionJobStatus" ELSE 'QUEUED'::"CollectionJobStatus" END,
           "finishedAt" = CASE WHEN "attempts" + 1 >= "maxAttempts" THEN now() ELSE NULL END,
           "lastError" = 'Bail expiré : l''exécution a été interrompue avant la fin',
           "leaseOwner" = NULL,
           "leaseExpiresAt" = NULL,
           "updatedAt" = now()
     WHERE "status" = 'RUNNING' AND "leaseExpiresAt" < now()
    RETURNING "id"`;
  return rows.length;
}

export async function cancelJob(jobId: string): Promise<boolean> {
  const r = await prisma.collectionJob.updateMany({
    where: { id: jobId, status: { in: ["QUEUED", "RUNNING"] } },
    data: { status: "CANCELLED", finishedAt: new Date(), leaseOwner: null, leaseExpiresAt: null },
  });
  return r.count === 1;
}

/** Puts a failed or cancelled job back in the queue from where it stopped. */
export async function retryJob(jobId: string): Promise<boolean> {
  const r = await prisma.collectionJob.updateMany({
    where: { id: jobId, status: { in: ["FAILED", "CANCELLED"] } },
    data: { status: "QUEUED", attempts: 0, runAfter: new Date(), finishedAt: null },
  });
  return r.count === 1;
}
