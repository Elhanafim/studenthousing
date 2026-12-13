import { sendDueFollowUpEmails } from "@/lib/follow-up-emails";
import { isScheduleAuthorized } from "@/lib/schedule-auth";

// POST /api/schedules/follow-up-emails — run every hour by the "follow-up-emails"
// schedule in vercel.json; sends the reminder and onboarding emails that are due.
//
// The route is public, so Vercel's scheduler proves itself with
// "Authorization: Bearer <CRON_SECRET>". Without CRON_SECRET the route refuses every call.

export async function POST(request: Request) {
  if (!process.env.CRON_SECRET) {
    console.error("[follow-up] CRON_SECRET is not set: follow-up emails are not being sent.");
  }
  if (!isScheduleAuthorized(request.headers.get("authorization"))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const report = await sendDueFollowUpEmails();
  console.log("[follow-up] Run finished: %s", JSON.stringify(report));
  return Response.json(report);
}
