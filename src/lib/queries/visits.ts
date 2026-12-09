import "server-only";

import { prisma } from "@/lib/prisma";

// Reads for server components. They stay out of "use server" files, where
// every export can be invoked by a direct POST.

/** The open, upcoming visit slots of an active listing, soonest first. */
export async function getListingVisitSlots(listingId: string) {
  return prisma.visitSlot.findMany({
    where: {
      listingId,
      date: { gte: new Date() },
      isBooked: false,
      listing: { isActive: true },
    },
    select: { id: true, date: true, durationMinutes: true },
    orderBy: { date: "asc" },
    take: 14,
  });
}

/** The upcoming visit this user booked on this listing, if any. */
export async function getUpcomingVisit(listingId: string, userId: string) {
  return prisma.visitSlot.findFirst({
    where: { listingId, bookedByUserId: userId, date: { gte: new Date() } },
    select: { id: true, date: true, durationMinutes: true },
    orderBy: { date: "asc" },
  });
}
