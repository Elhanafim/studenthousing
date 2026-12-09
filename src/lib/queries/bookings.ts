import "server-only";

import { prisma } from "@/lib/prisma";

// These reads trust the id they are given, so they must stay out of "use server"
// files, where every export can be invoked by a direct POST. Callers pass the
// signed-in user's id from the session.

export async function getBookingsForTenant(tenantId: string) {
  return prisma.bookingRequest.findMany({
    where: { tenantId },
    include: {
      listing: { include: { images: { take: 1 } } },
      host: { select: { id: true, name: true, image: true, isVerified: true } },
    },
    orderBy: { updatedAt: "desc" },
  });
}

export async function getBookingsForHost(hostId: string) {
  return prisma.bookingRequest.findMany({
    where: { hostId },
    include: {
      listing: { include: { images: { take: 1 } } },
      tenant: {
        select: {
          id: true,
          name: true,
          image: true,
          university: true,
          isVerified: true,
          applicationFile: true,
        },
      },
    },
    orderBy: { updatedAt: "desc" },
  });
}
