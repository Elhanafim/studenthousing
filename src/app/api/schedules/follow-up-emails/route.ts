import { createHash, timingSafeEqual } from "crypto";
import { sendDueFollowUpEmails } from "@/lib/follow-up-emails";

// POST /api/schedules/follow-up-emails — run every hour by the "follow-up-emails"
// schedule in vercel.json; sends the reminder and onboarding emails that are due.
//
// The route is public, so Vercel's scheduler proves itself with
// "Authorization: Bearer <CRON_SECRET>". Without CRON_SECRET the route refuses every call.

function isAuthorized(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || !header) return false;
  // Hash both sides so the comparison takes the same time whatever their lengths.
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}

export async function POST(request: Request) {
  if (!process.env.CRON_SECRET) {
    console.error("[follow-up] CRON_SECRET is not set: follow-up emails are not being sent.");
  }
  if (!isAuthorized(request.headers.get("authorization"))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const report = await sendDueFollowUpEmails();
  console.log("[follow-up] Run finished: %s", JSON.stringify(report));
  return Response.json(report);
}
