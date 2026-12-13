// schema.org (JSON-LD) → RawListing / RawResidence. Only fields the page states.

import type { RawListing, RawResidence, RawRoomType } from "../adapters/types";
import { absoluteUrl, ldText, ldTypes, metaTags, pageTitle } from "./html";

const LISTING_TYPES = new Set([
  "RealEstateListing", "Apartment", "SingleFamilyResidence", "House", "Room", "Accommodation", "Residence",
  "Offer", "Product", "Place", "ApartmentComplex", "HotelRoom", "Suite",
]);
const RESIDENCE_TYPES = new Set(["LodgingBusiness", "Hostel", "Residence", "ApartmentComplex", "Dormitory", "Organization", "LocalBusiness"]);

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : Array.isArray(v) && v[0] && typeof v[0] === "object" ? (v[0] as Obj) : null);

function numberOf(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && /^\s*\d[\d\s.,]*\s*$/.test(v)) {
    const n = Number(v.replace(/\s/g, "").replace(/,(\d{1,2})$/, ".$1").replace(/[.,](?=\d{3}\b)/g, ""));
    return Number.isFinite(n) ? n : null;
  }
  const o = obj(v);
  return o ? numberOf(o.value ?? o["@value"]) : null;
}

function imagesOf(v: unknown, base: string): { url: string }[] {
  const list = Array.isArray(v) ? v : v ? [v] : [];
  const out: { url: string }[] = [];
  for (const i of list) {
    const u = typeof i === "string" ? i : ldText(obj(i)?.url ?? obj(i)?.contentUrl);
    const abs = u ? absoluteUrl(u, base) : null;
    if (abs) out.push({ url: abs });
  }
  return out.slice(0, 12);
}

function addressOf(v: unknown): { address: string | null; city: string | null; neighborhood: string | null; region: string | null } {
  if (typeof v === "string") return { address: v, city: null, neighborhood: null, region: null };
  const a = obj(v);
  if (!a) return { address: null, city: null, neighborhood: null, region: null };
  return {
    address: ldText(a.streetAddress),
    city: ldText(a.addressLocality),
    neighborhood: ldText(a.addressNeighborhood ?? a.neighborhood),
    region: ldText(a.addressRegion),
  };
}

function geoOf(...vals: unknown[]): { lat: number | null; lng: number | null } {
  for (const v of vals) {
    const g = obj(v);
    if (!g) continue;
    const lat = numberOf(g.latitude);
    const lng = numberOf(g.longitude);
    if (lat != null && lng != null) return { lat, lng };
  }
  return { lat: null, lng: null };
}

/** The first schema.org object on the page that describes an accommodation offer. */
export function listingFromJsonLd(objects: Obj[], pageUrl: string, fetchedAt: Date): RawListing | null {
  const main = objects.find((o) => ldTypes(o).some((t) => LISTING_TYPES.has(t)));
  if (!main) return null;
  const types = ldTypes(main);
  const about = obj(main.about) ?? obj(main.itemOffered) ?? null;
  const offer = obj(main.offers) ?? (types.includes("Offer") ? main : null);
  const place = about ?? main;
  const addr = addressOf(place.address ?? main.address ?? obj(place.containedInPlace)?.address);
  const geo = geoOf(place.geo, main.geo, obj(place.containedInPlace)?.geo);
  const priceSpec = obj(offer?.priceSpecification);
  const price = numberOf(offer?.price ?? priceSpec?.price);
  const unit = ldText(priceSpec?.unitCode ?? priceSpec?.unitText ?? offer?.unitText);
  const floor = obj(place.floorSize);
  const availability = ldText(offer?.availability);
  return {
    url: absoluteUrl(ldText(main.url) ?? pageUrl, pageUrl) ?? pageUrl,
    sourceListingId: ldText(main.identifier ?? main.sku ?? main.productID),
    title: ldText(main.name ?? place.name ?? main.headline),
    description: ldText(main.description ?? place.description),
    price,
    currency: ldText(offer?.priceCurrency ?? priceSpec?.priceCurrency),
    pricePeriod: unit && /MON|month|mois/i.test(unit) ? "MONTH" : unit && /DAY|jour/i.test(unit) ? "DAY" : unit && /WEE|semaine/i.test(unit) ? "WEEK" : unit && /ANN|year|an/i.test(unit) ? "YEAR" : null,
    location: { address: addr.address, city: addr.city, neighborhood: addr.neighborhood, region: addr.region, lat: geo.lat, lng: geo.lng },
    typeHint: types.find((t) => t !== "Offer" && t !== "Product") ?? ldText(place["@type"]),
    bedrooms: numberOf(place.numberOfBedrooms ?? place.numberOfRooms),
    bathrooms: numberOf(place.numberOfBathroomsTotal),
    sizeM2: floor ? numberOf(floor.value) : null,
    furnished: typeof place.furnished === "boolean" ? place.furnished : null,
    amenities: [],
    publishedAt: ldText(main.datePosted ?? main.datePublished ?? offer?.validFrom) ?? null,
    updatedAt: ldText(main.dateModified) ?? null,
    expiresAt: ldText(offer?.validThrough ?? main.expires) ?? null,
    availableFrom: ldText(offer?.availabilityStarts) ?? null,
    images: imagesOf(main.image ?? place.image ?? main.photo, pageUrl),
    availabilityHint: availability && /InStock|Available|PreOrder/i.test(availability) ? "AVAILABLE" : availability && /SoldOut|OutOfStock|Discontinued/i.test(availability) ? "UNAVAILABLE" : null,
    fetchedAt,
    extraction: { method: "JSON_LD", dateField: main.datePosted ? "JSON_LD.datePosted" : main.datePublished ? "JSON_LD.datePublished" : undefined },
  };
}

/**
 * Fallback for a page without schema.org data: what its meta tags (Open Graph, product
 * price) state. Used only for one known advertisement page on an approved source.
 */
export function listingFromMeta(html: string, pageUrl: string, fetchedAt: Date): RawListing | null {
  const m = metaTags(html);
  const title = m["og:title"] ?? m["twitter:title"] ?? pageTitle(html);
  if (!title) return null;
  const description = m["og:description"] ?? m["twitter:description"] ?? m.description ?? null;
  const amount = m["product:price:amount"] ?? m["og:price:amount"] ?? null;
  const image = m["og:image:secure_url"] ?? m["og:image"] ?? null;
  const published = m["article:published_time"] ?? m["og:published_time"] ?? null;
  return {
    url: pageUrl,
    title,
    description,
    priceText: amount,
    currency: m["product:price:currency"] ?? m["og:price:currency"] ?? null,
    // Without a stated price, the title often carries it ("Studio meublé 3 000 DH/mois").
    ...(amount ? {} : { priceText: title }),
    location: { city: m["og:locality"] ?? null, region: m["og:region"] ?? null },
    images: image ? [{ url: absoluteUrl(image, pageUrl) ?? image }].filter((i) => /^https?:/i.test(i.url)) : [],
    publishedAt: published,
    amenities: [],
    fetchedAt,
    extraction: { method: "META", dateField: published ? "META.article:published_time" : undefined, notes: ["Page sans données structurées : balises meta seulement"] },
  };
}

function roomKind(name: string): RawRoomType["kind"] {
  const n = name.toLowerCase();
  if (/studio/.test(n)) return "STUDIO";
  if (/double|twin|2 (personnes|lits)/.test(n)) return "DOUBLE";
  if (/partag|shared|triple|dortoir/.test(n)) return "SHARED";
  if (/appart|apartment|t2|f2/.test(n)) return "APARTMENT";
  if (/premium|suite|luxe|vip/.test(n)) return "PREMIUM";
  if (/single|individuel|simple/.test(n)) return "SINGLE";
  return "OTHER";
}

/** A residence described by its own site (LodgingBusiness, Organization…). */
export function residenceFromJsonLd(objects: Obj[], pageUrl: string, fetchedAt: Date): Partial<RawResidence> | null {
  const main = objects.find((o) => ldTypes(o).some((t) => RESIDENCE_TYPES.has(t)));
  if (!main) return null;
  const addr = addressOf(main.address);
  const geo = geoOf(main.geo);
  const roomTypes: RawRoomType[] = [];
  const offers = Array.isArray(main.makesOffer) ? main.makesOffer : Array.isArray(main.offers) ? main.offers : main.offers ? [main.offers] : [];
  for (const o of offers.map(obj).filter((x): x is Obj => !!x)) {
    const name = ldText(o.name ?? obj(o.itemOffered)?.name);
    if (!name) continue;
    const spec = obj(o.priceSpecification);
    const unit = ldText(spec?.unitCode ?? spec?.unitText) ?? "";
    const price = numberOf(o.price ?? spec?.price);
    roomTypes.push({ kind: roomKind(name), name, monthlyPrice: price != null && /MON|mois|month/i.test(unit) ? price : null, sourceUrl: pageUrl });
  }
  const amen = Array.isArray(main.amenityFeature) ? main.amenityFeature : [];
  return {
    url: pageUrl,
    name: ldText(main.name) ?? undefined,
    description: ldText(main.description),
    location: { address: addr.address, city: addr.city, neighborhood: addr.neighborhood, lat: geo.lat, lng: geo.lng },
    website: absoluteUrl(ldText(main.url) ?? pageUrl, pageUrl),
    email: ldText(main.email)?.replace(/^mailto:/i, "") ?? null,
    phone: ldText(main.telephone),
    facilities: amen.map((a) => ldText(obj(a)?.name)).filter((x): x is string => !!x).slice(0, 30),
    roomTypes,
    images: imagesOf(main.image ?? main.photo, pageUrl),
    fetchedAt,
  };
}
