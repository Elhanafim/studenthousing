// Discovery agent: pure rules (no database, no network).

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  allowedModes, applyOverrides, assessDraft, diffListing, publicationChecklist, statusAfterSourceChange, type ChecklistInput,
} from "../../src/lib/collector/drafts";
import { buildSearchQueries, englishName } from "../../src/lib/collector/geo/queries";
import { looksLikeAdvertisement } from "../../src/lib/collector/handlers/discover-leads";
import { MediaError, prepareImage, sniffImage } from "../../src/lib/collector/media";
import { normalizeScheduler, searchLeadsConfig } from "../../src/lib/collector/settings";
import { startOfToday } from "../../src/lib/queries/discovery";

const approved = { complianceDecision: "APPROVED" as const, isActive: true };
const blocked = { complianceDecision: "BLOCKED" as const, isActive: false };

test("a fresh draft goes to correction, permission pending or review — never further", () => {
  assert.equal(assessDraft({ origin: "COLLECTOR", title: "Studio Agdal", cityId: null, priceMonthly: 3000, source: approved }).status, "NEEDS_CORRECTION");
  assert.equal(assessDraft({ origin: "COLLECTOR", title: "Studio Agdal", cityId: "c", priceMonthly: null, source: approved }).status, "NEEDS_CORRECTION");
  assert.equal(assessDraft({ origin: "SEARCH_LEAD", title: "Studio Agdal", cityId: "c", priceMonthly: 3000, source: blocked }).status, "PERMISSION_PENDING");
  assert.equal(assessDraft({ origin: "MANUAL", title: "Studio Agdal", cityId: "c", priceMonthly: 3000, source: approved }).status, "PERMISSION_PENDING");
  assert.equal(assessDraft({ origin: "COLLECTOR", title: "Studio Agdal", cityId: "c", priceMonthly: 3000, source: approved }).status, "PENDING_REVIEW");
});

test("a full listing needs a source that permits reuse; a discovery card is always possible", () => {
  assert.deepEqual(allowedModes({ origin: "COLLECTOR", source: approved }), ["FULL_LISTING", "DISCOVERY_CARD"]);
  assert.deepEqual(allowedModes({ origin: "COLLECTOR", source: blocked }), ["DISCOVERY_CARD"]);
  assert.deepEqual(allowedModes({ origin: "SEARCH_LEAD", source: approved }), ["DISCOVERY_CARD"]);
});

function draft(over: Partial<ChecklistInput> = {}): ChecklistInput {
  return {
    draftStatus: "PENDING_REVIEW", origin: "COLLECTOR", title: "Studio meublé Agdal", canonicalUrl: "https://agence.ma/a/1",
    cityId: "c1", priceMonthly: 3000, availabilityStatus: "AVAILABLE", lastVerifiedAt: new Date(), publishedAt: new Date(),
    completenessScore: 80, imagesTotal: 0, imagesReusable: 0, adminOverrides: {}, source: { ...approved, name: "Agence" },
    pendingDuplicates: 0, publishedInGroup: [], unreviewedChanges: 0, ...over,
  };
}

test("publication checks block what must not be published and warn about the rest", () => {
  assert.equal(publicationChecklist(draft(), "FULL_LISTING").canPublish, true);
  assert.equal(publicationChecklist(draft({ source: { ...blocked, name: "Avito" } }), "FULL_LISTING").canPublish, false, "full listing from a source without permission");
  assert.equal(publicationChecklist(draft(), "DISCOVERY_CARD").canPublish, false, "a discovery card needs facts confirmed by an administrator");
  assert.equal(publicationChecklist(draft({ adminOverrides: { factsCheckedAt: new Date().toISOString() } }), "DISCOVERY_CARD").canPublish, true);
  assert.equal(publicationChecklist(draft({ availabilityStatus: "REMOVED" }), "FULL_LISTING").canPublish, false);
  assert.equal(publicationChecklist(draft({ draftStatus: "PUBLISHED" }), "FULL_LISTING").canPublish, false);
  assert.equal(publicationChecklist(draft({ draftStatus: "REJECTED" }), "FULL_LISTING").canPublish, false);
  assert.equal(publicationChecklist(draft({ cityId: null }), "FULL_LISTING").canPublish, false);
  assert.equal(publicationChecklist(draft({ priceMonthly: null }), "FULL_LISTING").canPublish, false);
  const card = publicationChecklist(draft({ priceMonthly: null, adminOverrides: { factsCheckedAt: "2026-12-01T00:00:00Z" } }), "DISCOVERY_CARD");
  assert.equal(card.canPublish, true, "a card without a price is allowed, with a warning");
  assert.ok(card.warnings >= 1);
  const auto = publicationChecklist(draft({ adminOverrides: {} }), "DISCOVERY_CARD", new Date(), { automatic: true });
  assert.equal(auto.canPublish, true, "automatic publication accepts facts read by the agent, with a warning");
  assert.equal(publicationChecklist(draft({ publishedInGroup: ["Studio (Agence B)"] }), "FULL_LISTING", new Date(), { automatic: true }).canPublish, false, "never the same place twice");
  const warned = publicationChecklist(draft({ publishedAt: null, pendingDuplicates: 2, availabilityStatus: "UNKNOWN", lastVerifiedAt: null, imagesTotal: 3, imagesReusable: 1 }), "FULL_LISTING");
  assert.equal(warned.canPublish, true);
  assert.deepEqual(warned.items.filter((i) => i.level === "warn").map((i) => i.key).sort(), ["availability", "date", "duplicates", "images"]);
});

test("source changes are recorded per field; decisions stand when the source changes", () => {
  const before = { title: "Studio", priceMonthly: 3000, publishedAt: new Date("2026-12-01T10:00:00Z"), amenities: ["wifi", "kitchen"], description: "abc" };
  assert.deepEqual(diffListing(before, { ...before, amenities: ["kitchen", "wifi"], publishedAt: new Date("2026-12-01T10:00:00Z") }), {});
  const d = diffListing(before, { ...before, priceMonthly: 3500, description: "abcdef" });
  assert.deepEqual(d.priceMonthly, { from: 3000, to: 3500 });
  assert.deepEqual(d.description, { from: "3 caractères", to: "6 caractères" });
  assert.equal(statusAfterSourceChange("PENDING_REVIEW"), "DRAFT_CREATED");
  assert.equal(statusAfterSourceChange("APPROVED"), "DRAFT_CREATED");
  assert.equal(statusAfterSourceChange("PUBLISHED"), "PUBLISHED");
  assert.equal(statusAfterSourceChange("REJECTED"), "REJECTED");
});

test("an administrator's corrections win over collected values", () => {
  const out = applyOverrides({ title: "Titre source", priceMonthly: 9000, publishedAt: null as Date | null, cityId: "x" }, { title: "Titre corrigé", publishedAt: "2026-12-10T00:00:00.000Z", factsCheckedAt: "2026-12-12T00:00:00Z" });
  assert.equal(out.title, "Titre corrigé");
  assert.equal(out.priceMonthly, 9000);
  assert.ok(out.publishedAt instanceof Date && out.publishedAt.toISOString() === "2026-12-10T00:00:00.000Z");
  assert.ok(!("factsCheckedAt" in out));
});

test("search queries cover French, Arabic and English, city by city, in the regions' order", () => {
  const all = buildSearchQueries();
  assert.ok(all.length > 300);
  assert.equal(new Set(all.map((q) => q.q.toLowerCase())).size, all.length, "no duplicate query");
  assert.equal(all[0].city, "Casablanca", "Casablanca-Settat comes first");
  assert.ok(all.some((q) => q.q === "chambre à louer étudiant Casablanca"));
  assert.ok(all.some((q) => q.q === "غرفة للكراء للطلبة في الرباط"));
  assert.ok(all.some((q) => q.q === "student accommodation Fez Morocco"));
  assert.ok(all.some((q) => q.neighborhood === "Agdal" && q.lang === "fr"));
  const fes = buildSearchQueries({ cities: ["Fès"], languages: ["ar"] });
  assert.ok(fes.length > 0 && fes.every((q) => q.city === "Fès" && /فاس/.test(q.q)));
  assert.equal(englishName("Tanger"), "Tangier");
  assert.equal(englishName("Béni Mellal"), "Beni Mellal");
});

test("only single rental advertisements become leads", () => {
  assert.ok(looksLikeAdvertisement("https://www.avito.ma/fr/agdal/appartements/Studio_meubl%C3%A9_Agdal_54321234.htm", "Studio meublé Agdal", ""));
  assert.ok(looksLikeAdvertisement("https://www.mubawab.ma/fr/a/7654321/chambre-pour-etudiante", "Chambre pour étudiante à Fès", ""));
  assert.ok(!looksLikeAdvertisement("https://www.avito.ma/", "Avito", "petites annonces"), "home page");
  assert.ok(!looksLikeAdvertisement("https://www.avito.ma/fr/rabat/appartements-%C3%A0_louer", "Appartements à louer Rabat", ""), "category page");
  assert.ok(!looksLikeAdvertisement("https://example.ma/blog/12345678", "Résultats du bac 2026", "notes"), "no rental words");
});

test("images are recognised by their bytes; anything else is refused", async () => {
  const png = Buffer.from("89504e470d0a1a0a0000000d4948445200000002000000030802000000", "hex");
  assert.deepEqual(sniffImage(png), { mime: "image/png", width: 2, height: 3 });
  assert.equal(sniffImage(Buffer.from("<svg onload=alert(1)>")), null);
  assert.equal(sniffImage(Buffer.from("GIF89a")), null);
  await assert.rejects(prepareImage(Buffer.from("<html>not an image</html>")), MediaError);
  await assert.rejects(prepareImage(new Uint8Array(0)), MediaError);
  const sharp = (await import("sharp")).default;
  const real = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#cf4419" } }).withExif({ IFD0: { Copyright: "secret" } }).jpeg().toBuffer();
  const out = await prepareImage(real);
  assert.equal(out.mime, "image/webp");
  assert.equal(out.width, 40);
  assert.ok(out.thumb);
  assert.ok(!out.data.includes(Buffer.from("secret")), "metadata is dropped on re-encoding");
});

test("midnight in Morocco, the scheduler bounds and the search configuration", () => {
  // Whatever Morocco's offset on that date (the time zone data decides), the result is
  // local midnight of the same local day.
  const local = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Casablanca", dateStyle: "short", timeStyle: "medium", hourCycle: "h23" }).format(d);
  for (const now of [new Date("2026-12-13T22:30:00Z"), new Date("2026-07-01T23:30:00Z"), new Date("2026-03-01T00:10:00Z")]) {
    const start = startOfToday(now);
    assert.equal(local(start).split(", ")[1], "00:00:00", local(start));
    assert.equal(local(start).split(", ")[0], local(now).split(", ")[0]);
    assert.ok(start <= now && now.getTime() - start.getTime() < 86_400_000);
  }
  const s = normalizeScheduler({ enabled: false, listingsEveryHours: 1, recentEveryHours: 48, residencesEveryDays: 7, reverifyDraftsEveryDays: 0 });
  assert.deepEqual(s, { enabled: false, listingsEveryHours: 6, recentEveryHours: 24, residencesEveryDays: 7, reverifyDraftsEveryDays: 1 });
  const saved = { key: process.env.BRAVE_SEARCH_API_KEY, flag: process.env.SEARCH_RESULTS_STORAGE_PERMITTED };
  delete process.env.BRAVE_SEARCH_API_KEY;
  assert.equal(searchLeadsConfig().configured, false);
  process.env.BRAVE_SEARCH_API_KEY = "x";
  delete process.env.SEARCH_RESULTS_STORAGE_PERMITTED;
  assert.equal(searchLeadsConfig().configured, false, "storage rights must be declared");
  process.env.SEARCH_RESULTS_STORAGE_PERMITTED = "1";
  assert.equal(searchLeadsConfig().configured, true);
  if (saved.key === undefined) delete process.env.BRAVE_SEARCH_API_KEY; else process.env.BRAVE_SEARCH_API_KEY = saved.key;
  if (saved.flag === undefined) delete process.env.SEARCH_RESULTS_STORAGE_PERMITTED; else process.env.SEARCH_RESULTS_STORAGE_PERMITTED = saved.flag;
});
