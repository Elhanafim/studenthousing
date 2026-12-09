import { Suspense } from "react";
import type { Metadata } from "next";
import type { HousingType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { CITY_COORDS, publicCoords, spreadShared } from "@/lib/geo";
import { TYPE_OPTIONS } from "@/lib/listingFormat";
import { LISTING_MAP_SELECT, toCardRow } from "@/lib/listingSelect";
import FilterBar from "@/components/search/FilterBar";
import SearchResults from "@/components/search/SearchResults";
import type { CityBubble, MapPoint } from "@/components/search/SearchMap";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Logements étudiants : chambres, studios et colocations",
  description: "Chambres, studios et appartements pour étudiants partout au Maroc, vérifiés à la main et sans commission.",
};

const PAGE_SIZE = 60;

const KIND_TITLE: Record<string, string> = {
  ROOM: "Chambres",
  STUDIO: "Studios",
  APARTMENT: "Appartements",
  COLIVING: "Colivings",
  HOMESTAY: "Logements chez l'habitant",
};

type Params = {
  q?: string;
  city?: string;
  type?: string;
  minPrice?: string;
  maxPrice?: string;
  availableFrom?: string;
  verifiedOnly?: string;
  furnished?: string;
  sort?: string;
};

const VALID_TYPES = new Set<string>(TYPE_OPTIONS.map((t) => t.value));

function num(v?: string) {
  const n = v ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const { q, city, availableFrom, verifiedOnly, furnished, sort } = params;
  const type = params.type && VALID_TYPES.has(params.type) ? (params.type as HousingType) : undefined;
  const minPrice = num(params.minPrice);
  const maxPrice = num(params.maxPrice);
  const fromDate = availableFrom && !Number.isNaN(Date.parse(availableFrom)) ? new Date(availableFrom) : undefined;

  const where: Prisma.ListingWhereInput = {
    isActive: true,
    ...(city ? { city } : {}),
    ...(type ? { type } : {}),
    ...(minPrice !== undefined || maxPrice !== undefined
      ? { price: { ...(minPrice !== undefined ? { gte: minPrice } : {}), ...(maxPrice !== undefined ? { lte: maxPrice } : {}) } }
      : {}),
    ...(fromDate ? { OR: [{ availableFrom: null }, { availableFrom: { lte: fromDate } }] } : {}),
    ...(verifiedOnly === "true" ? { host: { isVerified: true } } : {}),
    ...(furnished === "true" ? { isFurnished: true } : {}),
    ...(q
      ? {
          AND: [
            {
              OR: [
                { title: { contains: q, mode: "insensitive" } },
                { description: { contains: q, mode: "insensitive" } },
                { neighborhood: { contains: q, mode: "insensitive" } },
                { city: { contains: q, mode: "insensitive" } },
              ],
            },
          ],
        }
      : {}),
  };

  const orderBy: Prisma.ListingOrderByWithRelationInput =
    sort === "price_asc" ? { price: "asc" } : sort === "price_desc" ? { price: "desc" } : { createdAt: "desc" };

  const session = await auth();
  const userId = (session?.user as { id?: string } | undefined)?.id;

  const [rows, total, favorites] = await Promise.all([
    prisma.listing.findMany({ where, select: LISTING_MAP_SELECT, orderBy, take: PAGE_SIZE }),
    prisma.listing.count({ where }),
    userId ? prisma.favorite.findMany({ where: { userId }, select: { listingId: true } }) : Promise.resolve([]),
  ]);

  // The map shows approximate positions only (see publicCoords); listings with no
  // usable position are grouped into one bubble per city.
  const placed: MapPoint[] = [];
  const unplaced = new Map<string, number>();
  for (const l of rows) {
    const c = publicCoords(l);
    if (c) placed.push({ id: l.id, lat: c[0], lng: c[1], price: l.price, title: l.title, image: l.images[0]?.url });
    else unplaced.set(l.city, (unplaced.get(l.city) ?? 0) + 1);
  }
  const points = spreadShared(placed);
  const cities: CityBubble[] = [...unplaced.entries()]
    .filter(([name]) => CITY_COORDS[name])
    .map(([name, count]) => ({ city: name, count, lat: CITY_COORDS[name][0], lng: CITY_COORDS[name][1] }));
  const unplacedCount = [...unplaced.values()].reduce((a, b) => a + b, 0);

  // Location fields stay on the server.
  const listings = rows.map(toCardRow);

  const place = city ? `à ${city}` : "au Maroc";
  const heading = (
    <>
      {type ? `${KIND_TITLE[type]} à louer ${place}` : `Location étudiante ${place}`} :{" "}
      <strong>
        {total.toLocaleString("fr-FR")} annonce{total > 1 ? "s" : ""}
      </strong>
      {type ? ", du court au long séjour" : " — chambres, studios et appartements, du court au long séjour"}
    </>
  );

  return (
    <div>
      <div className="sticky top-[72px] z-[40] border-b border-line-soft bg-white">
        <Suspense fallback={<div className="h-[68px]" />}>
          <FilterBar />
        </Suspense>
      </div>
      <Suspense fallback={<div className="h-screen" />}>
        <SearchResults
          listings={listings}
          favoriteIds={favorites.map((f) => f.listingId)}
          signedIn={!!userId}
          heading={heading}
          points={points}
          cities={cities}
          unplacedCount={unplacedCount}
          total={total}
        />
      </Suspense>
    </div>
  );
}
