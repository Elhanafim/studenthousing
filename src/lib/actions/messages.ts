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
