import { test } from "node:test";
import assert from "node:assert/strict";
import type { HousingSource } from "@prisma/client";
import { evaluateCompliance, prohibitedReason, PROHIBITED_DOMAINS } from "../../src/lib/collector/compliance";
import { adapterExists, getAdapter } from "../../src/lib/collector/adapters";
import { SOURCE_SEEDS } from "../../src/lib/collector/sources-registry";
import { freshnessBucket, freshnessReason } from "../../src/lib/collector/freshness";
import { computeRank } from "../../src/lib/collector/ranking";
import { applyVerification, detectMarkers, type VerifyState } from "../../src/lib/collector/verification";
import { compare, simhash, hamming, confidenceOf, type DedupeRow } from "../../src/lib/collector/dedupe/similarity";
import { backoffMs } from "../../src/lib/collector/queue";

const base = {
  domain: "residence-exemple.ma",
  websiteUrl: "https://residence-exemple.ma/",
  category: "RESIDENCE_OPERATOR",
  acquisitionMethod: "HTML",
  adapterKey: "residence-website",
  permissionStatus: "NOT_REQUIRED",
  permissionEvidence: null,
  robotsStatus: "ALLOWED",
  termsStatus: "SILENT",
  contentPolicy: "FACTS_ONLY",
  imagePolicy: "NONE",
} as Pick<HousingSource, "domain" | "websiteUrl" | "category" | "acquisitionMethod" | "adapterKey" | "permissionStatus" | "permissionEvidence" | "robotsStatus" | "termsStatus" | "contentPolicy" | "imagePolicy">;

test("compliance: an official residence site with a complete review is approved", () => {
  assert.equal(evaluateCompliance(base, adapterExists).decision, "APPROVED");
});

test("compliance: prohibited platforms are blocked whatever their record says", () => {
  for (const domain of Object.keys(PROHIBITED_DOMAINS)) {
    const r = evaluateCompliance({ ...base, domain, websiteUrl: `https://www.${domain}/`, permissionStatus: "GRANTED", permissionEvidence: "x", termsStatus: "PERMITS" }, adapterExists);
    assert.equal(r.decision, "BLOCKED", domain);
  }
  assert.ok(prohibitedReason("https://www.avito.ma/fr/maroc/appartements"));
  assert.ok(prohibitedReason("m.facebook.com"));
  assert.equal(prohibitedReason("notavito.ma"), null);
});

test("compliance: robots.txt, terms and permission gaps keep a source out", () => {
  assert.equal(evaluateCompliance({ ...base, robotsStatus: "DISALLOWED" }, adapterExists).decision, "BLOCKED");
  assert.equal(evaluateCompliance({ ...base, termsStatus: "PROHIBITS" }, adapterExists).decision, "BLOCKED");
  assert.equal(evaluateCompliance({ ...base, termsStatus: "NOT_REVIEWED" }, adapterExists).decision, "PENDING_REVIEW");
  assert.equal(evaluateCompliance({ ...base, robotsStatus: "UNKNOWN" }, adapterExists).decision, "PENDING_REVIEW");
  assert.equal(evaluateCompliance({ ...base, permissionStatus: "GRANTED" }, adapterExists).decision, "PENDING_REVIEW", "granted without evidence");
  assert.equal(evaluateCompliance({ ...base, imagePolicy: "STORE" }, adapterExists).decision, "PENDING_REVIEW");
  assert.equal(evaluateCompliance({ ...base, category: "MARKETPLACE" }, adapterExists).decision, "PENDING_REVIEW", "« not required » only for an official site");
  assert.equal(evaluateCompliance({ ...base, adapterKey: "nope" }, adapterExists).decision, "PENDING_REVIEW");
  assert.equal(evaluateCompliance({ ...base, acquisitionMethod: "MANUAL" }, adapterExists).decision, "BLOCKED");
  // A documented API is not governed by robots.txt
  assert.equal(evaluateCompliance({ ...base, acquisitionMethod: "OPEN_DATA_API", permissionStatus: "OPEN_LICENSE", category: "OPEN_DATA", robotsStatus: "NOT_APPLICABLE", termsStatus: "PERMITS" }, adapterExists).decision, "APPROVED");
});

test("registry: approved sources are open data or official sites read for facts only; prohibited ones are blocked", () => {
  const approved: string[] = [];
  for (const s of SOURCE_SEEDS) {
    const d = evaluateCompliance(
      {
        domain: s.domain, websiteUrl: s.websiteUrl, category: s.category, acquisitionMethod: s.acquisitionMethod,
        adapterKey: s.adapterKey ?? null, permissionStatus: s.permissionStatus ?? "UNKNOWN", permissionEvidence: s.permissionEvidence ?? null,
        robotsStatus: s.robotsStatus ?? "UNKNOWN", termsStatus: s.termsStatus ?? "NOT_REVIEWED",
        contentPolicy: s.contentPolicy ?? "LINK_ONLY", imagePolicy: s.imagePolicy ?? "NONE",
      },
      adapterExists,
    ).decision;
    if (d === "APPROVED") {
      approved.push(s.key);
      if (s.category === "OPEN_DATA") assert.equal(s.permissionStatus, "OPEN_LICENSE", s.key);
      else {
        assert.ok(["RESIDENCE_OPERATOR", "UNIVERSITY", "PUBLIC_INSTITUTION"].includes(s.category), s.key);
        assert.equal(s.permissionStatus, "NOT_REQUIRED", s.key);
        assert.equal(s.contentPolicy, "FACTS_ONLY", s.key);
        assert.equal(s.imagePolicy, "NONE", s.key);
        assert.ok(s.robotsNotes && s.termsNotes && s.reviewedOn, `${s.key}: the review is recorded`);
      }
      const schema = getAdapter(s.adapterKey)?.configSchema;
      if (schema) assert.ok(schema.safeParse(s.config ?? {}).success, `${s.key}: configuration`);
    }
    if (prohibitedReason(s.domain)) assert.equal(d, "BLOCKED", s.key);
  }
  assert.deepEqual(approved.sort(), ["aui-housing", "bayt-al-maarifa", "onousc", "openstreetmap", "wikidata"]);
  assert.equal(new Set(SOURCE_SEEDS.map((s) => s.key)).size, SOURCE_SEEDS.length, "unique keys");
});

test("freshness buckets come from the publication date, never the crawl date", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  const ago = (h: number) => new Date(now.getTime() - h * 3_600_000);
  assert.equal(freshnessBucket(ago(5), now), "H24");
  assert.equal(freshnessBucket(ago(48), now), "D3");
  assert.equal(freshnessBucket(ago(24 * 6), now), "D7");
  assert.equal(freshnessBucket(ago(24 * 14), now), "D15");
  assert.equal(freshnessBucket(ago(24 * 29), now), "D30");
  assert.equal(freshnessBucket(ago(24 * 40), now), "OLDER");
  assert.equal(freshnessBucket(null, now), "UNKNOWN");
  const why = freshnessReason({ publishedAt: null, publishedAtSource: null, publishedAtPrecision: null, firstSeenAt: now, sourceName: "Exemple" });
  assert.match(why, /n'indique pas de date/);
});

test("ranking: capped components; photos and text cannot dominate", () => {
  const common = { availability: "PROBABLY_AVAILABLE", sourceTrust: 60, adminApproved: false, completeness: 60, studentRelevance: 50, geoPrecision: "CITY" } as const;
  const fresh = computeRank({ ...common, freshness: "H24", workingImages: 0 });
  const oldManyPhotos = computeRank({ ...common, freshness: "OLDER", workingImages: 40, completeness: 100 });
  assert.ok(fresh.score > oldManyPhotos.score, `${fresh.score} > ${oldManyPhotos.score}`);
  assert.equal(computeRank({ ...common, freshness: "H24", workingImages: 400 }).reasons.find((r) => r.key === "images")?.points, 5);
  const max = computeRank({ freshness: "H24", availability: "AVAILABLE", sourceTrust: 100, adminApproved: true, completeness: 100, studentRelevance: 100, workingImages: 5, geoPrecision: "EXACT" });
  assert.equal(max.score, 100);
  for (const r of max.reasons) assert.ok(r.points <= r.max);
});

test("verification: one 404 never removes; three over 48 h do", () => {
  const t0 = new Date("2026-12-01T10:00:00Z");
  let s: VerifyState = { availabilityStatus: "PROBABLY_AVAILABLE", consecutiveGoneChecks: 0, goneSince: null, consecutiveErrorChecks: 0 };
  const gone = { outcome: "GONE" as const, reason: "HTTP 404" };
  const a = applyVerification(s, gone, t0, 2880);
  assert.equal(a.availabilityStatus, "PROBABLY_AVAILABLE");
  const b = applyVerification(a, gone, new Date(t0.getTime() + 24 * 3_600_000), 2880);
  assert.equal(b.availabilityStatus, "PROBABLY_AVAILABLE");
  const c = applyVerification(b, gone, new Date(t0.getTime() + 47 * 3_600_000), 2880);
  assert.equal(c.availabilityStatus, "PROBABLY_AVAILABLE", "three checks but under 48 h");
  const d = applyVerification(c, gone, new Date(t0.getTime() + 49 * 3_600_000), 2880);
  assert.equal(d.availabilityStatus, "REMOVED");
  assert.equal(d.changed, true);
  // The page coming back resets the count
  s = { ...b };
  const back = applyVerification(s, { outcome: "OK", reason: "page en ligne" }, t0, 2880);
  assert.equal(back.consecutiveGoneChecks, 0);
});

test("verification: errors never change the status until many in a row", () => {
  let s: VerifyState = { availabilityStatus: "AVAILABLE", consecutiveGoneChecks: 0, goneSince: null, consecutiveErrorChecks: 0 };
  for (let i = 1; i <= 5; i++) {
    s = applyVerification(s, { outcome: "ERROR", reason: "TIMEOUT" }, new Date(), 2880);
    assert.equal(s.availabilityStatus, "AVAILABLE");
  }
  s = applyVerification(s, { outcome: "ERROR", reason: "TIMEOUT" }, new Date(), 2880);
  assert.equal(s.availabilityStatus, "UNKNOWN");
  const r = applyVerification(s, { outcome: "ROBOTS_BLOCKED", reason: "robots" }, new Date(), 2880);
  assert.equal(r.availabilityStatus, "UNKNOWN");
});

test("verification: rented and expired markers", () => {
  assert.equal(detectMarkers("<h1>Studio Agdal</h1><p>Ce logement est déjà loué.</p>")?.outcome, "RENTED");
  assert.equal(detectMarkers("<div>Cette annonce a été supprimée</div>")?.outcome, "EXPIRED");
  assert.equal(detectMarkers("<p>Studio disponible, proche de la faculté</p>"), null);
  assert.equal(detectMarkers("<p>تم الكراء</p>")?.outcome, "RENTED");
});

const row = (o: Partial<DedupeRow>): DedupeRow => ({
  id: "a", sourceId: "s1", sourceListingId: null, cityId: "rabat", title: "", description: null, fingerprint: null, priceMonthly: null, type: null,
  bedrooms: null, sizeM2: null, neighborhoodName: null, lat: null, lng: null, geoPrecision: null, contactHash: null, imageSha: [], imageDhash: [], ...o,
});

test("dedupe: the same flat on two sites is a high-confidence pair", () => {
  const text = "Studio meublé à Agdal, proche de la faculté des sciences, cuisine équipée, wifi, calme et lumineux";
  const a = row({ id: "a", sourceId: "s1", title: "Studio meublé Agdal près fac", fingerprint: simhash(text), priceMonthly: 3000, type: "STUDIO", neighborhoodName: "Agdal", contactHash: "h1" });
  const b = row({ id: "b", sourceId: "s2", title: "Studio meublé Agdal près de la fac", fingerprint: simhash(text + " !"), priceMonthly: 3100, type: "STUDIO", neighborhoodName: "agdal", contactHash: "h1" });
  const r = compare(a, b);
  assert.equal(confidenceOf(r.score, 0.85, 0.6), "HIGH", JSON.stringify(r));
});

test("dedupe: different cities never match; different prices and types push apart", () => {
  const a = row({ id: "a", title: "Studio meublé", priceMonthly: 3000, type: "STUDIO", contactHash: "h" });
  assert.equal(compare(a, row({ ...a, id: "b", cityId: "fes" })).score, 0);
  const c = row({ id: "c", title: "Studio meublé", priceMonthly: 6000, type: "APARTMENT", contactHash: "h" });
  assert.equal(confidenceOf(compare(a, c).score, 0.85, 0.6), "LOW");
});

test("dedupe: two agencies, same flat, different titles: sent to admin review", () => {
  const a = row({ id: "a", sourceId: "s1", title: "Studio meublé à Agdal près de la faculté", priceMonthly: 3000, type: "STUDIO", neighborhoodName: "Agdal",
    description: "Studio meublé de 30 m² à Agdal, proche de la faculté des sciences, wifi et cuisine équipée." });
  const b = row({ id: "b", sourceId: "s2", title: "Studio meublé Agdal proche faculté 3 000 DH/mois", priceMonthly: 3000, type: "STUDIO",
    description: "Studio meublé de 30 m² à Agdal Rabat, proche de la faculté des sciences, wifi et cuisine équipée." });
  const r = compare(a, b);
  assert.equal(confidenceOf(r.score, 0.85, 0.6), "MEDIUM", JSON.stringify(r));
});

test("simhash distances", () => {
  const x = simhash("chambre meublée pour étudiante proche université Mohammed V Rabat Agdal")!;
  const y = simhash("chambre meublée pour étudiante proche université Mohammed V Rabat Agdal calme")!;
  const z = simhash("grand appartement vide trois chambres centre ville Tanger vue mer parking")!;
  assert.ok(hamming(x, y) < hamming(x, z));
  assert.equal(simhash("trop court"), null);
});

test("queue backoff is exponential and capped", () => {
  assert.equal(backoffMs(1), 5 * 60_000);
  assert.equal(backoffMs(2), 10 * 60_000);
  assert.equal(backoffMs(30), 24 * 3_600_000);
});
