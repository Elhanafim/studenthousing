import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { CITY_COORDS, publicCoords } from "@/lib/geo";
import { formatMAD } from "@/lib/listingFormat";
import { getListingVisitSlots, getUpcomingVisit } from "@/lib/queries/visits";
import ListingDetailClient, { type ListingDetail } from "@/components/listings/ListingDetailClient";

export const dynamic = "force-dynamic";

// Only what the page shows. The listing row also holds the host's address, maps link and
// coordinates, and the user row holds the password hash: none of it may reach the client.
const DETAIL_SELECT = {
  id: true,
  title: true,
  description: true,
  type: true,
  listingType: true,
  city: true,
  neighborhood: true,
  price: true,
  size: true,
  bedrooms: true,
  bathrooms: true,
  isFurnished: true,
  amenities: true,
  availableFrom: true,
  availableTo: true,
  minDuration: true,
  isStudentHost: true,
  safetyFeatures: true,
  houseRules: true,
  isVerified: true,
  hostId: true,
  createdAt: true,
  lat: true,
  lng: true,
  mapsLink: true,
  images: { orderBy: { order: "asc" }, select: { url: true } },
  videos: { select: { url: true } },
  reviews: { select: { rating: true } },
  host: {
    select: {
      id: true,
      name: true,
      emailVerified: true,
      isVerified: true,
      identityVerified: true,
      phoneVerified: true,
      createdAt: true,
      responseTimeAvg: true,
      about: true,
    },
  },
  _count: { select: { favorites: true, bookingRequests: true } },
} as const;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const listing = await prisma.listing.findUnique({ where: { id }, select: { title: true, city: true, price: true } });
  if (!listing) return { title: "Annonce introuvable" };
  return {
    title: `${listing.title} — ${listing.city}`,
    description: `${listing.title} à ${listing.city}, ${formatMAD(listing.price)}/mois. Annonce sur Bayt-Talib, sans commission.`,
  };
}

export default async function ListingDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  const userId = (session?.user as { id?: string } | undefined)?.id;

  const [listing, existingBooking, dbUser, favorite, visitSlots, myVisit] = await Promise.all([
    prisma.listing.findUnique({ where: { id }, select: DETAIL_SELECT }),
    userId
      ? prisma.bookingRequest.findUnique({
          where: { tenantId_listingId: { tenantId: userId, listingId: id } },
          select: { id: true, status: true },
        })
      : null,
    userId
      ? prisma.user.findUnique({
          where: { id: userId },
          select: { role: true },
        })
      : null,
    userId ? prisma.favorite.findUnique({ where: { userId_listingId: { userId, listingId: id } }, select: { id: true } }) : null,
    // Open visit slots the host offers for this listing
    getListingVisitSlots(id),
    // The visit this user already booked here, if one is coming up
    userId ? getUpcomingVisit(id, userId) : null,
  ]);

  if (!listing) notFound();

  const { host, _count, lat, lng, mapsLink, ...rest } = listing;
  const detail: ListingDetail = {
    ...rest,
    host: { ...host, emailVerified: !!host.emailVerified },
    counts: { favorites: _count.favorites, interested: _count.bookingRequests },
  };

  // Always an approximate position: a ~500 m cell when the listing can be placed, else the city.
  const cell = publicCoords({ lat, lng, mapsLink });
  const cityCenter = CITY_COORDS[listing.city];
  const map = cell
    ? { lat: cell[0], lng: cell[1], precision: "area" as const }
    : cityCenter
      ? { lat: cityCenter[0], lng: cityCenter[1], precision: "city" as const }
      : null;

  return (
    <ListingDetailClient
      listing={detail}
      currentUser={userId ? { id: userId, role: dbUser?.role ?? "STUDENT" } : null}
      existingBooking={existingBooking}
      favorited={!!favorite}
      map={map}
      visitSlots={visitSlots}
      myVisit={myVisit}
    />
  );
}
