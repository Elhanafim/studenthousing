// Transactional email transport — Resend.
// Docs: https://resend.com/docs/api-reference/emails/send-email
//
// Configuration (see .env.example):
//   RESEND_API_KEY  — Resend API key (re_…)
//   EMAIL_FROM      — sender on a domain verified in Resend, e.g. noreply@bayt-talib.ma
//                     or "Bayt-Talib <noreply@bayt-talib.ma>"
//   EMAIL_FROM_NAME — optional display name when EMAIL_FROM is a bare address (default "Bayt-Talib")
//
// Without RESEND_API_KEY, emails are printed to the server console in
// development (so links can be clicked locally) and reported as failures in
// production.

import { Resend } from "resend";
import { logSafe } from "@/lib/utils/log";

export type EmailContent = {
  subject: string;
  html: string;
  text: string;
};

export type SendResult = { ok: true } | { ok: false; error: string };

// Resend's shared test sender: delivers ONLY to the Resend account owner's own
// address. Real users need EMAIL_FROM on a verified domain.
const TEST_SENDER = "onboarding@resend.dev";

/** Public base URL used in email links (no trailing slash). */
export function getAppUrl(): string {
  // Priority: APP_URL → NEXT_PUBLIC_APP_URL → NEXTAUTH_URL → Vercel production domain → localhost
  const explicit =
    process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? process.env.NEXTAUTH_URL;
  if (explicit) return explicit.replace(/\/+$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  return "http://localhost:3000";
}

// Created on first use: the Resend constructor throws without an API key,
// which would otherwise break `next build`.
let client: Resend | null = null;
function getClient(apiKey: string): Resend {
  client ??= new Resend(apiKey);
  return client;
}

function senderAddress(): string {
  const from = process.env.EMAIL_FROM?.trim();
  const name = process.env.EMAIL_FROM_NAME ?? "Bayt-Talib";
  if (!from) {
    console.warn(
      `[email] EMAIL_FROM is not set — using ${TEST_SENDER}, which only delivers to your own Resend account address.`
    );
    return `${name} <${TEST_SENDER}>`;
  }
  return from.includes("<") ? from : `${name} <${from}>`;
}

export async function sendEmail(to: string, content: EmailContent): Promise<SendResult> {
  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    if (process.env.NODE_ENV !== "production") {
      // Every body line gets a "  | " gutter, so text a user wrote can never
      // start a line of its own in the log.
      console.log(
        [
          "[email] RESEND_API_KEY not set — printing email instead of sending.",
          `  To:      ${logSafe(to)}`,
          `  Subject: ${logSafe(content.subject)}`,
          ...content.text.split("\n").map((line) => `  | ${logSafe(line)}`),
          "",
        ].join("\n")
      );
      return { ok: true };
    }
    console.error("[email] RESEND_API_KEY is not set — email not sent.");
    return { ok: false, error: "Email service not configured" };
  }

  try {
    const { data, error } = await getClient(apiKey).emails.send({
      from: senderAddress(),
      to,
      subject: content.subject,
      html: content.html,
      text: content.text,
    });

    if (error) {
      // Common: "validation_error" with a 403 when EMAIL_FROM's domain is not
      // verified in Resend, or when using the test sender for other recipients.
      console.error(`[email] Resend error (${error.statusCode ?? "?"} ${error.name}): ${error.message}`);
      return { ok: false, error: error.message };
    }

    console.log('[email] "%s" sent, id: %s', logSafe(content.subject), data.id);
    return { ok: true };
  } catch (err) {
    console.error("[email] Error while sending with Resend:", err);
    return { ok: false, error: "Network error" };
  }
}
