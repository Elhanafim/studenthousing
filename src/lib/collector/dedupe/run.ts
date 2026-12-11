// Duplicate detection over recently changed advertisements. High-confidence pairs are
// linked to one Property; medium ones go to the admin queue; low ones stay separate.
// No advertisement is ever deleted: each keeps its own URL, dates and status.

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { COLLECTOR } from "../config";
import { compare, confidenceOf, type DedupeRow } from "./similarity";

const SELECT = {
  id: true, sourceId: true, sourceListingId: true, cityId: true, title: true, description: true, fingerprint: true, priceMonthly: true,
  type: true, bedrooms: true, sizeM2: true, neighborhoodName: true, lat: true, lng: true, geoPrecision: true,
  contactHash: true, propertyId: true, updatedAt: true,
  images: { select: { sha256: true, dhash: true }, where: { status: { not: "BROKEN" } } },
} satisfies Prisma.ExternalListingSelect;

type Row = Prisma.ExternalListingGetPayload<{ select: typeof SELECT }>;

function toDedupe(r: Row): DedupeRow {
  return {
    ...r,
    type: r.type,
    geoPrecision: r.geoPrecision,
    imageSha: r.images.map((i) => i.sha256).filter((x): x is string => !!x),
    imageDhash: r.images.map((i) => i.dhash).filter((x): x is string => !!x),
  };
}

export type DedupeCursor = { since: string; afterId: string | null };
export type DedupeStats = { compared: number; high: number; medium: number; linked: number };

async function link(a: Row, b: Row): Promise<void> {
  const propertyId = a.propertyId ?? b.propertyId;
  if (a.propertyId && b.propertyId && a.propertyId !== b.propertyId) {
    // Two groups meet: fold b's group into a's.
    await prisma.externalListing.updateMany({ where: { propertyId: b.propertyId }, data: { propertyId: a.propertyId } });
    await prisma.property.delete({ where: { id: b.propertyId } }).catch(() => undefined);
  }
  const id =
    propertyId ??
    (
      await prisma.property.create({
        data: { title: a.title, cityId: a.cityId, type: a.type, bedrooms: a.bedrooms, lat: a.lat, lng: a.lng },
      })
    ).id;
  await prisma.externalListing.updateMany({ where: { id: { in: [a.id, b.id] } }, data: { propertyId: id } });
  const count = await prisma.externalListing.count({ where: { propertyId: id } });
  await prisma.property.update({ where: { id }, data: { listingCount: count } });
}

/** Groups two advertisements as one property (admin confirmation of a pair). */
export async function linkListingsById(aId: string, bId: string): Promise<void> {
  const [a, b] = await Promise.all([
    prisma.externalListing.findUniqueOrThrow({ where: { id: aId }, select: SELECT }),
    prisma.externalListing.findUniqueOrThrow({ where: { id: bId }, select: SELECT }),
  ]);
  await link(a, b);
}

/** Takes one advertisement out of its property group. The record itself is kept. */
export async function separateFromProperty(listingId: string): Promise<void> {
  const l = await prisma.externalListing.findUnique({ where: { id: listingId }, select: { propertyId: true } });
  if (!l?.propertyId) return;
  await prisma.externalListing.update({ where: { id: listingId }, data: { propertyId: null } });
  const count = await prisma.externalListing.count({ where: { propertyId: l.propertyId } });
  if (count <= 1) {
    // A group of one is no group: release the last member and drop the empty property.
    await prisma.externalListing.updateMany({ where: { propertyId: l.propertyId }, data: { propertyId: null } });
    await prisma.property.delete({ where: { id: l.propertyId } }).catch(() => undefined);
  } else {
    await prisma.property.update({ where: { id: l.propertyId }, data: { listingCount: count } });
  }
}

/** Processes one batch of listings changed since the cursor. Returns the next cursor, or null when caught up. */
export async function dedupeBatch(cursor: DedupeCursor, stats: DedupeStats, deadline: number): Promise<DedupeCursor | null> {
  const { batchSize, highConfidence, mediumConfidence, priceTolerance } = COLLECTOR.dedupe;
  const since = new Date(cursor.since);
  const batch = await prisma.externalListing.findMany({
    where: {
      cityId: { not: null },
      OR: [{ updatedAt: { gt: since } }, ...(cursor.afterId ? [{ updatedAt: since, id: { gt: cursor.afterId } }] : [{ updatedAt: since }])],
    },
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
    take: batchSize,
    select: SELECT,
  });
  if (!batch.length) return null;

  for (const row of batch) {
    if (Date.now() > deadline) return { since: row.updatedAt.toISOString(), afterId: null };
    const price = row.priceMonthly;
    const candidates = await prisma.externalListing.findMany({
      where: {
        id: { not: row.id },
        cityId: row.cityId,
        availabilityStatus: { notIn: ["REMOVED"] },
        ...(price != null ? { OR: [{ priceMonthly: null }, { priceMonthly: { gte: price * 0.7, lte: price * 1.3 } }] } : {}),
        ...(row.type ? { OR: [{ type: null }, { type: row.type }] } : {}),
      },
      orderBy: { updatedAt: "desc" },
      take: 200,
      select: SELECT,
    });
    const a = toDedupe(row);
    for (const c of candidates) {
      stats.compared++;
      const { score, signals } = compare(a, toDedupe(c), priceTolerance);
      const confidence = confidenceOf(score, highConfidence, mediumConfidence);
      if (confidence === "LOW") continue;
      const [first, second] = row.id < c.id ? [row, c] : [c, row];
      const existing = await prisma.duplicateCandidate.findUnique({ where: { listingAId_listingBId: { listingAId: first.id, listingBId: second.id } } });
      if (existing && (existing.status === "CONFIRMED" || existing.status === "REJECTED")) continue; // an admin decided
      const status = confidence === "HIGH" ? "AUTO_LINKED" : "PENDING";
      await prisma.duplicateCandidate.upsert({
        where: { listingAId_listingBId: { listingAId: first.id, listingBId: second.id } },
        create: { listingAId: first.id, listingBId: second.id, score, confidence, signals: signals as unknown as Prisma.InputJsonValue, status },
        update: { score, confidence, signals: signals as unknown as Prisma.InputJsonValue, status },
      });
      if (confidence === "HIGH") {
        stats.high++;
        if (!row.propertyId || row.propertyId !== c.propertyId) {
          await link(first, second);
          stats.linked++;
        }
      } else stats.medium++;
    }
  }
  const last = batch[batch.length - 1];
  return batch.length < batchSize ? null : { since: last.updatedAt.toISOString(), afterId: last.id };
}
