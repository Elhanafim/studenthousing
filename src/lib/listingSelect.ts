import type { Prisma } from "@prisma/client";

/**
 * The public fields a listing card shows. Query cards with this select, never with
 * `include`: a listing row also holds the host's address, maps link and coordinates,
 * and whatever a client component receives is readable in the page payload.
 */
export const LISTING_CARD_SELECT = {
  id: true,
  title: true,
  type: true,
  listingType: true,
  city: true,
  neighborhood: true,
  price: true,
  isVerified: true,
  isFurnished: true,
  isStudentHost: true,
  availableFrom: true,
  images: { orderBy: { order: "asc" }, select: { url: true } },
  reviews: { select: { rating: true } },
} satisfies Prisma.ListingSelect;

export type CardRow = Prisma.ListingGetPayload<{ select: typeof LISTING_CARD_SELECT }>;
type MapRow = Prisma.ListingGetPayload<{ select: typeof LISTING_MAP_SELECT }>;

/** Card fields plus what the server needs to place a listing on a map (stripped before rendering). */
export const LISTING_MAP_SELECT = {
  ...LISTING_CARD_SELECT,
  lat: true,
  lng: true,
  mapsLink: true,
} satisfies Prisma.ListingSelect;

/** A map row without its location fields, ready to hand to a client component. */
export function toCardRow(row: MapRow): CardRow {
  return {
    id: row.id,
    title: row.title,
    type: row.type,
    listingType: row.listingType,
    city: row.city,
    neighborhood: row.neighborhood,
    price: row.price,
    isVerified: row.isVerified,
    isFurnished: row.isFurnished,
    isStudentHost: row.isStudentHost,
    availableFrom: row.availableFrom,
    images: row.images,
    reviews: row.reviews,
  };
}
