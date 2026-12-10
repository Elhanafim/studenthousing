// Transactional email transport.
//
// Sends through Gmail (or another SMTP server) when SMTP_USER and
// SMTP_PASSWORD are set, otherwise through Resend. See .env.example.
//
// Gmail / SMTP:
//   SMTP_USER       — the Gmail address that sends the emails. They come from
//                     "Bayt-Talib <SMTP_USER>", and replies land in that inbox.
//   SMTP_PASSWORD   — a Google app password for that account
//   SMTP_HOST/PORT  — optional, default smtp.gmail.com:465
// Resend (https://resend.com/docs/api-reference/emails/send-email):
//   RESEND_API_KEY  — Resend API key (re_…)
//   EMAIL_FROM      — sender on a domain verified in Resend, e.g. noreply@bayt-talib.ma
//                     or "Bayt-Talib <noreply@bayt-talib.ma>"
// Both:
//   EMAIL_FROM_NAME — optional display name (default "Bayt-Talib")
//
// With neither configured, emails are printed to the server console in
// development (so links can be clicked locally) and reported as failures in
// production.

import nodemailer, { type Transporter } from "nodemailer";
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

const GMAIL_SMTP_HOST = "smtp.gmail.com";

const NOT_CONFIGURED = "No email service configured (SMTP_USER/SMTP_PASSWORD or RESEND_API_KEY)";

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

function senderName(): string {
  return process.env.EMAIL_FROM_NAME?.trim() || "Bayt-Talib";
}

// ─── Gmail / SMTP ────────────────────────────────────────────────────────────

type SmtpConfig = { host: string; port: number; user: string; pass: string };

/** SMTP settings, or null unless both SMTP_USER and SMTP_PASSWORD are set. */
function smtpConfig(): SmtpConfig | null {
  const user = process.env.SMTP_USER?.trim();
  const password = process.env.SMTP_PASSWORD;
  if (!user || !password?.trim()) return null;
  const host = process.env.SMTP_HOST?.trim() || GMAIL_SMTP_HOST;
  const port = Number(process.env.SMTP_PORT) || 465;
  // Google shows app passwords in groups of four letters; the spaces are not part of it.
  const pass = host === GMAIL_SMTP_HOST ? password.replace(/\s+/g, "") : password;
  return { host, port, user, pass };
}

let transport: Transporter | null = null;
function getTransport({ host, port, user, pass }: SmtpConfig): Transporter {
  transport ??= nodemailer.createTransport({
    host,
    port,
    secure: port === 465, // TLS from the first byte on 465, STARTTLS on other ports
    requireTLS: true, // never send the password over an unencrypted connection
    auth: { user, pass },
    // Give up within seconds instead of holding a serverless function open.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return transport;
}

async function sendWithSmtp(smtp: SmtpConfig, to: string, content: EmailContent): Promise<SendResult> {
  try {
    const info = await getTransport(smtp).sendMail({
      from: { name: senderName(), address: smtp.user },
      to,
      subject: content.subject,
      html: content.html,
      text: content.text,
    });
    console.log('[email] "%s" sent by SMTP, id: %s', logSafe(content.subject), logSafe(info.messageId));
    return { ok: true };
  } catch (err) {
    const { code, responseCode, message } = err as { code?: string; responseCode?: number; message?: string };
    // Gmail answers 535 for a wrong address or app password, and for an app
    // password Google revoked because the account password changed.
    const hint = responseCode === 535 ? " (check SMTP_USER and SMTP_PASSWORD: Gmail needs an app password)" : "";
    console.error(
      "[email] SMTP error (%s%s): %s%s",
      code ?? "?",
      responseCode ? ` ${responseCode}` : "",
      logSafe(message ?? err),
      hint
    );
    return { ok: false, error: message ?? "SMTP error" };
  }
}

// ─── Resend ──────────────────────────────────────────────────────────────────

// Created on first use: the Resend constructor throws without an API key,
// which would otherwise break `next build`.
let client: Resend | null = null;
function getClient(apiKey: string): Resend {
  client ??= new Resend(apiKey);
  return client;
}

function senderAddress(): string {
  const from = process.env.EMAIL_FROM?.trim();
  const name = senderName();
  if (!from) {
    console.warn(
      `[email] EMAIL_FROM is not set — using ${TEST_SENDER}, which only delivers to your own Resend account address.`
    );
    return `${name} <${TEST_SENDER}>`;
  }
  return from.includes("<") ? from : `${name} <${from}>`;
}

export async function sendEmail(to: string, content: EmailContent): Promise<SendResult> {
  const smtp = smtpConfig();
  if (smtp) return sendWithSmtp(smtp, to, content);

  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    if (process.env.NODE_ENV !== "production") {
      // Every body line gets a "  | " gutter, so text a user wrote can never
      // start a line of its own in the log.
      console.log(
        [
          `[email] ${NOT_CONFIGURED} — printing email instead of sending.`,
          `  To:      ${logSafe(to)}`,
          `  Subject: ${logSafe(content.subject)}`,
          ...content.text.split("\n").map((line) => `  | ${logSafe(line)}`),
          "",
        ].join("\n")
      );
      return { ok: true };
    }
    console.error(`[email] ${NOT_CONFIGURED} — email not sent.`);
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
