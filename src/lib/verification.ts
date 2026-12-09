// Email verification tokens. Server-only (imported by actions and route handlers).

import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { getAppUrl, sendEmail, type SendResult } from "@/lib/email";
import { verificationEmail } from "@/lib/email-templates";

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24h — matches the copy in the email
export const RESEND_COOLDOWN_MS = 60 * 1000;

function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

/**
 * Creates a fresh verification link for the user's current email address and
 * sends it. Any earlier links for this user stop working.
 */
export async function issueVerificationEmail(user: {
  id: string;
  email: string;
  name?: string | null;
}): Promise<SendResult> {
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
  const result = await sendEmail(user.email, verificationEmail({ name: user.name, url }));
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

/**
 * Confirms the email address a link was issued for. The token is kept until it
 * expires, so a second click (or a mail scanner pre-fetching the link) still
 * lands on the success state instead of an error.
 */
export async function consumeVerificationToken(raw: string): Promise<VerifyOutcome> {
  if (!/^[a-f0-9]{64}$/.test(raw)) return "invalid";

  const record = await prisma.emailVerificationToken.findUnique({
    where: { tokenHash: hashToken(raw) },
    include: { user: { select: { id: true, email: true, emailVerified: true } } },
  });
  if (!record) return "invalid";
  if (record.expiresAt < new Date()) return "expired";

  // The user changed their email after this link was sent.
  if (record.user.email !== record.email) return "invalid";

  if (!record.user.emailVerified) {
    await prisma.user.update({
      where: { id: record.user.id },
      data: { emailVerified: new Date() },
    });
    console.log(`[verification] Email confirmed for user ${record.user.id}`);
  }
  return "verified";
}
