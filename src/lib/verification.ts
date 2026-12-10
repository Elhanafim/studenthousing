// Email verification tokens. Server-only (imported by actions and route handlers).

import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { getAppUrl, sendEmail, type EmailContent, type SendResult } from "@/lib/email";
import { verificationEmail } from "@/lib/email-templates";

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24h — matches the copy in the email
export const RESEND_COOLDOWN_MS = 60 * 1000;

function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

/**
 * Creates a fresh verification link for the user's current email address and
 * sends it. Any earlier links for this user stop working. `buildEmail` turns the
 * link into the email (reminders use their own wording).
 */
export async function issueVerificationEmail(
  user: { id: string; email: string; name?: string | null },
  buildEmail: (url: string) => EmailContent = (url) => verificationEmail({ name: user.name, url })
): Promise<SendResult> {
  const raw = crypto.randomBytes(32).toString("hex");

  await prisma.$transaction([
    prisma.emailVerificationToken.deleteMany({ where: { userId: user.id } }),
    prisma.emailVerificationToken.create({
      data: {
        tokenHash: hashToken(raw),
        userId: user.id,
        email: user.email,
        expiresAt: new Date(Date.now() + TOKEN_TTL_MS),
      },
    }),
  ]);

  const url = `${getAppUrl()}/api/auth/verify-email?token=${raw}`;
  const result = await sendEmail(user.email, buildEmail(url));
  if (!result.ok) console.error(`[verification] Could not send link to user ${user.id}: ${result.error}`);
  return result;
}

/** Milliseconds until the user may request another link (0 = now). */
export async function resendCooldownRemaining(userId: string): Promise<number> {
  const latest = await prisma.emailVerificationToken.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  if (!latest) return 0;
  return Math.max(0, latest.createdAt.getTime() + RESEND_COOLDOWN_MS - Date.now());
}

export type VerifyOutcome = "verified" | "expired" | "invalid";
export type VerifyResult =
  | { outcome: "verified"; userId: string; firstConfirmation: boolean }
  | { outcome: "expired" | "invalid" };

/**
 * Confirms the email address a link was issued for. The token is kept until it
 * expires, so a second click (or a mail scanner pre-fetching the link) still
 * lands on the success state instead of an error. `firstConfirmation` is true
 * only for the click that confirmed the address.
 */
export async function consumeVerificationToken(raw: string): Promise<VerifyResult> {
  if (!/^[a-f0-9]{64}$/.test(raw)) return { outcome: "invalid" };

  const record = await prisma.emailVerificationToken.findUnique({
    where: { tokenHash: hashToken(raw) },
    include: { user: { select: { id: true, email: true, emailVerified: true } } },
  });
  if (!record) return { outcome: "invalid" };
  if (record.expiresAt < new Date()) return { outcome: "expired" };

  // The user changed their email after this link was sent.
  if (record.user.email !== record.email) return { outcome: "invalid" };

  let firstConfirmation = false;
  if (!record.user.emailVerified) {
    // Conditional, so two simultaneous clicks cannot both count as the first one.
    const { count } = await prisma.user.updateMany({
      where: { id: record.user.id, emailVerified: null },
      data: { emailVerified: new Date() },
    });
    firstConfirmation = count === 1;
    if (firstConfirmation) console.log(`[verification] Email confirmed for user ${record.user.id}`);
  }
  return { outcome: "verified", userId: record.user.id, firstConfirmation };
}
