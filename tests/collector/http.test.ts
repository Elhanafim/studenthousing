import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRobots } from "../../src/lib/collector/http/robots";
import { assertSafeUrl, isPublicAddress } from "../../src/lib/collector/http/ssrf";
import { canonicalizeUrl } from "../../src/lib/collector/pipeline/url";

test("robots.txt: specific group wins, longest match, allow on ties, wildcards", () => {
  const body = `
User-agent: *
Disallow: /

User-agent: BaytTalibCollector
Disallow: /private
Allow: /private/annonces
Disallow: /*.pdf$
Crawl-delay: 5
Sitemap: https://example.ma/sitemap.xml`;
  const r = parseRobots(body, "BaytTalibCollector");
  assert.equal(r.isAllowed("/"), true);
  assert.equal(r.isAllowed("/private/x"), false);
  assert.equal(r.isAllowed("/private/annonces/12"), true);
  assert.equal(r.isAllowed("/docs/a.pdf"), false);
  assert.equal(r.isAllowed("/docs/a.pdf?x=1"), true);
  assert.equal(r.crawlDelaySeconds, 5);
  assert.deepEqual(r.sitemaps, ["https://example.ma/sitemap.xml"]);
  const star = parseRobots(body, "OtherBot");
  assert.equal(star.isAllowed("/anything"), false);
});

test("robots.txt: empty Disallow allows everything", () => {
  assert.equal(parseRobots("User-agent: *\nDisallow:", "BaytTalibCollector").isAllowed("/a"), true);
});

test("SSRF: private and special addresses are refused", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.1.1", "169.254.169.254", "::1", "::ffff:127.0.0.1", "fd00::1", "100.64.0.1"]) {
    assert.equal(isPublicAddress(ip), false, ip);
  }
  assert.equal(isPublicAddress("8.8.8.8"), true);
  assert.throws(() => assertSafeUrl("http://localhost/"));
  assert.throws(() => assertSafeUrl("http://169.254.169.254/latest/meta-data"));
  assert.throws(() => assertSafeUrl("https://user:pw@example.ma/"));
  assert.throws(() => assertSafeUrl("https://example.ma:8443/"));
  assert.throws(() => assertSafeUrl("file:///etc/passwd"));
  assert.throws(() => assertSafeUrl("http://intranet/"));
  assert.equal(assertSafeUrl("https://example.ma/a").hostname, "example.ma");
});

test("canonical URLs drop fragments and tracking parameters", () => {
  assert.equal(canonicalizeUrl("https://Example.ma/annonce/12/?utm_source=x&b=2&a=1#photos"), "https://example.ma/annonce/12?a=1&b=2");
  assert.equal(canonicalizeUrl("javascript:alert(1)"), null);
  assert.equal(canonicalizeUrl("https://u:p@example.ma/"), null);
});
