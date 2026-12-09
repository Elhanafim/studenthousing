// Activity email notifications. Server-only.
//
// Each notify* function schedules its work with `after()`, so the server action
// that triggers it responds immediately and an email failure never breaks the
// action. Emails go only to users who have confirmed their address and kept
// "emailNotifications" switched on (profile settings).

import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAppUrl, sendEmail, type EmailContent } from "@/lib/email";
import { logSafe } from "@/lib/utils/log";
import {
  bookingRequestEmail,
  bookingStatusEmail,
  listingModeratedEmail,
  newMessageEmail,
  visitRequestEmail,
  visitResponseEmail,
  visitSlotBookedEmail,
} from "@/lib/email-templates";

type Recipient = { id: string; email: string; name: string | null };

function manageUrl() {
  return `${getAppUrl()}/dashboard/settings`;
}

/** Dates in emails are shown in Moroccan time, whatever the server's timezone. */
export function formatDateTime(date: Date): string {
  return date.toLocaleString("fr-MA", {
    timeZone: "Africa/Casablanca",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDate(date: Date): string {
  return date.toLocaleDateString("fr-MA", {
    timeZone: "Africa/Casablanca",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

async function loadRecipient(userId: string): Promise<Recipient | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, name: true, emailVerified: true, emailNotifications: true },
  });
  if (!user?.email || !user.emailVerified || !user.emailNotifications) return null;
  return { id: user.id, email: user.email, name: user.name };
}

/** Runs after the response; looks up the recipient, builds and sends the email. */
function schedule(
  label: string,
  recipientId: string,
  build: (recipient: Recipient) => Promise<EmailContent | null>
) {
  after(async () => {
    try {
      const recipient = await loadRecipient(recipientId);
      if (!recipient) return;
      const content = await build(recipient);
      if (!content) return;
      const result = await sendEmail(recipient.email, content);
      if (!result.ok) {
        console.error("[notify:%s] Failed for user %s: %s", label, logSafe(recipientId), logSafe(result.error));
      }
    } catch (err) {
      console.error("[notify:%s] Error for user %s:", label, logSafe(recipientId), err);
    }
  });
}

// ─── Messages ────────────────────────────────────────────────────────────────

/**
 * New direct message. To avoid one email per chat line, an email is sent only
 * when this is the receiver's first unread message from that sender.
 */
export function notifyNewMessage(p: { messageId: string; senderId: string; receiverId: string }) {
  schedule("message", p.receiverId, async (recipient) => {
    const unreadFromSender = await prisma.message.count({
      where: { senderId: p.senderId, receiverId: p.receiverId, isRead: false },
    });
    if (unreadFromSender > 1) return null;

    const message = await prisma.message.findUnique({
      where: { id: p.messageId },
      select: {
        content: true,
        sender: { select: { name: true } },
        listing: { select: { title: true } },
      },
    });
    if (!message) return null;

    return newMessageEmail({
      recipientName: recipient.name,
      senderName: message.sender.name ?? "Un membre",
      listingTitle: message.listing?.title,
      preview: message.content,
      url: `${getAppUrl()}/dashboard/messages`,
      manageUrl: manageUrl(),
    });
  });
}

// ─── Booking requests ────────────────────────────────────────────────────────

export function notifyBookingRequest(p: { bookingId: string; hostId: string }) {
  schedule("booking-request", p.hostId, async (recipient) => {
    const booking = await prisma.bookingRequest.findUnique({
      where: { id: p.bookingId },
      select: {
        moveInDate: true,
        durationMonths: true,
        tenantNote: true,
        tenant: { select: { name: true } },
        listing: { select: { title: true } },
      },
    });
    if (!booking) return null;

    return bookingRequestEmail({
      hostName: recipient.name,
      tenantName: booking.tenant.name ?? "Un étudiant",
      listingTitle: booking.listing.title,
      moveInDate: booking.moveInDate ? formatDate(booking.moveInDate) : null,
      durationMonths: booking.durationMonths,
      note: booking.tenantNote,
      url: `${getAppUrl()}/dashboard/bookings`,
      manageUrl: manageUrl(),
    });
  });
}

export function notifyBookingStatus(p: { bookingId: string; recipientId: string; status: string }) {
  schedule("booking-status", p.recipientId, async (recipient) => {
    const booking = await prisma.bookingRequest.findUnique({
      where: { id: p.bookingId },
      select: { hostNote: true, listing: { select: { title: true } } },
    });
    if (!booking) return null;

    return bookingStatusEmail({
      recipientName: recipient.name,
      listingTitle: booking.listing.title,
      status: p.status,
      hostNote: p.status === "REJECTED" ? booking.hostNote : null,
      url: `${getAppUrl()}/dashboard/bookings`,
      manageUrl: manageUrl(),
    });
  });
}

// ─── Visits ──────────────────────────────────────────────────────────────────

export function notifyVisitRequest(p: { visitRequestId: string; hostId: string }) {
  schedule("visit-request", p.hostId, async (recipient) => {
    const vr = await prisma.visitRequest.findUnique({
      where: { id: p.visitRequestId },
      select: { proposedAt: true, tenant: { select: { name: true } }, listing: { select: { title: true } } },
    });
    if (!vr) return null;

    return visitRequestEmail({
      hostName: recipient.name,
      tenantName: vr.tenant.name ?? "Un étudiant",
      listingTitle: vr.listing.title,
      when: formatDateTime(vr.proposedAt),
      url: `${getAppUrl()}/dashboard/messages`,
      manageUrl: manageUrl(),
    });
  });
}

export function notifyVisitResponse(p: { visitRequestId: string; tenantId: string; accepted: boolean }) {
  schedule("visit-response", p.tenantId, async (recipient) => {
    const vr = await prisma.visitRequest.findUnique({
      where: { id: p.visitRequestId },
      select: { proposedAt: true, listing: { select: { title: true } } },
    });
    if (!vr) return null;

    return visitResponseEmail({
      tenantName: recipient.name,
      listingTitle: vr.listing.title,
      when: formatDateTime(vr.proposedAt),
      accepted: p.accepted,
      url: `${getAppUrl()}/dashboard/messages`,
      manageUrl: manageUrl(),
    });
  });
}

export function notifyVisitSlotBooked(p: { slotId: string; hostId: string }) {
  schedule("visit-slot", p.hostId, async (recipient) => {
    const slot = await prisma.visitSlot.findUnique({
      where: { id: p.slotId },
      select: { date: true, bookedBy: { select: { name: true } }, listing: { select: { title: true } } },
    });
    if (!slot) return null;

    return visitSlotBookedEmail({
      hostName: recipient.name,
      tenantName: slot.bookedBy?.name ?? "Un étudiant",
      listingTitle: slot.listing.title,
      when: formatDateTime(slot.date),
      url: `${getAppUrl()}/dashboard/visits`,
      manageUrl: manageUrl(),
    });
  });
}

// ─── Listings ────────────────────────────────────────────────────────────────

export function notifyListingModerated(p: {
  listing: { id: string; title: string; hostId: string };
  approved: boolean;
}) {
  schedule("listing-moderation", p.listing.hostId, async (recipient) =>
    listingModeratedEmail({
      hostName: recipient.name,
      listingTitle: p.listing.title,
      approved: p.approved,
      url: p.approved ? `${getAppUrl()}/listings/${p.listing.id}` : `${getAppUrl()}/dashboard/listings`,
      manageUrl: manageUrl(),
    })
  );
}
