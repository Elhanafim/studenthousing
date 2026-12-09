import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { Heart } from "lucide-react";
import type { Metadata } from "next";
import ListingCard from "@/components/listings/ListingCard";
import EmptyState from "@/components/shared/EmptyState";
import { LISTING_CARD_SELECT } from "@/lib/listingSelect";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Mes favoris" };

export default async function FavoritesPage() {
  const session = await auth();
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (!userId) redirect("/auth/signin?callbackUrl=/dashboard/favorites");

  const favorites = await prisma.favorite.findMany({
    where: { userId },
    select: { listing: { select: LISTING_CARD_SELECT } },
    orderBy: { createdAt: "desc" },
  });
  const count = favorites.length;

  return (
    <div className="min-h-screen bg-cloud">
      <div className="mx-auto max-w-6xl px-4 py-12">
        <div className="mb-8">
          <Link href="/dashboard" className="mb-4 inline-block text-sm font-medium text-ink-soft transition-colors hover:text-accent">
            ← Tableau de bord
          </Link>
          <h1 className="text-3xl font-black text-primary">Mes favoris</h1>
          <p className="mt-1 font-light text-ink-soft">
            {count === 0
              ? "Les logements que vous enregistrez apparaissent ici."
              : `${count} logement${count > 1 ? "s" : ""} enregistré${count > 1 ? "s" : ""}`}
          </p>
        </div>

        {count === 0 ? (
          <EmptyState
            icon={<Heart className="h-7 w-7" aria-hidden="true" />}
            title="Aucun favori pour l'instant"
            description="Touchez le cœur d'une annonce pour la retrouver ici."
            action={{ label: "Chercher un logement", href: "/search" }}
          />
        ) : (
          <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {favorites.map(({ listing }) => (
              <ListingCard key={listing.id} listing={listing} favorited signedIn />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
