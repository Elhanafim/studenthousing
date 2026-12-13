// End-to-end run of the engine against a local fixture site and a throwaway database.
// Needs DATABASE_URL pointing to a database whose name contains "test" (it is wiped).
//   DATABASE_URL=postgresql://…/shm_test NODE_ENV=test npm test

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";

const DB = process.env.DATABASE_URL ?? "";
const enabled = /test/i.test(new URL(DB || "postgresql://x/none").pathname) && process.env.NODE_ENV === "test";

process.env.COLLECTOR_TEST_ALLOW_HOSTS = "127.0.0.1";
process.env.COLLECTOR_DISABLE_PROXY = "1";

const requests: { path: string; ua: string }[] = [];
let gone = false;
let base = "";
const iso = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString();

function ld(obj: unknown) {
  return `<html><head><script type="application/ld+json">${JSON.stringify(obj)}</script></head><body>annonce</body></html>`;
}

const server = http.createServer((req, res) => {
  const path = req.url ?? "/";
  requests.push({ path, ua: String(req.headers["user-agent"] ?? "") });
  const send = (status: number, body: string, type = "text/html; charset=utf-8") => {
    res.writeHead(status, { "content-type": type });
    res.end(body);
  };
  if (path === "/robots.txt") return send(200, `User-agent: *\nDisallow: /prive\n\nSitemap: ${base}/sitemap.xml\n`, "text/plain");
  if (path === "/sitemap.xml") {
    const urls = ["/annonces/1", "/annonces/2", "/annonces/3", "/prive/4"].map((p, i) => `<url><loc>${base}${p}</loc><lastmod>2026-12-0${i + 1}</lastmod></url>`).join("");
    return send(200, `<?xml version="1.0"?><urlset>${urls}</urlset>`, "application/xml");
  }
  if (path === "/annonces/1") {
    if (gone) return send(404, "introuvable");
    return send(200, ld({
      "@type": "RealEstateListing", name: "Studio meublé à Agdal près de la faculté", datePosted: iso(2), url: `${base}/annonces/1`,
      description: "Studio meublé de 30 m² à Agdal, proche de la faculté des sciences, wifi et cuisine équipée. Contact : 06 12 34 56 78",
      offers: { "@type": "Offer", price: 3000, priceCurrency: "MAD", priceSpecification: { price: 3000, unitCode: "MON" } },
      about: { "@type": "Apartment", address: { addressLocality: "Rabat", addressNeighborhood: "Agdal" }, floorSize: { value: 30 } },
      image: [`${base}/img/1.jpg`],
    }));
  }
  if (path === "/annonces/2") {
    return send(200, ld({
      "@type": "RealEstateListing", name: "Chambre pour étudiante en colocation", datePosted: iso(40),
      description: "Chambre dans un appartement partagé à Fès, quartier Atlas.",
      offers: { "@type": "Offer", price: "1 400", priceCurrency: "MAD", priceSpecification: { unitText: "mois" } },
      about: { "@type": "Room", address: { addressLocality: "Fès" } },
    }));
  }
  if (path === "/annonces/3") return send(200, "<html><body>Pas de données structurées</body></html>");
  if (path === "/feed.xml") {
    return send(200, `<rss><channel><item><title>Studio meublé Agdal proche faculté 3 000 DH/mois</title><link>${base}/rss/1</link><guid>r1</guid>
      <pubDate>${new Date(Date.now() - 86_400_000).toUTCString()}</pubDate>
      <description>Studio meublé de 30 m² à Agdal Rabat, proche de la faculté des sciences, wifi et cuisine équipée.</description></item></channel></rss>`, "application/rss+xml");
  }
  if (path === "/rss/1") return send(200, "<html><body><h1>Studio Agdal</h1><p>Ce logement est déjà loué.</p></body></html>");
  if (path === "/sitemap-coupure.xml") return send(200, `<?xml version="1.0"?><urlset><url><loc>${base}/coupure/1</loc></url></urlset>`, "application/xml");
  if (path === "/coupure/1") return void req.socket.destroy();
  send(404, "not found");
});

type Mods = {
  prisma: typeof import("../../src/lib/prisma")["prisma"];
  runner: typeof import("../../src/lib/collector/runner");
  queue: typeof import("../../src/lib/collector/queue");
  seed: typeof import("../../src/lib/collector/seed");
  settings: typeof import("../../src/lib/collector/settings");
};
let m: Mods;
let sourceA = "";
let sourceB = "";

before(async () => {
  if (!enabled) return;
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  m = {
    prisma: (await import("../../src/lib/prisma")).prisma,
    runner: await import("../../src/lib/collector/runner"),
    queue: await import("../../src/lib/collector/queue"),
    seed: await import("../../src/lib/collector/seed"),
    settings: await import("../../src/lib/collector/settings"),
  };
  const p = m.prisma;
  await p.$executeRawUnsafe(`TRUNCATE "CollectionLog","CollectionJob","VerificationLog","DuplicateCandidate","ExternalListingImage","ExternalListing","Property",
    "ResidenceSourceRef","ResidencePrice","ResidenceAvailability","ResidenceRoomType","Residence","University","SourcePermission","HousingSource",
    "CollectorSetting","FetchCache","RobotsCache","HostThrottle","Neighborhood","City","Region" CASCADE`);
  await m.seed.seedGeography();
  const common = {
    category: "AGENCY" as const, websiteUrl: `${base}/`, domain: "127.0.0.1", permissionStatus: "GRANTED" as const,
    permissionEvidence: "Accord de test", robotsStatus: "ALLOWED" as const, termsStatus: "PERMITS" as const,
    contentPolicy: "EXCERPT" as const, imagePolicy: "HOTLINK" as const, complianceDecision: "APPROVED" as const, isActive: true,
    minRequestIntervalMs: 0,
  };
  sourceA = (await p.housingSource.create({ data: { ...common, key: "fixture-a", name: "Agence A", acquisitionMethod: "JSON_LD", adapterKey: "jsonld-sitemap", config: { include: "/(annonces|prive)/" } } })).id;
  sourceB = (await p.housingSource.create({ data: { ...common, key: "fixture-b", name: "Agence B", acquisitionMethod: "RSS", adapterKey: "rss-feed", config: { feeds: [`${base}/feed.xml`] } } })).id;
});

after(async () => {
  server.close();
  if (enabled) await m.prisma.$disconnect();
});

async function runJob(type: Parameters<Mods["queue"]["enqueueJob"]>[0]["type"], sourceId: string | null, scope?: Record<string, unknown>) {
  const { job } = await m.queue.enqueueJob({ type, sourceId, scope, triggeredBy: "test", priority: 100 });
  const summary = await m.runner.runCollectorTick({ plan: false, jobId: job.id, budgetMs: 120_000 });
  return { job: await m.prisma.collectionJob.findUniqueOrThrow({ where: { id: job.id } }), summary };
}

test("discovery from a sitemap with schema.org pages: robots.txt respected, fields normalised", { skip: !enabled }, async () => {
  const { job } = await runJob("DISCOVER_LISTINGS", sourceA);
  assert.equal(job.status, "SUCCEEDED", job.lastError ?? "");
  assert.ok(!requests.some((r) => r.path.startsWith("/prive")), "a path disallowed by robots.txt is never requested");
  assert.ok(requests.every((r) => r.ua.startsWith("BaytTalibCollector/1.0")), "every request identifies the crawler");

  const rows = await m.prisma.externalListing.findMany({ where: { sourceId: sourceA }, include: { city: true, images: true }, orderBy: { priceMonthly: "desc" } });
  assert.equal(rows.length, 2, "the page without structured data is not turned into a listing");
  const [studio, room] = rows;
  assert.equal(studio.city?.name, "Rabat");
  assert.equal(studio.priceMonthly, 3000);
  assert.equal(studio.type, "STUDIO");
  assert.equal(studio.freshness, "D3");
  assert.equal(studio.publishedAtSource, "JSON_LD.datePosted");
  assert.equal(studio.reviewStatus, "PENDING", "no auto-approval for this source");
  assert.equal(studio.availabilityStatus, "PENDING_VERIFICATION");
  assert.equal(studio.contactPhone, null, "a private landlord's number is never stored");
  assert.ok(!studio.description?.includes("12 34"), "contacts redacted from the excerpt");
  assert.ok((studio.description?.length ?? 0) <= 281, "excerpt only");
  assert.equal(studio.images.length, 1);
  assert.equal(room.city?.name, "Fès");
  assert.equal(room.priceMonthly, 1400);
  assert.equal(room.isColocation, true);
  assert.equal(room.freshness, "OLDER");
});

test("a second run changes nothing and keeps every record", { skip: !enabled }, async () => {
  const before = await m.prisma.externalListing.count();
  const { job } = await runJob("DISCOVER_LISTINGS", sourceA);
  assert.equal(job.status, "SUCCEEDED");
  const stats = job.stats as Record<string, number>;
  assert.equal(stats.created, 0);
  assert.equal(await m.prisma.externalListing.count(), before);
});

test("cross-source duplicate detected, both records kept", { skip: !enabled }, async () => {
  const { job } = await runJob("DISCOVER_LISTINGS", sourceB);
  assert.equal(job.status, "SUCCEEDED", job.lastError ?? "");
  const rss = await m.prisma.externalListing.findFirstOrThrow({ where: { sourceId: sourceB } });
  assert.equal(rss.publishedAtSource, "FEED.pubDate");
  assert.equal(rss.priceMonthly, 3000);
  const dedupe = await m.prisma.collectionJob.findFirst({ where: { type: "DEDUPE" } });
  assert.ok(dedupe, "a DEDUPE job is queued after new listings");
  const d = await runJob("DEDUPE", null);
  assert.equal(d.job.status, "SUCCEEDED", d.job.lastError ?? "");
  const pairs = await m.prisma.duplicateCandidate.findMany();
  assert.equal(pairs.length, 1, JSON.stringify(d.job.stats));
  assert.equal(pairs[0].confidence, "MEDIUM", "no shared photo or contact: an admin decides");
  assert.equal(pairs[0].status, "PENDING");
  assert.equal(await m.prisma.externalListing.count({ where: { id: { in: [pairs[0].listingAId, pairs[0].listingBId] } } }), 2);
});

test("verification: explicit 'déjà loué' → unavailable; one 404 changes nothing", { skip: !enabled }, async () => {
  const rss = await m.prisma.externalListing.findFirstOrThrow({ where: { sourceId: sourceB } });
  const vb = await runJob("VERIFY_LISTINGS", sourceB);
  assert.equal(vb.job.status, "SUCCEEDED", vb.job.lastError ?? "");
  const after1 = await m.prisma.externalListing.findUniqueOrThrow({ where: { id: rss.id } });
  assert.equal(after1.availabilityStatus, "UNAVAILABLE");

  gone = true;
  const va = await runJob("VERIFY_LISTINGS", sourceA);
  assert.equal(va.job.status, "SUCCEEDED", va.job.lastError ?? "");
  const studio = await m.prisma.externalListing.findFirstOrThrow({ where: { sourceId: sourceA, priceMonthly: 3000 } });
  assert.equal(studio.consecutiveGoneChecks, 1);
  assert.notEqual(studio.availabilityStatus, "REMOVED");
  assert.equal(await m.prisma.verificationLog.count({ where: { listingId: studio.id, outcome: "GONE" } }), 1);
  gone = false;
});

test("queue: no duplicate jobs, SKIP LOCKED claims, expired leases reclaimed", { skip: !enabled }, async () => {
  const a = await m.queue.enqueueJob({ type: "RERANK", triggeredBy: "test" });
  const b = await m.queue.enqueueJob({ type: "RERANK", triggeredBy: "test" });
  assert.equal(a.job.id, b.job.id);
  assert.equal(b.created, false);
  const [c1, c2] = await Promise.all([m.queue.claimNextJob("w1", { jobId: a.job.id }), m.queue.claimNextJob("w2", { jobId: a.job.id })]);
  assert.equal([c1, c2].filter(Boolean).length, 1, "only one worker gets the job");
  await m.prisma.collectionJob.update({ where: { id: a.job.id }, data: { leaseExpiresAt: new Date(Date.now() - 1000) } });
  assert.equal(await m.queue.reclaimExpiredLeases(), 1);
  const j = await m.prisma.collectionJob.findUniqueOrThrow({ where: { id: a.job.id } });
  assert.equal(j.status, "QUEUED");
  assert.equal(j.attempts, 1);
  await m.queue.cancelJob(a.job.id);
});

test("queue: failures separated by progress do not use up the attempts; failures without progress do", { skip: !enabled }, async () => {
  const q = m.queue;
  const ready = (id: string) => m.prisma.collectionJob.update({ where: { id }, data: { runAfter: new Date() } });
  const { job } = await q.enqueueJob({ type: "REVIEW_STALE", triggeredBy: "test", maxAttempts: 2 });

  let j = await q.claimNextJob("w", { jobId: job.id });
  assert.ok(j);
  assert.equal(await q.failJob(j, "w", "panne 1", true), "RETRY");
  await ready(job.id);
  j = await q.claimNextJob("w", { jobId: job.id });
  assert.ok(j);
  await q.checkpoint(job.id, "w", { cursor: { tile: 3 }, done: 3 });
  assert.equal(await q.failJob(j, "w", "panne 2", true), "RETRY", "progress was made since the first failure");
  let row = await m.prisma.collectionJob.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(row.attempts, 1);
  assert.deepEqual(row.cursor, { tile: 3 }, "the cursor is kept for the retry");

  await ready(job.id);
  j = await q.claimNextJob("w", { jobId: job.id });
  assert.ok(j);
  await q.checkpoint(job.id, "w", { cursor: { tile: 3 }, done: 3 });
  assert.equal(await q.failJob(j, "w", "panne 3", true), "FAILED", "no progress since the last failure");
  row = await m.prisma.collectionJob.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(row.status, "FAILED");
});

test("runner: a checkpoint held back by the write throttle is saved before a failure", { skip: !enabled }, async () => {
  const { HANDLERS } = await import("../../src/lib/collector/handlers");
  const original = HANDLERS.REVIEW_STALE;
  // Two pieces of work finish in quick succession, then the next one fails: the retry must
  // start after the second, not repeat it.
  HANDLERS.REVIEW_STALE = async (ctx) => {
    await ctx.checkpoint({ cursor: { tile: 1 }, done: 1, total: 3 });
    await ctx.checkpoint({ cursor: { tile: 2 }, done: 2, total: 3 });
    throw new Error("panne réseau");
  };
  try {
    const { job } = await m.queue.enqueueJob({ type: "REVIEW_STALE", triggeredBy: "test", maxAttempts: 3 });
    const s = await m.runner.runCollectorTick({ plan: false, budgetMs: 30_000, jobId: job.id });
    assert.equal(s.jobs[0]?.outcome, "RETRY");
    const row = await m.prisma.collectionJob.findUniqueOrThrow({ where: { id: job.id } });
    assert.deepEqual(row.cursor, { tile: 2 });
    assert.equal(row.progressDone, 2);
    await m.queue.cancelJob(job.id);
  } finally {
    HANDLERS.REVIEW_STALE = original;
  }
});

test("discovery: the requests of a failed run are still counted", { skip: !enabled }, async () => {
  const source = await m.prisma.housingSource.create({
    data: {
      key: "fixture-coupure", name: "Agence C", category: "AGENCY", websiteUrl: `${base}/`, domain: "127.0.0.1",
      permissionStatus: "GRANTED", permissionEvidence: "Accord de test", robotsStatus: "ALLOWED", termsStatus: "PERMITS",
      contentPolicy: "EXCERPT", imagePolicy: "HOTLINK", complianceDecision: "APPROVED", isActive: true, minRequestIntervalMs: 0,
      acquisitionMethod: "JSON_LD", adapterKey: "jsonld-sitemap", config: { include: "/coupure/", sitemaps: [`${base}/sitemap-coupure.xml`] },
    },
  });
  const hits = () => requests.filter((r) => r.path === "/sitemap-coupure.xml" || r.path.startsWith("/coupure/")).length;
  const before = hits();
  const { job } = await m.queue.enqueueJob({ type: "DISCOVER_LISTINGS", sourceId: source.id, triggeredBy: "test" });
  const s = await m.runner.runCollectorTick({ plan: false, budgetMs: 30_000, jobId: job.id });
  assert.equal(s.jobs[0]?.outcome, "RETRY", "the connection was cut: the run fails and will be retried");
  const row = await m.prisma.collectionJob.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(hits() - before, 2, "the sitemap, then the page whose connection was cut");
  assert.equal((row.stats as { requests?: number }).requests, 2, "both requests are in the job's count");
  await m.queue.cancelJob(job.id);
  await m.prisma.housingSource.update({ where: { id: source.id }, data: { isActive: false, complianceDecision: "BLOCKED" } });
});

test("pause stops collection jobs", { skip: !enabled }, async () => {
  await m.settings.setPaused(true, null);
  const { job } = await m.queue.enqueueJob({ type: "DISCOVER_LISTINGS", sourceId: sourceA, triggeredBy: "test" });
  const s = await m.runner.runCollectorTick({ plan: false, budgetMs: 30_000 });
  assert.equal(s.paused, true);
  assert.equal(s.jobs.length, 0);
  await m.queue.cancelJob(job.id);
  await m.settings.setPaused(false, null);
});

test("compliance: a source whose review no longer allows collection is deactivated at run time", { skip: !enabled }, async () => {
  // (Terms that forbid scraping do not block a source with a written agreement: robots.txt still does.)
  await m.prisma.housingSource.update({ where: { id: sourceA }, data: { robotsStatus: "DISALLOWED" } });
  const count = requests.length;
  const { job } = await runJob("DISCOVER_LISTINGS", sourceA);
  assert.equal(job.status, "FAILED");
  assert.match(job.lastError ?? "", /désactivée/);
  assert.equal(requests.length, count, "no request was made");
  const s = await m.prisma.housingSource.findUniqueOrThrow({ where: { id: sourceA } });
  assert.equal(s.isActive, false);
  assert.equal(s.complianceDecision, "BLOCKED");
  await assert.rejects(m.prisma.housingSource.update({ where: { id: sourceA }, data: { isActive: true } }), "the database refuses an active source that is not approved");
});

test("retention: old logs and caches are pruned; status changes and listings are kept", { skip: !enabled }, async () => {
  const p = m.prisma;
  const { pruneOldRecords } = await import("../../src/lib/collector/handlers/maintenance");
  const now = new Date();
  const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);
  const listing = await p.externalListing.findFirstOrThrow({ select: { id: true } });
  const listingsBefore = await p.externalListing.count();

  await p.collectionLog.createMany({
    data: [
      { level: "INFO", message: "retention:info-old", createdAt: ago(100) },
      { level: "INFO", message: "retention:info-recent", createdAt: ago(10) },
      { level: "ERROR", message: "retention:error-100", createdAt: ago(100) },
      { level: "ERROR", message: "retention:error-400", createdAt: ago(400) },
    ],
  });
  await p.verificationLog.createMany({
    data: [
      { listingId: listing.id, outcome: "OK", previousStatus: "AVAILABLE", newStatus: "AVAILABLE", reason: "retention:same-old", checkedAt: ago(200) },
      { listingId: listing.id, outcome: "GONE", previousStatus: "AVAILABLE", newStatus: "REMOVED", reason: "retention:change-old", checkedAt: ago(200) },
      { listingId: listing.id, outcome: "OK", previousStatus: "AVAILABLE", newStatus: "AVAILABLE", reason: "retention:same-recent", checkedAt: ago(10) },
    ],
  });
  await p.fetchCache.createMany({
    data: [
      { urlHash: "retention-old", url: "https://example.test/old", status: 200, fetchedAt: ago(100) },
      { urlHash: "retention-recent", url: "https://example.test/new", status: 200, fetchedAt: ago(5) },
    ],
  });
  await p.robotsCache.create({ data: { origin: "https://retention.test", status: 200, fetchedAt: ago(45), expiresAt: ago(44) } });

  const stats = await pruneOldRecords(now);

  const logs = (await p.collectionLog.findMany({ where: { message: { startsWith: "retention:" } } })).map((l) => l.message).sort();
  assert.deepEqual(logs, ["retention:error-100", "retention:info-recent"]);
  const checks = (await p.verificationLog.findMany({ where: { reason: { startsWith: "retention:" } } })).map((v) => v.reason).sort();
  assert.deepEqual(checks, ["retention:change-old", "retention:same-recent"], "a check that changed a status is never pruned");
  assert.equal(await p.fetchCache.count({ where: { urlHash: { startsWith: "retention-" } } }), 1);
  assert.equal(await p.robotsCache.count({ where: { origin: "https://retention.test" } }), 0);
  assert.equal(await p.externalListing.count(), listingsBefore, "no listing is ever deleted");
  assert.ok(stats.logs >= 2 && stats.verificationChecks >= 1 && stats.fetchCache >= 1 && stats.robotsCache >= 1);
});
