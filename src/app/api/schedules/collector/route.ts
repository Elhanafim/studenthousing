import { COLLECTOR } from "@/lib/collector/config";
import { runCollectorTick } from "@/lib/collector/runner";
import { isScheduleAuthorized } from "@/lib/schedule-auth";

// POST /api/schedules/collector — run every 15 minutes by the "collector-tick" schedule
// in vercel.json. One tick plans the recurring jobs that are due, then runs queued jobs
// for at most COLLECTOR_TICK_BUDGET_MS (240 s by default). Long jobs save their cursor
// and continue on the next tick. Overlapping ticks are safe: jobs are leased.

export const maxDuration = 300;

export async function POST(request: Request) {
  if (!process.env.CRON_SECRET) {
    console.error("[collector] CRON_SECRET is not set: the collection engine is not running.");
  }
  if (!isScheduleAuthorized(request.headers.get("authorization"))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const summary = await runCollectorTick({ budgetMs: Math.min(COLLECTOR.runner.tickBudgetMs, 270_000), ownerPrefix: "vercel" });
  console.log("[collector] Tick finished: %s", JSON.stringify({ ...summary, jobs: summary.jobs.map((j) => `${j.type}:${j.outcome}`) }));
  return Response.json(summary);
}
