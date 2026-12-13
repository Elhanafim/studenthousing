// Politeness across every running instance: one row per host holds the earliest
// moment the next request may start. Reserving a slot is a single atomic upsert.

import { prisma } from "@/lib/prisma";

export class DeadlineError extends Error {
  constructor(message = "Budget de temps épuisé") {
    super(message);
    this.name = "DeadlineError";
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Waits for this host's next slot and books the one after it.
 * Throws DeadlineError (without booking) if the wait would end past `deadline`.
 */
export async function waitForHostSlot(host: string, intervalMs: number, deadline: number): Promise<void> {
  const current = await prisma.hostThrottle.findUnique({ where: { host } });
  const now = Date.now();
  if (current && current.nextAllowedAt.getTime() > deadline) throw new DeadlineError(`Prochaine requête vers ${host} après la fin du budget`);

  const rows = await prisma.$queryRaw<{ slot: Date }[]>`
    INSERT INTO "HostThrottle" ("host", "nextAllowedAt")
    VALUES (${host}, now() + make_interval(secs => ${intervalMs / 1000}))
    ON CONFLICT ("host") DO UPDATE
      SET "nextAllowedAt" = GREATEST("HostThrottle"."nextAllowedAt", now()) + make_interval(secs => ${intervalMs / 1000})
    RETURNING "nextAllowedAt" - make_interval(secs => ${intervalMs / 1000}) AS slot`;
  const slot = rows[0]?.slot ? new Date(rows[0].slot).getTime() : now;
  const wait = slot - Date.now();
  if (wait > 0) {
    if (Date.now() + wait > deadline) throw new DeadlineError(`Prochaine requête vers ${host} après la fin du budget`);
    await sleep(wait);
  }
}
