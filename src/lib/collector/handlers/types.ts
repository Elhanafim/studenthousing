import type { CollectionJob } from "@prisma/client";
import type { JobLogger } from "../log";

export type Stats = Record<string, unknown>;

export type HandlerContext = {
  job: CollectionJob;
  owner: string;
  deadline: number;
  log: JobLogger;
  /** Records progress (written at most every few seconds). Throws JobLostError if the job was cancelled. */
  checkpoint(data: { cursor?: unknown; done?: number; total?: number | null; stats?: Stats }): Promise<void>;
  timeLeft(): number;
};

export type HandlerResult =
  | { kind: "done"; stats: Stats; items?: number }
  | { kind: "continue"; cursor: unknown; stats: Stats; delayMs?: number; done?: number; total?: number | null };

export type JobHandler = (ctx: HandlerContext) => Promise<HandlerResult>;

/** The job was cancelled or its lease taken over: stop without writing anything more. */
export class JobLostError extends Error {
  constructor() {
    super("Tâche annulée ou reprise par un autre processus");
    this.name = "JobLostError";
  }
}

/** A failure that retrying will not fix (compliance, configuration). */
export class PermanentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PermanentError";
  }
}

export function initStats<T extends Stats>(job: CollectionJob, defaults: T): T & Stats {
  return { ...defaults, ...((job.stats as Stats | null) ?? {}) } as T & Stats;
}
