"use server";

import { prisma } from "@/lib/prisma";
import { requireVerifiedUser } from "@/lib/auth-guard";
import { BookingStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const bookingSchema = z.object({
  listingId: z.string(),
  moveInDate: z.string().optional(),
  durationMonths: z.number().min(1).max(24).optional(),
  tenantNote: z.string().max(1000).optional(),
});

// Transitions the host may make while reviewing a request.
const HOST_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  INQUIRY: ["APPLICATION_SENT", "PENDING_HOST_REVIEW", "REJECTED"],
  APPLICATION_SENT: ["PENDING_HOST_REVIEW", "REJECTED"],
  PENDING_HOST_REVIEW: ["ACCEPTED", "REJECTED"],
  ACCEPTED: ["BOOKED"],
  REJECTED: [],
  BOOKED: [],
};

// The tenant may only cancel a request the host hasn't started reviewing.
const TENANT_TRANSITIONS: Partial<Record<BookingStatus, BookingStatus[]>> = {
  INQUIRY: ["REJECTED"],
};

export async function createBookingRequest(data: z.infer<typeof bookingSchema>) {
  const guard = await requireVerifiedUser();
  if (!guard.ok) return { error: guard.error };
  const tenantId = guard.userId;

  console.log(`[booking] createBookingRequest called by user ${tenantId}`);

  try {
    const validated = bookingSchema.parse(data);

    const listing = await prisma.listing.findUnique({
      where: { id: validated.listingId },
      select: { hostId: true, title: true, isActive: true },
    });
    if (!listing) return { error: "Annonce introuvable." };
    if (!listing.isActive) return { error: "Cette annonce n'est plus disponible." };
    if (listing.hostId === tenantId) return { error: "Vous ne pouvez pas réserver votre propre annonce." };

    // Upsert — one request per tenant per listing
    const existing = await prisma.bookingRequest.findUnique({
      where: { tenantId_listingId: { tenantId, listingId: validated.listingId } },
    });
    if (existing && !["REJECTED"].includes(existing.status)) {
      return { error: "Vous avez déjà une demande en cours pour ce logement." };
    }

    const booking = await prisma.bookingRequest.upsert({
      where: { tenantId_listingId: { tenantId, listingId: validated.listingId } },
      update: {
        status: "INQUIRY",
        moveInDate: validated.moveInDate ? new Date(validated.moveInDate) : undefined,
        durationMonths: validated.durationMonths,
        tenantNote: validated.tenantNote,
        hostNote: null,
      },
      create: {
        tenantId,
        hostId: listing.hostId,
        listingId: validated.listingId,
        status: "INQUIRY",
        moveInDate: validated.moveInDate ? new Date(validated.moveInDate) : undefined,
        durationMonths: validated.durationMonths,
        tenantNote: validated.tenantNote,
      },
    });

    // Send an initial system message to the host
    await prisma.message.create({
      data: {
        content: `Nouvelle demande de visite pour votre annonce "${listing.title}"${validated.tenantNote ? `\n\nMessage : ${validated.tenantNote}` : ""}`,
        senderId: tenantId,
        receiverId: listing.hostId,
        listingId: validated.listingId,
        bookingRequestId: booking.id,
      },
    });

    revalidatePath("/dashboard/bookings");
    return { success: true, booking };
  } catch (error) {
    if (error instanceof z.ZodError) return { error: error.issues[0].message };
    console.error(error);
    return { error: "Impossible de créer la demande." };
  }
}

export async function updateBookingStatus(
  bookingId: string,
  newStatus: BookingStatus,
  hostNote?: string
) {
  const guard = await requireVerifiedUser();
  if (!guard.ok) return { error: guard.error };
  const userId = guard.userId;

  try {
    const booking = await prisma.bookingRequest.findUnique({
      where: { id: bookingId },
      include: { listing: { select: { title: true } } },
    });
    if (!booking) return { error: "Demande introuvable." };

    const isHost = booking.hostId === userId;
    const isTenant = booking.tenantId === userId;
    if (!isHost && !isTenant) return { error: "Non autorisé." };

    const allowed = isHost ? HOST_TRANSITIONS[booking.status] : (TENANT_TRANSITIONS[booking.status] ?? []);
    if (!allowed.includes(newStatus)) {
      return { error: `Transition non autorisée : ${booking.status} → ${newStatus}` };
    }

    // Only the host writes the host note.
    const note = isHost ? hostNote : undefined;

    const updated = await prisma.bookingRequest.update({
      where: { id: bookingId },
      data: { status: newStatus, hostNote: note ?? booking.hostNote },
    });

    // Notify the other party
    const notifyUserId = isHost ? booking.tenantId : booking.hostId;
    const statusMessages: Partial<Record<BookingStatus, string>> = {
      ACCEPTED: `✅ Votre demande pour "${booking.listing.title}" a été acceptée !`,
      REJECTED: `❌ Votre demande pour "${booking.listing.title}" a été refusée.${note ? ` Motif : ${note}` : ""}`,
      BOOKED: `🎉 Réservation confirmée pour "${booking.listing.title}" !`,
      PENDING_HOST_REVIEW: `📋 Votre dossier pour "${booking.listing.title}" est en cours d'examen.`,
    };
    const notifContent = statusMessages[newStatus];
    if (notifContent) {
      await prisma.message.create({
        data: {
          content: notifContent,
          senderId: userId,
          receiverId: notifyUserId,
          listingId: booking.listingId,
          bookingRequestId: bookingId,
        },
      });
    }

    revalidatePath("/dashboard/bookings");
    return { success: true, booking: updated };
  } catch {
    return { error: "Impossible de mettre à jour la demande." };
  }
}
