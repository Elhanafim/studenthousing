// Transactional email transport — Brevo REST API.
// API docs: https://developers.brevo.com/reference/sendtransacemail
//
// Configuration (see .env.example):
//   BREVO_API_KEY   — Brevo API key
//   EMAIL_FROM      — verified sender address in Brevo
//   EMAIL_FROM_NAME — optional display name (default "Bayt-Talib")
//
// Without BREVO_API_KEY / EMAIL_FROM, emails are printed to the server console
// in development (so links can be clicked locally) and reported as failures in
// production.

const BREVO_API_URL = "https://api.brevo.com/v3/smtp/email";

export type EmailContent = {
  subject: string;
  html: string;
  text: string;
};

export type SendResult = { ok: true } | { ok: false; error: string };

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

export async function sendEmail(to: string, content: EmailContent): Promise<SendResult> {
  const apiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.EMAIL_FROM;
  const senderName = process.env.EMAIL_FROM_NAME ?? "Bayt-Talib";

  if (!apiKey || !senderEmail) {
    if (process.env.NODE_ENV !== "production") {
      console.log(
        [
          "[email] BREVO_API_KEY / EMAIL_FROM not set — printing email instead of sending.",
          `  To:      ${to}`,
          `  Subject: ${content.subject}`,
          "",
          content.text,
          "",
        ].join("\n")
      );
      return { ok: true };
    }
    console.error("[email] BREVO_API_KEY or EMAIL_FROM is not set — email not sent.");
    return { ok: false, error: "Email service not configured" };
  }

  try {
    const res = await fetch(BREVO_API_URL, {
      method: "POST",
      headers: {
        "api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: to }],
        subject: content.subject,
        htmlContent: content.html,
        textContent: content.text,
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.error(`[email] Brevo API error ${res.status}: ${body}`);
      return { ok: false, error: `HTTP ${res.status}` };
    }

    const data = (await res.json().catch(() => ({}))) as { messageId?: string };
    console.log(`[email] "${content.subject}" sent, messageId: ${data.messageId ?? "n/a"}`);
    return { ok: true };
  } catch (err) {
    console.error("[email] Network error while sending:", err);
    return { ok: false, error: "Network error" };
  }
}
