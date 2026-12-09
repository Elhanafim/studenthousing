import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import VisitsClient from "@/components/dashboard/VisitsClient";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Mes visites" };

export default async function VisitsPage() {
  const session = await auth();
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (!userId) redirect("/auth/signin");

  const dbUser = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  const isHost = dbUser?.role === "HOST";

  const [hostedSlots, myListings, visitRequests, bookedSlots] = await Promise.all([
    // HOST: the slots they offer, with who booked them
    isHost
      ? prisma.visitSlot.findMany({
          where: { hostId: userId },
          include: {
            listing: { select: { id: true, title: true } },
            bookedBy: { select: { name: true, email: true } },
          },
          orderBy: { date: "asc" },
        })
      : Promise.resolve([]),
    // HOST: their active listings, for adding new slots
    isHost
      ? prisma.listing.findMany({
          where: { hostId: userId, isActive: true },
          select: { id: true, title: true },
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    // STUDENT: the dates they proposed to hosts from the messaging thread
    !isHost
      ? prisma.visitRequest.findMany({
          where: { tenantId: userId },
          select: {
            id: true,
            proposedAt: true,
            status: true,
            hostId: true,
            listing: { select: { id: true, title: true } },
            host: { select: { name: true } },
          },
          orderBy: { proposedAt: "asc" },
        })
      : Promise.resolve([]),
    // STUDENT: the host slots they booked
    !isHost
      ? prisma.visitSlot.findMany({
          where: { bookedByUserId: userId },
          select: {
            id: true,
            date: true,
            durationMinutes: true,
            listing: { select: { id: true, title: true } },
            host: { select: { name: true } },
          },
          orderBy: { date: "asc" },
        })
      : Promise.resolve([]),
  ]);

  return (
    <VisitsClient
      isHost={isHost}
      hostedSlots={JSON.parse(JSON.stringify(hostedSlots))}
      myListings={myListings}
      visitRequests={JSON.parse(JSON.stringify(visitRequests))}
      bookedSlots={JSON.parse(JSON.stringify(bookedSlots))}
    />
  );
}
