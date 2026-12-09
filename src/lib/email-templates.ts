// Branded email templates (French), rendered as HTML + plain text.
// Every user-provided value is HTML-escaped by the layout — pass plain strings.

import type { EmailContent } from "@/lib/email";

// Mirrors the site theme in globals.css (email clients don't read CSS variables).
const COLORS = {
  brand: "#B5451B",
  brandLight: "#FFF4EF",
  text: "#1C1208",
  muted: "#6B5744",
  surface: "#FAF8F5",
  border: "#EDE6DD",
};

const BRAND = "Bayt-Talib";

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const esc = (v: string) => escapeHtml(v).replace(/\n/g, "<br>");

type LayoutOptions = {
  /** Hidden inbox preview text. */
  preheader: string;
  greetingName?: string | null;
  title: string;
  paragraphs: string[];
  /** A quoted block — message preview, host note, etc. */
  quote?: { label: string; text: string };
  /** Key/value rows — listing, date, duration… */
  details?: Array<[string, string]>;
  cta: { label: string; url: string };
  /** Small print under the button. */
  note?: string;
  /** Link to manage notification preferences (activity emails only). */
  manageUrl?: string;
};

function render(subject: string, o: LayoutOptions): EmailContent {
  const greeting = `Bonjour${o.greetingName ? ` ${o.greetingName.split(" ")[0]}` : ""},`;

  const detailsHtml = o.details?.length
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:0 0 24px;border-collapse:collapse;">
        ${o.details
          .map(
            ([k, v]) => `<tr>
              <td style="padding:8px 0;border-bottom:1px solid ${COLORS.border};color:${COLORS.muted};font-size:13px;width:40%;">${esc(k)}</td>
              <td style="padding:8px 0;border-bottom:1px solid ${COLORS.border};color:${COLORS.text};font-size:14px;font-weight:600;">${esc(v)}</td>
            </tr>`
          )
          .join("")}
      </table>`
    : "";

  const quoteHtml = o.quote
    ? `<div style="margin:0 0 24px;padding:14px 16px;background:${COLORS.surface};border-left:3px solid ${COLORS.brand};border-radius:8px;">
        <p style="margin:0 0 6px;color:${COLORS.muted};font-size:12px;text-transform:uppercase;letter-spacing:0.04em;">${esc(o.quote.label)}</p>
        <p style="margin:0;color:${COLORS.text};font-size:14px;line-height:1.6;">${esc(o.quote.text)}</p>
      </div>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:${COLORS.surface};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <span style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(o.preheader)}</span>
  <div style="max-width:560px;margin:32px auto;padding:0 12px;">
    <div style="background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid ${COLORS.border};">
      <div style="padding:28px 28px 0;">
        <p style="margin:0;font-family:Georgia,'Playfair Display',serif;font-size:22px;font-weight:700;color:${COLORS.text};">${BRAND}</p>
        <p style="margin:2px 0 0;color:${COLORS.muted};font-size:12px;">Logement étudiant au Maroc</p>
      </div>
      <div style="padding:24px 28px 28px;">
        <h1 style="margin:0 0 16px;color:${COLORS.text};font-size:20px;line-height:1.35;font-weight:700;">${esc(o.title)}</h1>
        <p style="margin:0 0 12px;color:${COLORS.text};font-size:15px;line-height:1.6;">${esc(greeting)}</p>
        ${o.paragraphs
          .map((p) => `<p style="margin:0 0 16px;color:${COLORS.text};font-size:15px;line-height:1.6;">${esc(p)}</p>`)
          .join("")}
        ${quoteHtml}
        ${detailsHtml}
        <div style="margin:8px 0 24px;">
          <a href="${escapeHtml(o.cta.url)}" style="display:inline-block;padding:13px 28px;background:${COLORS.brand};color:#ffffff;border-radius:10px;text-decoration:none;font-size:15px;font-weight:600;">${esc(o.cta.label)}</a>
        </div>
        ${o.note ? `<p style="margin:0 0 8px;color:${COLORS.muted};font-size:13px;line-height:1.6;">${esc(o.note)}</p>` : ""}
        <p style="margin:16px 0 0;color:${COLORS.muted};font-size:12px;line-height:1.5;">Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :<br>
          <a href="${escapeHtml(o.cta.url)}" style="color:${COLORS.brand};word-break:break-all;">${escapeHtml(o.cta.url)}</a>
        </p>
      </div>
    </div>
    <p style="margin:16px 0 0;text-align:center;color:${COLORS.muted};font-size:11px;line-height:1.6;">
      ${BRAND} — la plateforme de logement étudiant au Maroc.
      ${o.manageUrl ? `<br><a href="${escapeHtml(o.manageUrl)}" style="color:${COLORS.muted};">Gérer mes notifications par email</a>` : ""}
    </p>
  </div>
</body>
</html>`;

  const text = [
    greeting,
    "",
    o.title,
    "",
    ...o.paragraphs.flatMap((p) => [p, ""]),
    ...(o.quote ? [`${o.quote.label} :`, o.quote.text, ""] : []),
    ...(o.details?.length ? [...o.details.map(([k, v]) => `${k} : ${v}`), ""] : []),
    `${o.cta.label} : ${o.cta.url}`,
    "",
    ...(o.note ? [o.note, ""] : []),
    `— L'équipe ${BRAND}`,
    ...(o.manageUrl ? ["", `Gérer mes notifications : ${o.manageUrl}`] : []),
  ].join("\n");

  return { subject, html, text };
}

// ─── Account emails (always sent) ────────────────────────────────────────────

export function verificationEmail(p: { name?: string | null; url: string }): EmailContent {
  return render(`Confirmez votre adresse email — ${BRAND}`, {
    preheader: "Un clic pour activer toutes les fonctionnalités de votre compte.",
    greetingName: p.name,
    title: "Confirmez votre adresse email",
    paragraphs: [
      `Bienvenue sur ${BRAND} ! Confirmez votre adresse email pour pouvoir contacter des hôtes, envoyer des demandes de logement et publier des annonces.`,
    ],
    cta: { label: "Confirmer mon email", url: p.url },
    note: "Ce lien est valable 24 heures. Si vous n'êtes pas à l'origine de cette demande, ignorez simplement cet email.",
  });
}

export function emailChangedNotice(p: { name?: string | null; newEmail: string; url: string }): EmailContent {
  return render(`Votre adresse email a été modifiée — ${BRAND}`, {
    preheader: "L'adresse email de votre compte vient d'être modifiée.",
    greetingName: p.name,
    title: "Votre adresse email a été modifiée",
    paragraphs: [
      `L'adresse email associée à votre compte ${BRAND} vient d'être remplacée par ${p.newEmail}.`,
      "Si vous êtes à l'origine de ce changement, vous n'avez rien à faire. Sinon, contactez-nous immédiatement.",
    ],
    cta: { label: "Obtenir de l'aide", url: p.url },
  });
}

// ─── Activity notifications (opt-out in profile settings) ───────────────────

export function newMessageEmail(p: {
  recipientName?: string | null;
  senderName: string;
  listingTitle?: string | null;
  preview: string;
  url: string;
  manageUrl: string;
}): EmailContent {
  const preview = p.preview.length > 300 ? `${p.preview.slice(0, 300)}…` : p.preview;
  return render(`Nouveau message de ${p.senderName}`, {
    preheader: preview.slice(0, 90),
    greetingName: p.recipientName,
    title: `${p.senderName} vous a envoyé un message`,
    paragraphs: [
      p.listingTitle
        ? `Vous avez reçu un nouveau message à propos de « ${p.listingTitle} ».`
        : "Vous avez reçu un nouveau message.",
    ],
    quote: { label: "Message", text: preview },
    cta: { label: "Répondre", url: p.url },
    manageUrl: p.manageUrl,
  });
}

export function bookingRequestEmail(p: {
  hostName?: string | null;
  tenantName: string;
  listingTitle: string;
  moveInDate?: string | null;
  durationMonths?: number | null;
  note?: string | null;
  url: string;
  manageUrl: string;
}): EmailContent {
  const details: Array<[string, string]> = [["Logement", p.listingTitle]];
  if (p.moveInDate) details.push(["Emménagement souhaité", p.moveInDate]);
  if (p.durationMonths) details.push(["Durée", `${p.durationMonths} mois`]);
  return render(`Nouvelle demande pour « ${p.listingTitle} »`, {
    preheader: `${p.tenantName} est intéressé(e) par votre logement.`,
    greetingName: p.hostName,
    title: "Vous avez reçu une nouvelle demande",
    paragraphs: [`${p.tenantName} souhaite louer votre logement. Répondez rapidement pour ne pas manquer ce candidat.`],
    quote: p.note ? { label: `Message de ${p.tenantName}`, text: p.note } : undefined,
    details,
    cta: { label: "Voir la demande", url: p.url },
    manageUrl: p.manageUrl,
  });
}

const BOOKING_STATUS_COPY: Record<string, { subject: string; title: string; body: string }> = {
  APPLICATION_SENT: {
    subject: "Dossier reçu",
    title: "Un candidat vous a envoyé son dossier",
    body: "Le dossier de location est disponible dans votre espace.",
  },
  PENDING_HOST_REVIEW: {
    subject: "Dossier en cours d'examen",
    title: "Votre dossier est en cours d'examen",
    body: "L'hôte examine votre candidature. Vous serez prévenu(e) dès qu'une décision sera prise.",
  },
  ACCEPTED: {
    subject: "Demande acceptée",
    title: "Bonne nouvelle : votre demande a été acceptée !",
    body: "L'hôte a accepté votre demande. Échangez avec lui pour finaliser la réservation.",
  },
  REJECTED: {
    subject: "Demande refusée",
    title: "Votre demande n'a pas été retenue",
    body: "L'hôte n'a pas donné suite à cette demande. D'autres logements vous attendent sur la plateforme.",
  },
  BOOKED: {
    subject: "Réservation confirmée",
    title: "Votre réservation est confirmée 🎉",
    body: "La réservation est confirmée. Retrouvez tous les détails dans votre espace.",
  },
};

export function bookingStatusEmail(p: {
  recipientName?: string | null;
  listingTitle: string;
  status: string;
  hostNote?: string | null;
  url: string;
  manageUrl: string;
}): EmailContent | null {
  const copy = BOOKING_STATUS_COPY[p.status];
  if (!copy) return null;
  return render(`${copy.subject} — « ${p.listingTitle} »`, {
    preheader: copy.title,
    greetingName: p.recipientName,
    title: copy.title,
    paragraphs: [copy.body],
    quote: p.hostNote ? { label: "Note de l'hôte", text: p.hostNote } : undefined,
    details: [["Logement", p.listingTitle]],
    cta: { label: "Voir ma demande", url: p.url },
    manageUrl: p.manageUrl,
  });
}

export function visitRequestEmail(p: {
  hostName?: string | null;
  tenantName: string;
  listingTitle: string;
  when: string;
  url: string;
  manageUrl: string;
}): EmailContent {
  return render(`Demande de visite pour « ${p.listingTitle} »`, {
    preheader: `${p.tenantName} propose une visite le ${p.when}.`,
    greetingName: p.hostName,
    title: "Nouvelle demande de visite",
    paragraphs: [`${p.tenantName} aimerait visiter votre logement. Acceptez ou refusez la date proposée depuis votre messagerie.`],
    details: [
      ["Logement", p.listingTitle],
      ["Date proposée", p.when],
    ],
    cta: { label: "Répondre à la demande", url: p.url },
    manageUrl: p.manageUrl,
  });
}

export function visitResponseEmail(p: {
  tenantName?: string | null;
  listingTitle: string;
  when: string;
  accepted: boolean;
  url: string;
  manageUrl: string;
}): EmailContent {
  return render(
    p.accepted ? `Visite confirmée — « ${p.listingTitle} »` : `Visite refusée — « ${p.listingTitle} »`,
    {
      preheader: p.accepted ? `Rendez-vous le ${p.when}.` : "L'hôte n'est pas disponible à cette date.",
      greetingName: p.tenantName,
      title: p.accepted ? "Votre visite est confirmée" : "Votre demande de visite a été refusée",
      paragraphs: [
        p.accepted
          ? "L'hôte a accepté votre demande de visite. Pensez à arriver à l'heure !"
          : "L'hôte n'est pas disponible à la date proposée. Vous pouvez proposer un autre créneau depuis la messagerie.",
      ],
      details: [
        ["Logement", p.listingTitle],
        ["Date", p.when],
      ],
      cta: { label: "Ouvrir la messagerie", url: p.url },
      manageUrl: p.manageUrl,
    }
  );
}

export function visitSlotBookedEmail(p: {
  hostName?: string | null;
  tenantName: string;
  listingTitle: string;
  when: string;
  url: string;
  manageUrl: string;
}): EmailContent {
  return render(`Créneau de visite réservé — « ${p.listingTitle} »`, {
    preheader: `${p.tenantName} a réservé une visite le ${p.when}.`,
    greetingName: p.hostName,
    title: "Un créneau de visite a été réservé",
    paragraphs: [`${p.tenantName} a réservé l'un de vos créneaux de visite.`],
    details: [
      ["Logement", p.listingTitle],
      ["Date", p.when],
    ],
    cta: { label: "Voir mes visites", url: p.url },
    manageUrl: p.manageUrl,
  });
}

export function listingModeratedEmail(p: {
  hostName?: string | null;
  listingTitle: string;
  approved: boolean;
  url: string;
  manageUrl: string;
}): EmailContent {
  return render(
    p.approved ? `Annonce validée — « ${p.listingTitle} »` : `Annonce non validée — « ${p.listingTitle} »`,
    {
      preheader: p.approved ? "Votre annonce est maintenant visible." : "Votre annonce n'a pas été validée.",
      greetingName: p.hostName,
      title: p.approved ? "Votre annonce est en ligne" : "Votre annonce n'a pas été validée",
      paragraphs: [
        p.approved
          ? "Notre équipe a vérifié votre annonce : elle est désormais visible par les étudiants."
          : "Notre équipe n'a pas pu valider votre annonce. Vérifiez qu'elle respecte la charte des hôtes, puis contactez-nous si besoin.",
      ],
      details: [["Annonce", p.listingTitle]],
      cta: p.approved
        ? { label: "Voir mon annonce", url: p.url }
        : { label: "Mes annonces", url: p.url },
      manageUrl: p.manageUrl,
    }
  );
}
