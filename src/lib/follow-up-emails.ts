// Follow-up emails after signup. Server-only.
//
//   welcome            Right after the user first confirms their email (verify-email
//                      route). The scheduled run retries it if that send failed.
//   verify-reminder-1  24 h after signup if the email is still unconfirmed, with a
//                      fresh link (the first one expires after 24 h).
//   verify-reminder-2  3 days after signup, the last reminder.
//   onboarding-nudge   3 days after confirmation: a student whose dossier is incomplete,
//                      or a host with no listing. An activity email, so it respects
//                      the user's emailNotifications choice.
//
// The verification email itself is sent at signup (src/lib/actions/user.ts).
// Admins get none of these. An account older than an email's window never gets it,
// so shipping this does not email every existing user at once.

import { Prisma, Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAppUrl, sendEmail, type SendResult } from "@/lib/email";
import { onboardingNudgeEmail, verificationReminderEmail, welcomeEmail } from "@/lib/email-templates";
import { issueVerificationEmail } from "@/lib/verification";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Kinds stored in SentEmail.kind. Changing a value makes that email go out again. */
export const FOLLOW_UP = {
  welcome: "welcome",
  verifyReminder1: "verify-reminder-1",
  verifyReminder2: "verify-reminder-2",
  onboardingNudge: "onboarding-nudge",
} as const;
type Kind = (typeof FOLLOW_UP)[keyof typeof FOLLOW_UP];

// Most emails of one kind sent per run; the rest wait for the next run.
const BATCH_SIZE = 25;
// Pause between sends: Resend limits requests per second, and it spreads out Gmail sends too.
const SEND_SPACING_MS = 600;
// A run stops after this many failures in a row: the email service is down or misconfigured.
const MAX_CONSECUTIVE_FAILURES = 3;

type Outcome = "sent" | "skipped" | "failed";

/**
 * Sends one follow-up email at most once per user. The email is claimed in SentEmail
 * before it is sent, so overlapping runs never send it twice; a failed send releases
 * the claim, so a later run can try again.
 */
async function sendOnce(userId: string, kind: Kind, send: () => Promise<SendResult>): Promise<Outcome> {
  try {
    await prisma.sentEmail.create({ data: { userId, kind } });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return "skipped";
    throw err;
  }

  let result: SendResult;
  try {
    result = await send();
  } catch (err) {
    result = { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
  if (result.ok) return "sent";

  await prisma.sentEmail.deleteMany({ where: { userId, kind } });
  console.error(`[follow-up:${kind}] Failed for user ${userId}: ${result.error}`);
  return "failed";
}

function welcomeFor(user: { email: string; name: string | null; role: string }) {
  const isHost = user.role === "HOST";
  return welcomeEmail({ name: user.name, isHost, url: `${getAppUrl()}${isHost ? "/publish" : "/search"}` });
}

/** Sends the welcome email if the user has confirmed their email and has not had it yet. */
export async function sendWelcomeEmail(userId: string): Promise<Outcome> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, name: true, role: true, emailVerified: true },
  });
  if (!user?.email || !user.emailVerified || user.role === "ADMIN") return "skipped";
  const email = user.email;
  return sendOnce(userId, FOLLOW_UP.welcome, () => sendEmail(email, welcomeFor({ ...user, email })));
}

type Candidate = { id: string; email: string | null; name: string | null; role: string };
type Job = {
  kind: Kind;
  where: Prisma.UserWhereInput;
  send: (user: Candidate & { email: string }) => Promise<SendResult>;
};

function jobs(now: number): Job[] {
  const ago = (ms: number) => new Date(now - ms);
  const notSent = (kind: Kind): Prisma.UserWhereInput => ({ sentEmails: { none: { kind } } });
  const base: Prisma.UserWhereInput = { role: { in: [Role.STUDENT, Role.HOST] }, email: { not: null } };
  const unconfirmed: Prisma.UserWhereInput = {
    ...base,
    emailVerified: null,
    // Not when a link went out in the last 12 h (the user just asked for one).
    verificationTokens: { none: { createdAt: { gt: ago(12 * HOUR) } } },
  };
  const reminder = (final: boolean) => (user: Candidate & { email: string }) =>
    issueVerificationEmail(user, (url) => verificationReminderEmail({ name: user.name, url, final }));

  return [
    {
      // Retry of the welcome email sent when the link was clicked, if that send failed.
      kind: FOLLOW_UP.welcome,
      where: { ...base, emailVerified: { gte: ago(3 * DAY), lte: ago(15 * 60 * 1000) }, ...notSent(FOLLOW_UP.welcome) },
      send: (user) => sendEmail(user.email, welcomeFor(user)),
    },
    {
      kind: FOLLOW_UP.verifyReminder1,
      where: {
        AND: [
          unconfirmed,
          { createdAt: { gte: ago(7 * DAY), lte: ago(DAY) } },
          notSent(FOLLOW_UP.verifyReminder1),
          notSent(FOLLOW_UP.verifyReminder2),
        ],
      },
      send: reminder(false),
    },
    {
      kind: FOLLOW_UP.verifyReminder2,
      where: {
        AND: [
          unconfirmed,
          { createdAt: { gte: ago(7 * DAY), lte: ago(3 * DAY) } },
          // At least a day after the first reminder.
          { sentEmails: { some: { kind: FOLLOW_UP.verifyReminder1, sentAt: { lte: ago(DAY) } } } },
          notSent(FOLLOW_UP.verifyReminder2),
        ],
      },
      send: reminder(true),
    },
    {
      kind: FOLLOW_UP.onboardingNudge,
      where: {
        AND: [
          base,
          { emailVerified: { gte: ago(10 * DAY), lte: ago(3 * DAY) }, emailNotifications: true },
          {
            OR: [
              { role: "STUDENT", OR: [{ applicationFile: null }, { applicationFile: { isComplete: false } }] },
              { role: "HOST", listings: { none: {} } },
            ],
          },
          notSent(FOLLOW_UP.onboardingNudge),
        ],
      },
      send: (user) => {
        const isHost = user.role === "HOST";
        return sendEmail(
          user.email,
          onboardingNudgeEmail({
            name: user.name,
            isHost,
            url: `${getAppUrl()}${isHost ? "/publish" : "/dashboard/dossier"}`,
            manageUrl: `${getAppUrl()}/dashboard/settings`,
          })
        );
      },
    },
  ];
}

export type FollowUpReport = Record<Kind, { sent: number; failed: number }> & { stoppedEarly: boolean };

/** Sends every follow-up email that is due. Run by the follow-up-emails schedule. */
export async function sendDueFollowUpEmails(now: number = Date.now()): Promise<FollowUpReport> {
  const report = {
    stoppedEarly: false,
    ...Object.fromEntries(Object.values(FOLLOW_UP).map((kind) => [kind, { sent: 0, failed: 0 }])),
  } as FollowUpReport;
  let consecutiveFailures = 0;

  for (const job of jobs(now)) {
    const users = await prisma.user.findMany({
      where: job.where,
      select: { id: true, email: true, name: true, role: true },
      orderBy: { createdAt: "asc" },
      take: BATCH_SIZE,
    });

    for (const user of users) {
      if (!user.email) continue;
      const email = user.email;
      const outcome = await sendOnce(user.id, job.kind, () => job.send({ ...user, email }));
      if (outcome === "skipped") continue;

      report[job.kind][outcome] += 1;
      consecutiveFailures = outcome === "failed" ? consecutiveFailures + 1 : 0;
      if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
        console.error(`[follow-up] ${consecutiveFailures} sends failed in a row; stopping this run.`);
        report.stoppedEarly = true;
        return report;
      }
      await new Promise((resolve) => setTimeout(resolve, SEND_SPACING_MS));
    }
  }
  return report;
}
