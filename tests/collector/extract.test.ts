import { test } from "node:test";
import assert from "node:assert/strict";
import { jsonLd, links, metaTags, parseFeed, parseSitemap, htmlToText, contactLinks } from "../../src/lib/collector/extract/html";
import { listingFromJsonLd, residenceFromJsonLd } from "../../src/lib/collector/extract/structured";
import { genderFromText, roomPricesFromText, studentOnlyFromText } from "../../src/lib/collector/adapters/residence-website";
import { universitiesFromSparql, kindOf } from "../../src/lib/collector/adapters/wikidata-universities";
import { residenceFromOsm, tiles, REGION_BBOX } from "../../src/lib/collector/adapters/osm-overpass";
import { partnerFeedPage, partnerItemToRaw } from "../../src/lib/collector/adapters/partner-feed";
import { classifyResidence, explicitGender, studentClassification } from "../../src/lib/collector/pipeline/residences";
import { resolvePublishedAt } from "../../src/lib/collector/pipeline/ingest";

const fetchedAt = new Date("2026-12-10T12:00:00Z");

test("JSON-LD listing: fields the page states, nothing more", () => {
  const html = `<html><head><script type="application/ld+json">{"@context":"https://schema.org","@type":"RealEstateListing","name":"Studio meublé Maarif","url":"/annonce/42","datePosted":"2026-12-08","description":"Studio de 30 m²",
    "offers":{"@type":"Offer","price":"3500","priceCurrency":"MAD","priceSpecification":{"@type":"UnitPriceSpecification","price":3500,"unitCode":"MON"},"availability":"https://schema.org/InStock"},
    "about":{"@type":"Apartment","numberOfRooms":1,"floorSize":{"value":30,"unitCode":"MTK"},"address":{"@type":"PostalAddress","addressLocality":"Casablanca","addressNeighborhood":"Maarif"},"geo":{"latitude":33.58,"longitude":-7.63}}}</script></head></html>`;
  const l = listingFromJsonLd(jsonLd(html), "https://agence.ma/x", fetchedAt)!;
  assert.equal(l.url, "https://agence.ma/annonce/42");
  assert.equal(l.price, 3500);
  assert.equal(l.pricePeriod, "MONTH");
  assert.equal(l.location?.city, "Casablanca");
  assert.equal(l.sizeM2, 30);
  assert.equal(l.availabilityHint, "AVAILABLE");
  assert.equal(l.publishedAt, "2026-12-08");
  assert.equal(l.bathrooms, null);
  assert.equal(resolvePublishedAt(l).source, "JSON_LD.datePosted");
});

test("publication date: never the fetch date when the page gives none", () => {
  const r = resolvePublishedAt({ url: "https://x.ma/a", fetchedAt, extraction: { method: "HTML" } });
  assert.equal(r.date, null);
});

test("HTML helpers: meta, links, text, contacts; invalid JSON-LD skipped", () => {
  const html = `<meta property="og:title" content="Résidence &amp; Co"><a href="/a?b=1">Lien <b>A</b></a><a href="javascript:x">x</a>
  <a href="mailto:contact@residence.ma">mail</a><a href="tel:+212522000000">tel</a><script>var x=1</script><p>Bonjour</p>
  <script type="application/ld+json">{bad json,}</script>`;
  assert.equal(metaTags(html)["og:title"], "Résidence & Co");
  assert.deepEqual(links(html, "https://r.ma/").map((l) => l.url), ["https://r.ma/a?b=1"]);
  assert.ok(!htmlToText(html).includes("var x"));
  assert.deepEqual(contactLinks(html), { emails: ["contact@residence.ma"], phones: ["+212522000000"] });
  assert.equal(jsonLd(html).length, 0);
});

test("feeds and sitemaps", () => {
  const rss = `<rss><channel><item><title><![CDATA[Chambre à Fès 1 500 DH]]></title><link>https://a.ma/1</link><pubDate>Tue, 08 Dec 2026 10:00:00 GMT</pubDate><guid>1</guid>
  <enclosure url="https://a.ma/1.jpg" type="image/jpeg"/></item></channel></rss>`;
  const items = parseFeed(rss, "https://a.ma/feed");
  assert.equal(items[0].title, "Chambre à Fès 1 500 DH");
  assert.equal(items[0].published, "Tue, 08 Dec 2026 10:00:00 GMT");
  assert.deepEqual(items[0].images, ["https://a.ma/1.jpg"]);
  const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Studio</title><link href="https://b.ma/s"/><published>2026-12-01T00:00:00Z</published><id>x</id></entry></feed>`;
  assert.equal(parseFeed(atom, "https://b.ma/")[0].link, "https://b.ma/s");
  const sm = parseSitemap(`<urlset><url><loc>https://a.ma/annonce/1</loc><lastmod>2026-12-01</lastmod></url></urlset>`);
  assert.deepEqual(sm, { kind: "urlset", entries: [{ loc: "https://a.ma/annonce/1", lastmod: "2026-12-01" }] });
  assert.equal(parseSitemap(`<sitemapindex><sitemap><loc>https://a.ma/s1.xml</loc></sitemap></sitemapindex>`).kind, "index");
});

test("residence pages: explicit monthly prices, gender and student-only statements", () => {
  const text = "Nos chambres\nChambre individuelle : 2 400 DH / mois\nStudio : 3 900 dhs par mois\nFrais de dossier 500 DH";
  const rooms = roomPricesFromText(text, "https://r.ma/tarifs");
  assert.deepEqual(rooms.map((r) => [r.kind, r.monthlyPrice]), [["SINGLE", 2400], ["STUDIO", 3900]]);
  assert.equal(genderFromText("Une résidence réservée aux étudiantes, sécurisée 24h/24")?.policy, "FEMALE_ONLY");
  assert.equal(genderFromText("Résidence moderne au cœur de la ville"), null);
  assert.equal(studentOnlyFromText("Logements réservés exclusivement aux étudiants"), true);
  assert.equal(studentOnlyFromText("Ouvert aux étudiants et aux jeunes actifs"), false);
});

test("residences: classification is only what public information supports", () => {
  assert.equal(classifyResidence("Cité Universitaire Souissi", null), "PUBLIC_UNIVERSITY_RESIDENCE");
  assert.equal(classifyResidence("Internat Lycée Moulay Youssef", "dormitory"), "INTERNAT");
  assert.equal(classifyResidence("Résidence Les Jardins", "dormitory"), "OTHER");
  assert.equal(studentClassification({ name: "Résidence Les Jardins", description: null }, "OTHER"), "NOT_CONFIRMED");
  assert.equal(studentClassification({ name: "Résidence étudiante Nour", description: null }, "PRIVATE_STUDENT_RESIDENCE"), "STUDENT_ORIENTED");
  assert.equal(studentClassification({ name: "X", description: null, studentOnly: true }, "OTHER"), "STUDENT_ONLY_CONFIRMED");
  assert.equal(explicitGender({ externalId: "1", name: "Résidence Al Amal", fetchedAt }).policy, "NOT_SPECIFIED");
  assert.equal(explicitGender({ externalId: "1", name: "Cité universitaire des jeunes filles", url: "https://x", fetchedAt }).policy, "FEMALE_ONLY");
});

test("Wikidata: SPARQL rows grouped per item; kind only from Wikidata types", () => {
  const json = { results: { bindings: [
    { item: { value: "http://www.wikidata.org/entity/Q1" }, itemLabel: { value: "université Ibn Zohr" }, coord: { value: "Point(-9.54 30.40)" }, cityLabel: { value: "Agadir" }, typeLabel: { value: "université publique" } },
    { item: { value: "http://www.wikidata.org/entity/Q1" }, itemLabel: { value: "université Ibn Zohr" }, typeLabel: { value: "université" } },
    { item: { value: "http://www.wikidata.org/entity/Q2" }, itemLabel: { value: "École X" }, cityLabel: { value: "Q12345" } },
  ] } };
  const u = universitiesFromSparql(json);
  assert.equal(u.length, 2);
  assert.deepEqual([u[0].lat, u[0].lng, u[0].kind, u[0].cityName], [30.4, -9.54, "PUBLIC", "Agadir"]);
  assert.equal(u[1].cityName, null, "an unlabeled QID is not a city");
  assert.equal(kindOf(["université"]), "UNKNOWN");
});

test("OpenStreetMap: named elements only, explicit tags only, no contact tags in stored data", () => {
  const r = residenceFromOsm({ type: "way", id: 5, center: { lat: 34.0, lon: -6.8 }, tags: { name: "Cité universitaire Souissi", building: "dormitory", female: "yes", phone: "+212 5", internet_access: "wlan" } }, fetchedAt)!;
  assert.equal(r.osmId, "way/5");
  assert.equal(r.genderPolicy, "FEMALE_ONLY");
  assert.deepEqual(r.facilities, ["wifi"]);
  assert.ok(!("phone" in ((r.data?.tags as Record<string, string>) ?? {})));
  assert.equal(residenceFromOsm({ type: "node", id: 1, tags: { building: "dormitory" } }, fetchedAt), null);
  assert.equal(residenceFromOsm({ type: "node", id: 2, lat: 35.9, lon: -5.3, tags: { name: "Residencia", "addr:country": "ES" } }, fetchedAt), null);
});

test("OpenStreetMap: places named after a cité universitaire are not residences", () => {
  // Tags as returned by Overpass for Tétouan on 2026-12-11.
  const keep = (tags: Record<string, string>) => residenceFromOsm({ type: "way", id: 9, center: { lat: 35.6, lon: -5.3 }, tags }, fetchedAt) !== null;
  assert.equal(keep({ name: "Pharmacie La Cité Universitaire صيدلية الحي الجامعي", amenity: "pharmacy" }), false);
  assert.equal(keep({ name: "RESTAURANT CITE UNIVERSITAIRE", amenity: "restaurant" }), false);
  // Cités universitaires mapped as campuses (Rabat, 2026-12-11) are kept by their name.
  assert.equal(keep({ name: "Cite Universitaire de Tetouan", amenity: "university" }), true);
  assert.equal(keep({ name: "الحي الجامعي السويسي 1", amenity: "university" }), true);
  assert.equal(keep({ name: "Université Abdelmalek Essaâdi", amenity: "university" }), false);
  assert.equal(keep({ name: "Cite Universitaire Moulay Ismail", building: "commercial" }), false);
  assert.equal(keep({ name: "Mosquée de cité universitaire", amenity: "place_of_worship", building: "yes" }), false);
  assert.equal(keep({ name: "Clinique de cité universitaire", building: "yes" }), false);
  assert.equal(keep({ name: "Cité universitaire de Martil", building: "yes" }), true);
  assert.equal(keep({ name: "الحي الجامعي", building: "yes" }), true);
  assert.equal(keep({ name: "Internat Ibn Khaldoun", amenity: "dormitory" }), true);
  assert.equal(keep({ name: "Résidence universitaire Al Irfane", building: "school" }), false);
  // A former residence (Fquih Ben Salah, 2026-12-11) and places mapped as closed.
  assert.equal(keep({ name: "Ancienne résidence étudiante", building: "dormitory" }), false);
  assert.equal(keep({ name: "Foyer des étudiants", building: "dormitory", disused: "yes" }), false);
  assert.equal(keep({ name: "Internat", "disused:amenity": "dormitory", building: "yes" }), false);
});

test("OpenStreetMap: region boxes split into tiles of one degree at most, covering the box", () => {
  for (const box of Object.values(REGION_BBOX)) {
    const parts = tiles(box);
    for (const [s, w, n, e] of parts) {
      assert.ok(n - s <= 1 + 1e-9 && e - w <= 1 + 1e-9);
    }
    assert.equal(Math.min(...parts.map((p) => p[0])), box[0]);
    assert.equal(Math.max(...parts.map((p) => p[3])), box[3]);
  }
  assert.equal(tiles([33, -8, 34, -7]).length, 1);
});

test("partner feed v1", () => {
  const page = partnerFeedPage.parse({ version: 1, listings: [], next: null });
  assert.equal(page.version, 1);
  const raw = partnerItemToRaw({ id: "9", url: "https://p.ma/9", title: "Chambre", period: "month", price: 1800, availability: "available", contact: { type: "private", phone: "0612345678" } }, fetchedAt);
  assert.equal(raw.pricePeriod, "MONTH");
  assert.equal(raw.availabilityHint, "AVAILABLE");
  assert.equal(raw.contact?.isBusiness, false);
});

test("residence JSON-LD", () => {
  const html = `<script type="application/ld+json">{"@type":"LodgingBusiness","name":"Résidence Nour","telephone":"0522000000","email":"mailto:info@nour.ma","address":{"addressLocality":"Rabat"},
  "makesOffer":[{"@type":"Offer","name":"Studio","price":4200,"priceSpecification":{"unitText":"mois"}}],"amenityFeature":[{"name":"Laverie"}]}</script>`;
  const r = residenceFromJsonLd(jsonLd(html), "https://nour.ma/", fetchedAt)!;
  assert.equal(r.name, "Résidence Nour");
  assert.equal(r.email, "info@nour.ma");
  assert.equal(r.roomTypes?.[0].monthlyPrice, 4200);
  assert.deepEqual(r.facilities, ["Laverie"]);
});

test("OpenStreetMap: an empty answer gives way to a server that has data, and stands only when none has", async () => {
  process.env.OVERPASS_ENDPOINTS = "https://a.example/api/interpreter,https://b.example/api/interpreter";
  const { osmOverpass } = await import("../../src/lib/collector/adapters/osm-overpass");
  const answers: Record<string, string> = {
    "a.example": JSON.stringify({ elements: [] }),
    "b.example": JSON.stringify({ elements: [{ type: "way", id: 7, center: { lat: 34, lon: -6.8 }, tags: { name: "Résidence n°1", building: "dormitory" } }] }),
  };
  const run = async () => {
    const events: { kind: string }[] = [];
    const ctx = {
      scope: { regionId: "MA-06" },
      cursor: null,
      log: { info() {}, warn() {}, error() {}, debug() {} },
      http: { get: async (url: string) => ({ status: 200, text: () => answers[new URL(url).host] }) },
    } as unknown as Parameters<typeof osmOverpass.discover>[0];
    for await (const e of osmOverpass.discover(ctx, "residences")) events.push(e);
    return events;
  };
  try {
    const first = await run();
    assert.ok(first.filter((e) => e.kind === "residence").length >= 1, "the second server's data is used");
    answers["b.example"] = JSON.stringify({ elements: [] });
    const second = await run();
    assert.equal(second.filter((e) => e.kind === "residence").length, 0);
    assert.ok(second.some((e) => e.kind === "checkpoint"), "an empty answer from every server is a result, not a failure");
  } finally {
    delete process.env.OVERPASS_ENDPOINTS;
  }
});
