import { Suspense } from "react";
import Link from "next/link";
import type { HousingType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { CITY_COORDS, publicCoords, spreadShared } from "@/lib/geo";
import { TYPE_OPTIONS } from "@/lib/listingFormat";
import { LISTING_MAP_SELECT, toCardRow } from "@/lib/listingSelect";
import { RECENT_FILTERS } from "@/lib/collector/freshness";
import { REGIONS } from "@/lib/collector/geo/morocco";
import { EXTERNAL_PAGE_SIZE, findExternalListings } from "@/lib/queries/externalListings";
import { findSearchResidences, lowestPrice } from "@/lib/queries/residences";
import ResidenceCard from "@/components/residences/ResidenceCard";
import FilterBar from "@/components/search/FilterBar";
import SearchResults from "@/components/search/SearchResults";
import ExternalListingCard from "@/components/search/ExternalListingCard";
import type { CityBubble, MapPoint } from "@/components/search/SearchMap";

const PAGE_SIZE = 60;

const KIND_TITLE: Record<string, string> = {
  ROOM: "Chambres",
  STUDIO: "Studios",
  APARTMENT: "Appartements",
  COLIVING: "Colivings",
  HOMESTAY: "Logements chez l'habitant",
};

export type SearchParams = {
  q?: string;
  city?: string;
  region?: string;
  type?: string;
  minPrice?: string;
  maxPrice?: string;
  availableFrom?: string;
  availableNow?: string;
  recent?: string;
  provenance?: string;
  verifiedOnly?: string;
  furnished?: string;
  sort?: string;
  xpage?: string;
};

/** What a page of the search family fixes for its visitors: /rooms always shows rooms, and so on. */
export type SearchScope = { type?: HousingType; colocation?: boolean; title?: string };

const VALID_TYPES = new Set<string>(TYPE_OPTIONS.map((t) => t.value));

function num(v?: string) {
  const n = v ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

/** The search page's body, shared by /search, /rooms, /studios and /colocation. */
export default async function SearchView({ params, scope = {}, basePath }: { params: SearchParams; scope?: SearchScope; basePath: string }) {
  const { q, city, availableFrom, verifiedOnly, furnished, sort } = params;
  const type = scope.type ?? (params.type && VALID_TYPES.has(params.type) ? (params.type as HousingType) : undefined);
  const minPrice = num(params.minPrice);
  const maxPrice = num(params.maxPrice);
  const fromDate = availableFrom && !Number.isNaN(Date.parse(availableFrom)) ? new Date(availableFrom) : undefined;
  const recentDays = params.recent && RECENT_FILTERS[params.recent] ? RECENT_FILTERS[params.recent] : undefined;
  const availableNow = params.availableNow === "true";
  const provenance = params.provenance === "platform" || params.provenance === "external" ? params.provenance : "";
  const xpage = Math.max(1, Math.floor(num(params.xpage) ?? 1));
  const now = new Date();

  const region = params.region ? await prisma.region.findUnique({ where: { slug: params.region }, select: { name: true, cities: { select: { name: true } } } }) : null;
  const regionCities = region ? region.cities.map((c) => c.name) : undefined;

  const and: Prisma.ListingWhereInput[] = [];
  if (fromDate) and.push({ OR: [{ availableFrom: null }, { availableFrom: { lte: fromDate } }] });
  if (availableNow) and.push({ OR: [{ availableFrom: null }, { availableFrom: { lte: now } }] });
  if (scope.colocation) and.push({ OR: [{ listingType: "COLOC" }, { type: "COLIVING" }] });
  if (q) {
    and.push({
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
        { neighborhood: { contains: q, mode: "insensitive" } },
        { city: { contains: q, mode: "insensitive" } },
      ],
    });
  }
  const where: Prisma.ListingWhereInput = {
    isActive: true,
    ...(city ? { city } : regionCities ? { city: { in: regionCities } } : {}),
    ...(type ? { type } : {}),
    ...(minPrice !== undefined || maxPrice !== undefined
      ? { price: { ...(minPrice !== undefined ? { gte: minPrice } : {}), ...(maxPrice !== undefined ? { lte: maxPrice } : {}) } }
      : {}),
    ...(recentDays ? { createdAt: { gte: new Date(now.getTime() - recentDays * 86_400_000) } } : {}),
    ...(verifiedOnly === "true" ? { host: { isVerified: true } } : {}),
    ...(furnished === "true" ? { isFurnished: true } : {}),
    ...(and.length ? { AND: and } : {}),
  };

  const orderBy: Prisma.ListingOrderByWithRelationInput[] =
    sort === "price_asc"
      ? [{ price: "asc" }]
      : sort === "price_desc"
        ? [{ price: "desc" }]
        : sort === "verified"
          ? [{ verifiedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }]
          : [{ createdAt: "desc" }];

  // Ads from other websites are never "verified" by Bayt-Talib, and their dates of
  // availability are not known: those two filters leave them out.
  const showExternal = provenance !== "platform" && verifiedOnly !== "true" && !fromDate;
  const showNative = provenance !== "external";
  // Residences (the /residences directory) join the general search: not a page fixed to
  // one housing type, nor a filter on where an ad was published, when it was published or
  // from which date it is free, which a residence does not have.
  const showResidences = !type && !scope.colocation && provenance === "" && !fromDate && !recentDays;

  const session = await auth();
  const userId = (session?.user as { id?: string } | undefined)?.id;

  const [rows, total, favorites, external, residences] = await Promise.all([
    showNative ? prisma.listing.findMany({ where, select: LISTING_MAP_SELECT, orderBy, take: PAGE_SIZE }) : Promise.resolve([]),
    showNative ? prisma.listing.count({ where }) : Promise.resolve(0),
    userId ? prisma.favorite.findMany({ where: { userId }, select: { listingId: true } }) : Promise.resolve([]),
    showExternal
      ? findExternalListings({
          q,
          city,
          regionCities: city ? undefined : regionCities,
          type,
          colocation: scope.colocation,
          minPrice,
          maxPrice,
          furnished: furnished === "true",
          availableNow,
          recentDays: params.recent,
          sort,
          page: xpage,
        })
      : Promise.resolve({ rows: [], total: 0 }),
    showResidences
      ? findSearchResidences({
          q,
          city,
          region: params.region,
          minPrice,
          maxPrice,
          verified: verifiedOnly === "true",
          available: availableNow,
        })
      : Promise.resolve({ rows: [], total: 0, placed: [] }),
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
  // A residence is a public place: its own position, linked to its page.
  for (const r of residences.placed) {
    if (r.lat != null && r.lng != null) {
      placed.push({ id: `residence:${r.id}`, lat: r.lat, lng: r.lng, price: lowestPrice(r), title: r.name, kind: "residence", href: `/residences/${r.slug}` });
    } else if (r.city?.name) {
      unplaced.set(r.city.name, (unplaced.get(r.city.name) ?? 0) + 1);
    }
  }
  const points = spreadShared(placed);
  const cities: CityBubble[] = [...unplaced.entries()]
    .filter(([name]) => CITY_COORDS[name])
    .map(([name, count]) => ({ city: name, count, lat: CITY_COORDS[name][0], lng: CITY_COORDS[name][1] }));
  const unplacedCount = [...unplaced.values()].reduce((a, b) => a + b, 0);

  // Location fields stay on the server.
  const listings = rows.map(toCardRow);

  const place = city ? `à ${city}` : region ? `en ${region.name}` : "au Maroc";
  const what = scope.title ?? (type ? KIND_TITLE[type] : null);
  const n = (v: number) => v.toLocaleString("fr-FR");
  const s = (v: number) => (v > 1 ? "s" : "");
  const onlyExternal = !showNative || (total === 0 && external.total > 0);
  const heading = (
    <>
      {what ? `${what} à louer ${place}` : `Location étudiante ${place}`} :{" "}
      {onlyExternal ? (
        <>
          <strong>
            {n(external.total)} annonce{s(external.total)}
          </strong>{" "}
          repérée{s(external.total)} sur d&apos;autres sites
        </>
      ) : (
        <>
          <strong>
            {n(total)} annonce{s(total)}
          </strong>
          {showExternal && external.total > 0
            ? `, et ${n(external.total)} repérée${s(external.total)} sur d'autres sites`
            : what
              ? ", du court au long séjour"
              : " — chambres, studios et appartements, du court au long séjour"}
        </>
      )}
      {residences.total > 0 && (
        <>
          {" "}· {n(residences.total)} résidence{s(residences.total)} étudiante{s(residences.total)}
        </>
      )}
    </>
  );

  const residenceQuery = new URLSearchParams();
  if (q) residenceQuery.set("q", q);
  if (region && !city) residenceQuery.set("region", params.region ?? "");
  const citySlug = city ? (await prisma.city.findUnique({ where: { name: city }, select: { slug: true } }))?.slug : undefined;
  if (citySlug) residenceQuery.set("city", citySlug);
  if (maxPrice !== undefined) residenceQuery.set("maxPrice", String(maxPrice));
  const residenceSection =
    residences.rows.length > 0 ? (
      <section aria-labelledby="residences-heading">
        <h2 id="residences-heading" className="text-xl font-medium">
          Résidences étudiantes {city ? `à ${city}` : region ? `en ${region.name}` : "au Maroc"}
        </h2>
        <p className="mt-2 max-w-2xl text-[15px] text-ink-soft">
          Cités universitaires, résidences privées et foyers, avec les informations que chacun publie : on y candidate auprès de
          la résidence.{" "}
          <Link href="/residences" className="link-underline">
            Tout l&apos;annuaire des résidences
          </Link>
        </p>
        <div className="mt-6 grid gap-6 @lg:grid-cols-2 @3xl:grid-cols-3">
          {residences.rows.map((r) => (
            <ResidenceCard key={r.id} residence={r} compare={false} />
          ))}
        </div>
        {residences.total > residences.rows.length && (
          <div className="mt-10 text-center">
            <Link href={`/residences${residenceQuery.size ? `?${residenceQuery}` : ""}`} className="btn btn-outline">
              Voir les {n(residences.total)} résidences
            </Link>
          </div>
        )}
      </section>
    ) : null;

  const nextPage = new URLSearchParams(Object.entries(params).filter(([, v]) => typeof v === "string" && v) as [string, string][]);
  nextPage.set("xpage", String(xpage + 1));
  const hasMoreExternal = external.total > xpage * EXTERNAL_PAGE_SIZE;

  const externalSection =
    external.rows.length > 0 ? (
      <section aria-labelledby="external-heading">
        <h2 id="external-heading" className="text-xl font-medium">
          Annonces repérées sur d&apos;autres sites
        </h2>
        <p className="mt-2 max-w-2xl text-[15px] text-ink-soft">
          Publiées ailleurs et contrôlées automatiquement, elles ne sont pas vérifiées par notre équipe : chaque carte vous
          emmène sur l&apos;annonce d&apos;origine.{" "}
          <Link href="/collecte" className="link-underline">
            Comment nous les repérons
          </Link>
        </p>
        <div className="mt-6 grid gap-6 @lg:grid-cols-2 @3xl:grid-cols-3">
          {external.rows.map((l) => (
            <ExternalListingCard key={l.id} listing={l} />
          ))}
        </div>
        {hasMoreExternal && (
          <div className="mt-10 text-center">
            <Link href={`${basePath}?${nextPage}`} className="btn btn-outline" scroll={false}>
              Voir plus d&apos;annonces externes
            </Link>
          </div>
        )}
      </section>
    ) : null;

  return (
    <div>
      <div className="sticky top-[72px] z-[40] border-b border-line-soft bg-white">
        <Suspense fallback={<div className="h-[68px]" />}>
          <FilterBar fixedType={!!scope.type || !!scope.colocation} regions={REGIONS.map(({ slug, name }) => ({ slug, name }))} />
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
          showNative={showNative}
          residenceSection={residenceSection}
          externalSection={externalSection}
          resetHref={basePath}
        />
      </Suspense>
    </div>
  );
}
