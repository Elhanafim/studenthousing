"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";

export async function createVisitSlot(data: {
  listingId: string;
  date: string;        // ISO string
  durationMinutes?: number;
}) {
  const session = await auth();
  if (!session?.user) return { error: "Non autorisé." };
  const hostId = (session.user as any).id as string;

  // Verify the listing belongs to this host
  const listing = await prisma.listing.findUnique({ where: { id: data.listingId } });
  if (!listing || listing.hostId !== hostId) return { error: "Annonce introuvable." };

  const slot = await prisma.visitSlot.create({
    data: {
      listingId: data.listingId,
      hostId,
      date: new Date(data.date),
      durationMinutes: data.durationMinutes ?? 30,
    },
  });

  revalidatePath(`/dashboard/visits`);
  revalidatePath(`/listings/${data.listingId}`);
  return { success: true, slot };
}

export async function deleteVisitSlot(slotId: string) {
  const session = await auth();
  if (!session?.user) return { error: "Non autorisé." };
  const userId = (session.user as any).id as string;

  const slot = await prisma.visitSlot.findUnique({ where: { id: slotId } });
  if (!slot) return { error: "Créneau introuvable." };
  if (slot.hostId !== userId) return { error: "Non autorisé." };
  if (slot.isBooked) return { error: "Ce créneau est déjà réservé." };

  await prisma.visitSlot.delete({ where: { id: slotId } });
  revalidatePath("/dashboard/visits");
  return { success: true };
}

export async function bookVisitSlot(slotId: string) {
  const session = await auth();
  if (!session?.user) return { error: "Non autorisé." };
  const tenantId = (session.user as any).id as string;

  // Visit slots are offered to students only
  const user = await prisma.user.findUnique({ where: { id: tenantId }, select: { role: true } });
  if (user?.role !== "STUDENT") return { error: "Seuls les étudiants peuvent réserver une visite." };

  const slot = await prisma.visitSlot.findUnique({
    where: { id: slotId },
    include: { listing: { select: { title: true, isActive: true } } },
  });

  const now = new Date();
  if (!slot) return { error: "Créneau introuvable." };
  if (!slot.listing.isActive) return { error: "Cette annonce n'est plus disponible." };
  if (slot.hostId === tenantId) return { error: "Vous ne pouvez pas réserver votre propre créneau." };
  if (slot.date < now) return { error: "Ce créneau est passé." };
  if (slot.isBooked) return { error: "Ce créneau est déjà réservé." };

  const upcomingVisit = await prisma.visitSlot.findFirst({
    where: { listingId: slot.listingId, bookedByUserId: tenantId, date: { gte: now } },
    select: { id: true },
  });
  if (upcomingVisit) return { error: "Vous avez déjà une visite prévue pour ce logement." };

  // Claim the slot only while it is still free, so two students cannot book the same one
  const claimed = await prisma.visitSlot.updateMany({
    where: { id: slotId, isBooked: false, date: { gte: now } },
    data: { isBooked: true, bookedByUserId: tenantId },
  });
  if (claimed.count === 0) return { error: "Ce créneau vient d'être réservé. Choisissez-en un autre." };

  // Notify host via in-app message, with the date in Moroccan time whatever zone the server runs in.
  const dateStr = slot.date.toLocaleDateString("fr-MA", {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Casablanca",
  });
  const timeStr = slot.date.toLocaleTimeString("fr-MA", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Casablanca" });
  await prisma.message.create({
    data: {
      senderId: tenantId,
      receiverId: slot.hostId,
      listingId: slot.listingId,
      content: `Bonjour, j'ai réservé le créneau de visite du ${dateStr} à ${timeStr} pour votre annonce "${slot.listing.title}".`,
    },
  });

  revalidatePath(`/listings/${slot.listingId}`);
  revalidatePath("/dashboard/visits");
  return { success: true };
}

export async function getListingVisitSlots(listingId: string) {
  const now = new Date();
  const slots = await prisma.visitSlot.findMany({
    where: {
      listingId,
      date: { gte: now },
      isBooked: false,
      listing: { isActive: true },
    },
    select: { id: true, date: true, durationMinutes: true },
    orderBy: { date: "asc" },
    take: 14,
  });
  return slots;
}

// ─── Visit Request (student proposes date → host accepts/rejects) ─────────────

export async function sendVisitRequest(data: {
  listingId: string;
  hostId: string;
  proposedAt: string; // ISO string
}) {
  const session = await auth();
  if (!session?.user) return { error: "Non autorisé." };
  const tenantId = (session.user as any).id as string;

  if (tenantId === data.hostId) return { error: "Vous ne pouvez pas vous envoyer une demande." };

  const proposedDate = new Date(data.proposedAt);
  if (isNaN(proposedDate.getTime()) || proposedDate < new Date()) {
    return { error: "La date proposée doit être dans le futur." };
  }

  const listing = await prisma.listing.findUnique({ where: { id: data.listingId }, select: { title: true } });
  if (!listing) return { error: "Annonce introuvable." };

  const visitRequest = await prisma.visitRequest.create({
    data: {
      listingId: data.listingId,
      tenantId,
      hostId: data.hostId,
      proposedAt: proposedDate,
    },
  });

  const dateStr = proposedDate.toLocaleDateString("fr-MA", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });
  const timeStr = proposedDate.toLocaleTimeString("fr-MA", { hour: "2-digit", minute: "2-digit" });

  await prisma.message.create({
    data: {
      senderId: tenantId,
      receiverId: data.hostId,
      listingId: data.listingId,
      visitRequestId: visitRequest.id,
      content: `📅 Demande de visite pour le ${dateStr} à ${timeStr} — ${listing.title}`,
    },
  });

  revalidatePath("/dashboard/messages");
  revalidatePath(`/listings/${data.listingId}`);
  return { success: true };
}

export async function respondToVisitRequest(visitRequestId: string, response: "ACCEPTED" | "REJECTED") {
  const session = await auth();
  if (!session?.user) return { error: "Non autorisé." };
  const userId = (session.user as any).id as string;

  const vr = await prisma.visitRequest.findUnique({
    where: { id: visitRequestId },
    include: { listing: { select: { title: true } } },
  });
  if (!vr) return { error: "Demande introuvable." };
  if (vr.hostId !== userId) return { error: "Non autorisé." };
  if (vr.status !== "PENDING") return { error: "Cette demande a déjà été traitée." };

  await prisma.visitRequest.update({
    where: { id: visitRequestId },
    data: { status: response },
  });

  const dateStr = vr.proposedAt.toLocaleDateString("fr-MA", {
    weekday: "long", day: "numeric", month: "long",
  });
  const timeStr = vr.proposedAt.toLocaleTimeString("fr-MA", { hour: "2-digit", minute: "2-digit" });

  const replyContent =
    response === "ACCEPTED"
      ? `✅ Visite acceptée ! Je vous confirme le rendez-vous le ${dateStr} à ${timeStr}. À bientôt !`
      : `❌ Visite refusée. Je ne suis pas disponible à cette date. N'hésitez pas à proposer un autre créneau.`;

  await prisma.message.create({
    data: {
      senderId: userId,
      receiverId: vr.tenantId,
      listingId: vr.listingId,
      content: replyContent,
    },
  });

  revalidatePath("/dashboard/messages");
  return { success: true };
}

export async function getHostVisitSlots(hostId: string) {
  const slots = await prisma.visitSlot.findMany({
    where: { hostId },
    include: { listing: { select: { title: true } }, bookedBy: { select: { name: true, email: true } } },
    orderBy: { date: "asc" },
  });
  return slots;
}
