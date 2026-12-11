import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePrice, plausibleMonthlyRent, toMonthly } from "../../src/lib/collector/normalize/price";
import { parseHumanDate, parseMachineDate } from "../../src/lib/collector/normalize/date";
import { classify } from "../../src/lib/collector/normalize/category";
import { contactHash, normalizeMoroccanPhone, redactContacts } from "../../src/lib/collector/normalize/contact";
import { excerpt, fold, slugify } from "../../src/lib/collector/normalize/text";
import { matchCity } from "../../src/lib/collector/geo/match";
import { CITIES, REGIONS } from "../../src/lib/collector/geo/morocco";
import { MOROCCO_CITIES } from "../../src/lib/moroccoCities";
import { CITY_COORDS } from "../../src/lib/geo";

test("prices: French, Arabic, separators and periods", () => {
  assert.deepEqual(parsePrice("2 500 DH/mois"), { amount: 2500, currency: "MAD", period: "MONTH", monthly: 2500 });
  assert.equal(parsePrice("3.200 dhs par mois")?.amount, 3200);
  assert.equal(parsePrice("١٥٠٠ درهم في الشهر")?.amount, 1500);
  assert.equal(parsePrice("1500 MAD")?.period, null);
  assert.equal(parsePrice("150 DH / nuit")?.period, "DAY");
  assert.equal(parsePrice("150 DH / nuit")?.monthly, null, "a nightly price is never turned into a monthly rent");
  assert.equal(parsePrice("prix à discuter"), null);
  assert.equal(toMonthly(600, "WEEK"), Math.round((600 * 52) / 12));
});

test("prices: the currency a source states for a bare amount is kept, never replaced by MAD", () => {
  assert.equal(parsePrice(500, "month", "EUR")?.currency, "EUR", "a numeric price with a stated currency");
  assert.equal(parsePrice(500, "month", "EUR")?.monthly, null, "no monthly MAD rent from euros");
  assert.equal(plausibleMonthlyRent(parsePrice(500, "month", "EUR")), null);
  assert.equal(parsePrice("500", null, "EUR")?.currency, "EUR", "a bare number in a price field");
  assert.equal(parsePrice(2500, "month", "MAD")?.monthly, 2500);
  assert.equal(parsePrice(2500, "month", "Dhs")?.currency, "MAD");
  assert.equal(parsePrice(2500, "month", null)?.currency, "MAD", "no stated currency: the site is Moroccan");
  assert.equal(parsePrice("2 500 DH/mois", null, "EUR")?.currency, "MAD", "a currency written next to the amount wins");
});

test("prices: implausible monthly rents are not kept", () => {
  assert.equal(plausibleMonthlyRent(parsePrice("1 200 000 DH")), null, "a sale price");
  assert.equal(plausibleMonthlyRent(parsePrice("50 DH/mois")), null);
  assert.equal(plausibleMonthlyRent(parsePrice("2800 DH/mois")), 2800);
});

test("dates: machine timestamps", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  assert.equal(parseMachineDate("2026-12-08T09:30:00+01:00", now)?.date.toISOString(), "2026-12-08T08:30:00.000Z");
  assert.equal(parseMachineDate("2026-12-08", now)?.precision, "DAY");
  assert.equal(parseMachineDate(1765180800, now)?.date.toISOString(), new Date(1765180800 * 1000).toISOString());
  assert.equal(parseMachineDate("2031-01-01", now), null, "a date in the future is rejected");
  assert.equal(parseMachineDate("1999-01-01", now), null);
  assert.equal(parseMachineDate("n'importe quoi", now), null);
  assert.equal(parseMachineDate("Tue, 08 Dec 2026 10:00:00 GMT", now)?.date.toISOString(), "2026-12-08T10:00:00.000Z", "RSS pubDate");
});

test("dates: text written for people, relative to the fetch time", () => {
  const fetched = new Date("2026-12-10T12:00:00Z");
  const three = parseHumanDate("Publiée il y a 3 jours", fetched);
  assert.equal(three?.precision, "APPROXIMATE");
  assert.equal(three?.date.toISOString(), "2026-12-07T12:00:00.000Z");
  assert.equal(parseHumanDate("hier", fetched)?.date.toISOString().slice(0, 10), "2026-12-09");
  assert.equal(parseHumanDate("منذ 2 أيام", fetched)?.date.toISOString().slice(0, 10), "2026-12-08");
  assert.equal(parseHumanDate("05/12/2026", fetched)?.date.toISOString().slice(0, 10), "2026-12-05", "day first");
  assert.equal(parseHumanDate("12 novembre 2026", fetched)?.date.toISOString().slice(0, 10), "2026-11-12");
  assert.equal(parseHumanDate("bientôt", fetched), null);
});

test("categories: type, colocation, furnishing, rental vs sale", () => {
  const s = classify("Studio meublé près de la fac, idéal étudiant", "wifi inclus, cuisine équipée");
  assert.equal(s.type, "STUDIO");
  assert.equal(s.furnished, true);
  assert.ok(s.amenities.includes("internet"));
  assert.ok(s.studentRelevance >= 50);
  assert.equal(classify("Chambre en colocation à Rabat", null).isColocation, true);
  assert.equal(classify("Appartement à vendre 3 chambres", null).isRental, false);
  assert.equal(classify("Appartement vide à louer", null).furnished, false);
});

test("cities: names, aliases, Arabic; ambiguous names only in location fields", () => {
  assert.equal(matchCity(["Casa, Maarif"], [])?.city.name, "Casablanca");
  assert.equal(matchCity([], ["Studio à louer à Fès près de la faculté"])?.city.name, "Fès");
  assert.equal(matchCity(["الرباط"], [])?.city.name, "Rabat");
  assert.equal(matchCity([], ["une salle de bain propre"]), null, "« salle » must not match Salé");
  assert.equal(matchCity(["Salé"], [])?.city.name, "Salé");
});

test("geography covers the 12 regions and every city of the site", () => {
  assert.equal(REGIONS.length, 12);
  assert.deepEqual([...new Set(CITIES.map((c) => c.region))].sort(), REGIONS.map((r) => r.code).sort());
  for (const c of CITIES) assert.ok((MOROCCO_CITIES as readonly string[]).includes(c.name), `${c.name} is in MOROCCO_CITIES`);
  for (const c of CITIES) assert.ok(c.coords || CITY_COORDS[c.name], `${c.name} has coordinates`);
});

test("contacts: Moroccan numbers, hashing, redaction", () => {
  assert.equal(normalizeMoroccanPhone("06 12 34 56 78"), "+212612345678");
  assert.equal(normalizeMoroccanPhone("+212 5 37 12 34 56"), "+212537123456");
  assert.equal(normalizeMoroccanPhone("12345"), null);
  assert.equal(contactHash("+212612345678"), contactHash("+212612345678"));
  assert.notEqual(contactHash("+212612345678"), "+212612345678");
  assert.equal(contactHash(null, null), null);
  const r = redactContacts("Appelez le 06 12 34 56 78 ou écrivez à ali@example.com");
  assert.ok(!r.includes("12 34") && !r.includes("@"), r);
});

test("text helpers", () => {
  assert.equal(fold("Résidence Étudiante à FÈS"), "residence etudiante a fes");
  assert.equal(slugify("Kénitra"), "kenitra");
  const e = excerpt("mot ".repeat(200), 280)!;
  assert.ok(e.length <= 281 && e.endsWith("…"));
});
