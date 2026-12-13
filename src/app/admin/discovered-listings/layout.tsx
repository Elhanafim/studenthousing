// Every page under /admin/discovered-listings is for administrators only: the role is
// read from the database on each request, as /admin does. Server actions and API
// routes these pages call check it again themselves.

import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Annonces découvertes | Administration Bayt-Talib", robots: { index: false, follow: false } };

export default async function DiscoveredListingsLayout({ children }: { children: ReactNode }) {
  const session = await auth();
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (!userId) redirect("/auth/signin");
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (user?.role !== "ADMIN") redirect("/?error=403");
  return children;
}
