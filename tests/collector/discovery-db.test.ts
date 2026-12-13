// Discovery agent against a throwaway database and a local fixture site.
// Needs DATABASE_URL pointing to a database whose name contains "test" (it is wiped):
//   DATABASE_URL=postgresql://…/shm_test NODE_ENV=test npm test

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";

const DB = process.env.DATABASE_URL ?? "";
const enabled = /test/i.test(new URL(DB || "postgresql://x/none").pathname) && process.env.NODE_ENV === "test";

process.env.COLLECTOR_TEST_ALLOW_HOSTS = "127.0.0.1";
process.env.COLLECTOR_DISABLE_PROXY = "1";

let base = "";
let price = 3000;
const requests: string[] = [];
// Fixed when the fixture starts: a real source gives the same date on every read.
const STARTED = Date.now();
const iso = (daysAgo: number) => new Date(STARTED - daysAgo * 86_400_000).toISOString();
const ld = (o: unknown) => `<html><head><script type="application/ld+json">${JSON.stringify(o)}</script></head><body>annonce</body></html>`;

const server = http.createServer((req, res) => {
  const path = req.url ?? "/";
  requests.push(path);
  const send = (status: number, body: string, type = "text/html; charset=utf-8") => {
    res.writeHead(status, { "content-type": type });
    res.end(body);
  };
  if (path === "/robots.txt") return send(200, `User-agent: *\nAllow: /\n\nSitemap: ${base}/sitemap.xml\n`, "text/plain");
  if (path === "/sitemap.xml") return send(200, `<?xml version="1.0"?><urlset><url><loc>${base}/annonces/1</loc></url><url><loc>${base}/annonces/2</loc></url></urlset>`, "application/xml");
  if (path === "/annonces/1") {
    return send(200, ld({
      "@type": "RealEstateListing", name: "Studio meublé Agdal près de la faculté des sciences", datePosted: iso(1), url: `${base}/annonces/1`,
      description: "Studio meublé de 28 m² à Agdal, à dix minutes de la faculté des sciences, internet et cuisine équipée.",
      offers: { "@type": "Offer", price, priceCurrency: "MAD", priceSpecification: { price, unitCode: "MON" } },
      about: { "@type": "Apartment", address: { addressLocality: "Rabat", addressNeighborhood: "Agdal" }, floorSize: { value: 28 } },
    }));
  }
  if (path === "/annonces/2") {
    return send(200, ld({
      "@type": "RealEstateListing", name: "Chambre en colocation pour étudiante à Fès", datePosted: iso(20),
      description: "Chambre dans un appartement partagé, quartier Atlas, proche de la faculté.",
      offers: { "@type": "Offer", price: 1500, priceCurrency: "MAD", priceSpecification: { unitText: "mois" } },
      about: { "@type": "Room", address: { addressLocality: "Fès" } },
    }));
  }
  send(404, "not found");
});

type Mods = {
  prisma: typeof import("../../src/lib/prisma")["prisma"];
  runner: typeof import("../../src/lib/collector/runner");
  sessions: typeof import("../../src/lib/collector/sessions");
  publication: typeof import("../../src/lib/collector/publication");
  queries: typeof import("../../src/lib/queries/externalListings");
  seed: typeof import("../../src/lib/collector/seed");
  rate: typeof import("../../src/lib/rate-limit");
};
let m: Mods;
let fixture = "";
let blockedSource = "";
let adminId = "";
let studentId = "";

before(async () => {
  if (!enabled) return;
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  m = {
    prisma: (await import("../../src/lib/prisma")).prisma,
    runner: await import("../../src/lib/collector/runner"),
    sessions: await import("../../src/lib/collector/sessions"),
    publication: await import("../../src/lib/collector/publication"),
    queries: await import("../../src/lib/queries/externalListings"),
    seed: await import("../../src/lib/collector/seed"),
    rate: await import("../../src/lib/rate-limit"),
  };
  const p = m.prisma;
  await p.$executeRawUnsafe(`TRUNCATE "CollectionLog","CollectionJob","CollectionSession","VerificationLog","DuplicateCandidate","ListingChange",
    "PublicationReview","ListingScreenshot","ExternalListingImage","MediaBlob","ExternalListing","Property","ResidenceSourceRef","Residence",
    "University","SourcePermission","HousingSource","CollectorSetting","FetchCache","RobotsCache","HostThrottle","RateLimitBucket",
    "AdminReview","Neighborhood","City","Region" CASCADE`);
  await p.user.deleteMany({ where: { email: { endsWith: "@discovery-test.invalid" } } });
  await m.seed.seedGeography();
  // Manual publication first; the last tests switch automatic publication on.
  await p.collectorSetting.create({ data: { key: "autoPublish", value: { enabled: false } } });
  adminId = (await p.user.create({ data: { email: "admin@discovery-test.invalid", name: "Admin test", role: "ADMIN" } })).id;
  studentId = (await p.user.create({ data: { email: "student@discovery-test.invalid", name: "Student test", role: "STUDENT" } })).id;
  fixture = (await p.housingSource.create({
    data: {
      key: "fixture-agence", name: "Agence fixture", category: "AGENCY", websiteUrl: `${base}/`, domain: "127.0.0.1",
      acquisitionMethod: "JSON_LD", adapterKey: "jsonld-sitemap", config: { include: "/annonces/" },
      permissionStatus: "GRANTED", permissionEvidence: "Accord de test", robotsStatus: "ALLOWED", termsStatus: "PERMITS",
      contentPolicy: "EXCERPT", imagePolicy: "NONE", complianceDecision: "APPROVED", isActive: true, minRequestIntervalMs: 0,
      // Even a source set to approve automatically must not publish anything.
      autoApprove: true,
    },
  })).id;
  blockedSource = (await p.housingSource.create({
    data: {
      key: "avito-test", name: "Avito test", category: "CLASSIFIEDS", websiteUrl: "https://www.avito.ma/", domain: "avito.ma",
      acquisitionMethod: "HTML", termsStatus: "PROHIBITS", complianceDecision: "BLOCKED", complianceReason: "Source interdite (test).", isActive: false,
    },
  })).id;
});

after(async () => {
  server.close();
  if (enabled) await m.prisma.$disconnect();
});

async function runSessionToEnd(sessionId: string) {
  for (let i = 0; i < 15; i++) {
    const s = await m.prisma.collectionSession.findUniqueOrThrow({ where: { id: sessionId } });
    if (s.status === "COMPLETED" || s.status === "CANCELLED") return s;
    await m.runner.runCollectorTick({ plan: false, budgetMs: 60_000, ownerPrefix: "test" });
  }
  return m.prisma.collectionSession.findUniqueOrThrow({ where: { id: sessionId } });
}

const publicCount = () => m.prisma.externalListing.count({ where: m.queries.publicExternalWhere({}) });

test("a session creates drafts and publishes nothing, even from a source set to approve automatically", { skip: !enabled }, async () => {
  const r = await m.sessions.startSession({ mode: "SOURCE", sourceId: fixture, trigger: "MANUAL", triggeredBy: "test" });
  assert.ok(r.ok && r.created);
  const s = await runSessionToEnd(r.session.id);
  assert.equal(s.status, "COMPLETED");
  const report = s.report as unknown as { newDrafts: number; urlsDiscovered: number; sourcesChecked: unknown[] };
  const drafts = await m.prisma.externalListing.findMany({ where: { firstSessionId: s.id } });
  assert.equal(report.newDrafts, 2);
  assert.equal(drafts.length, 2, "the report's count is the database's");
  assert.equal(report.urlsDiscovered, 2);
  assert.ok(drafts.every((d) => d.draftStatus === "PENDING_REVIEW" && d.reviewStatus === "PENDING"), drafts.map((d) => d.draftStatus).join());
  assert.equal(await publicCount(), 0, "no draft reaches the public pages");
  const jobs = await m.prisma.collectionJob.findMany({ where: { sessionId: s.id } });
  assert.deepEqual(jobs.map((j) => j.type).sort(), ["DEDUPE", "DISCOVER_LISTINGS"], "duplicates and assessment run once, after collection");
});

test("a session reports every source it could not use, and why", { skip: !enabled }, async () => {
  const r = await m.sessions.startSession({ mode: "LISTINGS", trigger: "MANUAL", triggeredBy: "test" });
  assert.ok(r.ok);
  const plan = r.session.plan as unknown as { notAccessible: { source: string; reason: string }[]; search: { configured: boolean } };
  assert.ok(plan.notAccessible.some((n) => n.source === "Avito test" && /interdite/.test(n.reason)));
  assert.equal(plan.search.configured, false);
  const s = await runSessionToEnd(r.session.id);
  assert.equal(s.status, "COMPLETED");
  assert.ok(!requests.some((p) => p.includes("avito")), "a blocked source is never contacted");
});

test("the database refuses publication without an administrator", { skip: !enabled }, async () => {
  const l = await m.prisma.externalListing.findFirstOrThrow({ where: { title: { contains: "Agdal" } } });
  await assert.rejects(m.prisma.externalListing.update({ where: { id: l.id }, data: { draftStatus: "PUBLISHED" } }), /Publication refused/);
  await assert.rejects(
    m.prisma.externalListing.update({ where: { id: l.id }, data: { draftStatus: "PUBLISHED", publicationMode: "FULL_LISTING", sitePublishedAt: new Date(), sitePublishedById: studentId } }),
    /not an administrator/,
  );
  await assert.rejects(m.publication.applyAdminAction({ listingId: l.id, reviewerId: studentId, action: "PUBLISH", mode: "FULL_LISTING", acknowledgeWarnings: true }));
  assert.equal(await publicCount(), 0);
});

test("an administrator publishes after the checks; only that advertisement becomes public", { skip: !enabled }, async () => {
  const l = await m.prisma.externalListing.findFirstOrThrow({ where: { title: { contains: "Agdal" } } });
  const withoutAck = await m.publication.applyAdminAction({ listingId: l.id, reviewerId: adminId, action: "PUBLISH", mode: "FULL_LISTING" });
  assert.equal(withoutAck.ok, false, "warnings (availability not verified yet) must be acknowledged");
  const ok = await m.publication.applyAdminAction({ listingId: l.id, reviewerId: adminId, action: "PUBLISH", mode: "FULL_LISTING", acknowledgeWarnings: true });
  assert.ok(ok.ok, ok.ok ? "" : ok.error);
  const after = await m.prisma.externalListing.findUniqueOrThrow({ where: { id: l.id } });
  assert.equal(after.draftStatus, "PUBLISHED");
  assert.equal(after.reviewStatus, "APPROVED", "kept in step by the database");
  assert.equal(after.sitePublishedById, adminId);
  assert.ok(after.publishedAt && after.sitePublishedAt && after.publishedAt.getTime() !== after.sitePublishedAt.getTime(), "the source's date is never replaced by ours");
  assert.equal(await m.prisma.publicationReview.count({ where: { listingId: l.id, action: "PUBLISH" } }), 1);
  assert.equal(await publicCount(), 1);
});

test("a source change becomes a change record, never a second draft; corrections survive", { skip: !enabled }, async () => {
  const l = await m.prisma.externalListing.findFirstOrThrow({ where: { title: { contains: "Agdal" } } });
  await m.prisma.externalListing.update({ where: { id: l.id }, data: { title: "Studio Agdal (titre corrigé)", adminOverrides: { title: "Studio Agdal (titre corrigé)" } } });
  price = 3400;
  const r = await m.sessions.startSession({ mode: "SOURCE", sourceId: fixture, trigger: "MANUAL", triggeredBy: "test" });
  assert.ok(r.ok);
  await runSessionToEnd(r.session.id);
  assert.equal(await m.prisma.externalListing.count({ where: { sourceId: fixture } }), 2, "no second draft");
  const after = await m.prisma.externalListing.findUniqueOrThrow({ where: { id: l.id } });
  assert.equal(after.title, "Studio Agdal (titre corrigé)", "the administrator's correction stands");
  assert.equal(after.priceMonthly, 3400);
  assert.equal(after.draftStatus, "PUBLISHED", "a decision stands");
  const changes = await m.prisma.listingChange.findMany({ where: { listingId: l.id } });
  assert.equal(changes.length, 1);
  assert.deepEqual((changes[0].changes as Record<string, unknown>).priceMonthly, { from: 3000, to: 3400 });
  assert.equal(changes[0].wasPublished, true);
  assert.ok(!("title" in (changes[0].changes as Record<string, unknown>)), "a corrected field is not reported as changed");
});

test("a paused session's jobs wait until it is resumed", { skip: !enabled }, async () => {
  const r = await m.sessions.startSession({ mode: "SOURCE", sourceId: fixture, trigger: "MANUAL", triggeredBy: "test" });
  assert.ok(r.ok && r.created);
  assert.ok(await m.sessions.pauseSession(r.session.id));
  const tick = await m.runner.runCollectorTick({ plan: false, budgetMs: 30_000, ownerPrefix: "test" });
  assert.equal(tick.jobs.length, 0);
  assert.ok(await m.sessions.resumeSession(r.session.id));
  const s = await runSessionToEnd(r.session.id);
  assert.equal(s.status, "COMPLETED");
});

test("an advertisement from a blocked site: discovery card only, with facts checked by an administrator", { skip: !enabled }, async () => {
  const city = await m.prisma.city.findUniqueOrThrow({ where: { name: "Rabat" } });
  const l = await m.prisma.externalListing.create({
    data: {
      sourceId: blockedSource, canonicalUrl: "https://www.avito.ma/fr/agdal/appartements/studio_99999999.htm", urlHash: "test-avito-1",
      title: "Studio meublé Agdal (Avito)", origin: "MANUAL", draftStatus: "PERMISSION_PENDING", cityId: city.id, regionId: city.regionId,
      priceMonthly: 2800, availabilityStatus: "UNKNOWN",
    },
  });
  const full = await m.publication.applyAdminAction({ listingId: l.id, reviewerId: adminId, action: "PUBLISH", mode: "FULL_LISTING", acknowledgeWarnings: true });
  assert.equal(full.ok, false);
  const unchecked = await m.publication.applyAdminAction({ listingId: l.id, reviewerId: adminId, action: "PUBLISH", mode: "DISCOVERY_CARD", acknowledgeWarnings: true });
  assert.equal(unchecked.ok, false, "facts must be confirmed first");
  await m.prisma.externalListing.update({ where: { id: l.id }, data: { adminOverrides: { factsCheckedAt: new Date().toISOString(), factsCheckedBy: adminId } } });
  const card = await m.publication.applyAdminAction({ listingId: l.id, reviewerId: adminId, action: "PUBLISH", mode: "DISCOVERY_CARD", acknowledgeWarnings: true });
  assert.ok(card.ok, card.ok ? "" : card.error);
  assert.equal(await publicCount(), 2, "a discovery card is public although its source is inactive");
  const un = await m.publication.applyAdminAction({ listingId: l.id, reviewerId: adminId, action: "UNPUBLISH" });
  assert.ok(un.ok);
  assert.equal(await publicCount(), 1);
});

test("marking a duplicate keeps both records, grouped", { skip: !enabled }, async () => {
  const [a, b] = await m.prisma.externalListing.findMany({ where: { sourceId: { in: [fixture, blockedSource] }, title: { contains: "Agdal" } }, orderBy: { createdAt: "asc" } });
  const r = await m.publication.applyAdminAction({ listingId: b.id, reviewerId: adminId, action: "MARK_DUPLICATE", duplicateOfId: a.id });
  assert.ok(r.ok, r.ok ? "" : r.error);
  const [a2, b2] = await Promise.all([a, b].map((x) => m.prisma.externalListing.findUniqueOrThrow({ where: { id: x.id } })));
  assert.equal(b2.draftStatus, "ARCHIVED");
  assert.ok(a2.propertyId && a2.propertyId === b2.propertyId);
});

test("automatic publication: what passes the checks goes online, decisions stand, duplicates are not shown twice", { skip: !enabled }, async () => {
  const p = m.prisma;
  const rabat = await p.city.findUniqueOrThrow({ where: { name: "Rabat" } });
  // Published, then taken off the site by an administrator (while publication was manual).
  const taken = await p.externalListing.create({
    data: {
      sourceId: blockedSource, canonicalUrl: "https://www.avito.ma/fr/agdal/appartements/studio_66666666.htm", urlHash: "test-avito-4",
      title: "Studio Agdal retiré par l'administrateur", origin: "MANUAL", draftStatus: "PERMISSION_PENDING", cityId: rabat.id, regionId: rabat.regionId,
      priceMonthly: 2500, availabilityStatus: "UNKNOWN", adminOverrides: { factsCheckedAt: new Date().toISOString() },
    },
  });
  assert.ok((await m.publication.applyAdminAction({ listingId: taken.id, reviewerId: adminId, action: "PUBLISH", mode: "DISCOVERY_CARD", acknowledgeWarnings: true })).ok);
  assert.ok((await m.publication.applyAdminAction({ listingId: taken.id, reviewerId: adminId, action: "UNPUBLISH" })).ok);
  const before = await publicCount();
  await p.collectorSetting.update({ where: { key: "autoPublish" }, data: { value: { enabled: true, byUserId: adminId } } });
  const lead = await p.externalListing.create({
    data: {
      sourceId: blockedSource, canonicalUrl: "https://www.avito.ma/fr/hay_riad/appartements/chambre_88888888.htm", urlHash: "test-avito-2",
      title: "Chambre pour étudiant à Hay Riad", origin: "SEARCH_LEAD", draftStatus: "DISCOVERED", cityId: rabat.id, regionId: rabat.regionId,
      priceMonthly: 1800, availabilityStatus: "UNKNOWN",
    },
  });
  const nowhere = await p.externalListing.create({
    data: { sourceId: blockedSource, canonicalUrl: "https://www.avito.ma/fr/x/appartements/studio_77777777.htm", urlHash: "test-avito-3", title: "Studio à louer, ville non indiquée", origin: "SEARCH_LEAD", draftStatus: "DISCOVERED", availabilityStatus: "UNKNOWN" },
  });
  const r = await m.publication.autoPublishDrafts();
  assert.ok(r.enabled);
  const [l2, n2, fes, card, dup] = await Promise.all([
    p.externalListing.findUniqueOrThrow({ where: { id: lead.id } }),
    p.externalListing.findUniqueOrThrow({ where: { id: nowhere.id } }),
    p.externalListing.findFirstOrThrow({ where: { title: { contains: "Fès" } } }),
    p.externalListing.findUniqueOrThrow({ where: { id: taken.id } }),
    p.externalListing.findFirstOrThrow({ where: { draftStatus: "ARCHIVED" } }),
  ]);
  assert.equal(l2.draftStatus, "PUBLISHED");
  assert.equal(l2.publicationMode, "DISCOVERY_CARD", "a blocked source's advertisement is only ever a link card");
  assert.equal(l2.sitePublishedById, adminId, "recorded under the administrator who switched it on");
  assert.equal(fes.draftStatus, "PUBLISHED");
  assert.equal(fes.publicationMode, "FULL_LISTING", "an approved source's advertisement is published in full");
  assert.equal(n2.draftStatus, "DISCOVERED", "no city: it stays a draft");
  assert.equal(card.draftStatus, "APPROVED", "an advertisement an administrator took off the site is not put back");
  assert.equal(dup.draftStatus, "ARCHIVED", "an archived duplicate stays archived");
  assert.equal(await publicCount(), before + 2);
  assert.equal(await p.publicationReview.count({ where: { action: "AUTO_PUBLISH" } }), 2);
  // Switching it off: nothing more is published.
  await p.collectorSetting.update({ where: { key: "autoPublish" }, data: { value: { enabled: false } } });
  assert.equal((await m.publication.autoPublishDrafts()).published, 0);
});

test("rate limit counts per key and window", { skip: !enabled }, async () => {
  assert.equal(await m.rate.consumeRateLimit("t:1", 2, 60_000), true);
  assert.equal(await m.rate.consumeRateLimit("t:1", 2, 60_000), true);
  assert.equal(await m.rate.consumeRateLimit("t:1", 2, 60_000), false);
  assert.equal(await m.rate.consumeRateLimit("t:2", 2, 60_000), true);
});
