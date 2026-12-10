import { createHash, timingSafeEqual } from "crypto";

/**
 * Schedule routes are public, so Vercel's scheduler proves itself with
 * "Authorization: Bearer <CRON_SECRET>". Without CRON_SECRET every call is refused.
 */
export function isScheduleAuthorized(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || !header) return false;
  // Hash both sides so the comparison takes the same time whatever their lengths.
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}
