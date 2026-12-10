"use server";

import { prisma } from "@/lib/prisma";
import { requireUser, requireVerifiedUser } from "@/lib/auth-guard";
import { notifyNewMessage } from "@/lib/notifications";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const messageSchema = z.object({
  content: z.string().min(1, "Le message ne peut pas être vide").max(2000),
  receiverId: z.string(),
  listingId: z.string().optional(),
  bookingRequestId: z.string().optional(),
});

export async function sendMessage(data: z.infer<typeof messageSchema>) {
  const guard = await requireVerifiedUser();
  if (!guard.ok) return { error: guard.error };
  const senderId = guard.userId;

  console.log(`[message] sendMessage called by user ${senderId}`);

  try {
    const validated = messageSchema.parse(data);
    const receiverId = validated.receiverId;
    if (receiverId === senderId) return { error: "Vous ne pouvez pas vous envoyer un message." };

    // The messages page opens a conversation with a listing's host from a link,
    // before any message exists, and a server action can be called directly:
    // a message about a listing must go between its host and someone else.
    if (validated.listingId) {
      const listing = await prisma.listing.findUnique({
        where: { id: validated.listingId },
        select: { hostId: true, isActive: true },
      });
      if (!listing) return { error: "Annonce introuvable." };
      if (listing.hostId !== senderId && listing.hostId !== receiverId) return { error: "Non autorisé." };
      if (!listing.isActive) {
        // Like booking requests and visits: no new conversation about a listing
        // taken offline. One already started goes on.
        const started = await prisma.message.findFirst({
          where: {
            listingId: validated.listingId,
            OR: [
              { senderId, receiverId },
              { senderId: receiverId, receiverId: senderId },
            ],
          },
          select: { id: true },
        });
        if (!started) return { error: "Cette annonce n'est plus disponible." };
      }
    }

    const message = await prisma.message.create({
      data: {
        content: validated.content,
        senderId,
        receiverId: validated.receiverId,
        listingId: validated.listingId,
        bookingRequestId: validated.bookingRequestId,
      },
      include: {
        sender: { select: { id: true, name: true, image: true } },
      },
    });
    notifyNewMessage({ messageId: message.id, senderId, receiverId: validated.receiverId });
    revalidatePath("/dashboard/messages");
    return { success: true, message };
  } catch (error) {
    if (error instanceof z.ZodError) return { error: error.issues[0].message };
    return { error: "Impossible d'envoyer le message." };
  }
}

export async function markAsRead(messageId: string) {
  const guard = await requireUser();
  if (!guard.ok) return { error: guard.error };
  const userId = guard.userId;

  await prisma.message.updateMany({
    where: { id: messageId, receiverId: userId },
    data: { isRead: true },
  });
  revalidatePath("/dashboard/messages");
  return { success: true };
}
