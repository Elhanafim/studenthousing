"use server";

import { prisma } from "@/lib/prisma";
import { requireVerifiedUser } from "@/lib/auth-guard";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const listingIdSchema = z.string().min(1).max(64);

/** Adds or removes a listing from the signed-in user's favourites. */
export async function toggleFavorite(listingId: string): Promise<{ favorited?: boolean; error?: string }> {
  const guard = await requireVerifiedUser();
  if (!guard.ok) return { error: guard.error };

  const parsed = listingIdSchema.safeParse(listingId);
  if (!parsed.success) return { error: "Annonce invalide." };

  const where = { userId_listingId: { userId: guard.userId, listingId: parsed.data } };
  const existing = await prisma.favorite.findUnique({ where });

  try {
    if (existing) {
      await prisma.favorite.delete({ where });
    } else {
      const listing = await prisma.listing.findUnique({ where: { id: parsed.data }, select: { id: true } });
      if (!listing) return { error: "Annonce introuvable." };
      await prisma.favorite.create({ data: { userId: guard.userId, listingId: parsed.data } });
    }
  } catch (err) {
    console.error("[favorites] toggle failed", err);
    return { error: "Impossible de mettre à jour vos favoris. Réessayez." };
  }

  revalidatePath("/dashboard/favorites");
  return { favorited: !existing };
}
