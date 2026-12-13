// Small, bounded extractors for HTML and XML documents. They read only what the
// engine needs (structured data, meta tags, links, feed items, sitemap entries)
// and never execute anything from the page.

const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", eacute: "é", egrave: "è", ecirc: "ê",
  agrave: "à", acirc: "â", ccedil: "ç", ocirc: "ô", ucirc: "û", ugrave: "ù", icirc: "î", iuml: "ï",
  euml: "ë", laquo: "«", raquo: "»", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", hellip: "…",
  ndash: "–", mdash: "—", euro: "€", deg: "°", sup2: "²", Eacute: "É", Agrave: "À", Ccedil: "Ç",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return NAMED[e] ?? m;
  });
}

function unCdata(s: string): string {
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
}

/** Visible text of an HTML fragment. */
export function htmlToText(html: string): string {
  return decodeEntities(
    unCdata(html)
      .replace(/<(script|style|noscript|template|svg|iframe)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|h[1-6]|tr|section|article)>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t\f\v ]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  if (!m) return null;
  return decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
}

export function pageTitle(html: string): string | null {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? decodeEntities(m[1]).replace(/\s+/g, " ").trim() || null : null;
}

/** <meta name|property=… content=…> as a map (first value wins). */
export function metaTags(html: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    const key = (attr(tag, "property") ?? attr(tag, "name") ?? attr(tag, "itemprop"))?.toLowerCase();
    const content = attr(tag, "content");
    if (key && content != null && !(key in out)) out[key] = content.trim();
    if (Object.keys(out).length > 200) break;
  }
  return out;
}

export function canonicalLink(html: string, base: string): string | null {
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    if ((attr(m[0], "rel") ?? "").toLowerCase().split(/\s+/).includes("canonical")) {
      const href = attr(m[0], "href");
      if (href) return absoluteUrl(href, base);
    }
  }
  return null;
}

export function absoluteUrl(href: string, base: string): string | null {
  try {
    const u = new URL(href.trim(), base);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Anchors of the page: absolute URL and text. */
export function links(html: string, base: string, max = 2_000): { url: string; text: string }[] {
  const out: { url: string; text: string }[] = [];
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = attr(` ${m[1]}`, "href");
    if (!href || href.startsWith("#") || /^(javascript|mailto|tel):/i.test(href)) continue;
    const url = absoluteUrl(href, base);
    if (url) out.push({ url, text: htmlToText(m[2]).slice(0, 200) });
    if (out.length >= max) break;
  }
  return out;
}

export type HtmlTableRow = { cells: string[]; html: string[] };
export type HtmlTable = { headers: string[]; rows: HtmlTableRow[] };

/**
 * The page's <table> elements: header labels (from <th> cells, in <thead> or in the
 * first row) and body rows, each cell as one line of text plus its inner HTML.
 * Nested tables are not supported.
 */
export function htmlTables(html: string, maxRows = 2_000): HtmlTable[] {
  const cellText = (cell: string) => htmlToText(cell).replace(/\s+/g, " ").trim();
  const tables: HtmlTable[] = [];
  for (const t of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
    let headers: string[] = [];
    const rows: HtmlTableRow[] = [];
    for (const tr of t[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells = [...tr[1].matchAll(/<(td|th)\b[^>]*>([\s\S]*?)<\/\1>/gi)];
      if (!cells.length) continue;
      if (!headers.length && !rows.length && cells.every((c) => c[1].toLowerCase() === "th")) {
        headers = cells.map((c) => cellText(c[2]));
        continue;
      }
      rows.push({ cells: cells.map((c) => cellText(c[2])), html: cells.map((c) => c[2]) });
      if (rows.length >= maxRows) break;
    }
    tables.push({ headers, rows });
    if (tables.length >= 50) break;
  }
  return tables;
}

/** mailto: and tel: links, which a business page publishes to be contacted. */
export function contactLinks(html: string): { emails: string[]; phones: string[] } {
  const emails = new Set<string>();
  const phones = new Set<string>();
  for (const m of html.matchAll(/href\s*=\s*["'](mailto|tel):([^"'?]+)/gi)) {
    const v = decodeURIComponent(m[2]).trim();
    if (m[1].toLowerCase() === "mailto") emails.add(v.toLowerCase());
    else phones.add(v);
  }
  return { emails: [...emails].slice(0, 5), phones: [...phones].slice(0, 5) };
}

/** Every JSON-LD object of the page, @graph flattened. Invalid blocks are skipped. */
export function jsonLd(html: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const push = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(push);
    else if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      if (Array.isArray(o["@graph"])) (o["@graph"] as unknown[]).forEach(push);
      out.push(o);
    }
  };
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    const raw = unCdata(m[1]).trim();
    if (!raw || raw.length > 500_000) continue;
    try {
      push(JSON.parse(raw));
    } catch {
      // Some sites leave trailing commas or comments: not worth guessing.
    }
    if (out.length > 200) break;
  }
  return out;
}

export function ldTypes(o: Record<string, unknown>): string[] {
  const t = o["@type"];
  return (Array.isArray(t) ? t : [t]).filter((x): x is string => typeof x === "string");
}

/** A text value from JSON-LD (string, number, or { name } / { @value }). */
export function ldText(v: unknown): string | null {
  if (v == null) return null;
  if (typeof v === "string") return decodeEntities(v).trim() || null;
  if (typeof v === "number") return String(v);
  if (Array.isArray(v)) return ldText(v[0]);
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    return ldText(o["@value"] ?? o.name ?? o.value ?? null);
  }
  return null;
}

// ─── XML: sitemaps and feeds ─────────────────────────────────────────────────

function tagText(block: string, name: string): string | null {
  const m = block.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, "i"));
  return m ? decodeEntities(unCdata(m[1])).trim() : null;
}

export type SitemapEntry = { loc: string; lastmod: string | null };

/** <urlset> entries or <sitemapindex> children. */
export function parseSitemap(xml: string, max = 50_000): { kind: "index" | "urlset"; entries: SitemapEntry[] } {
  const isIndex = /<sitemapindex\b/i.test(xml);
  const entries: SitemapEntry[] = [];
  const re = isIndex ? /<sitemap\b[^>]*>([\s\S]*?)<\/sitemap>/gi : /<url\b[^>]*>([\s\S]*?)<\/url>/gi;
  for (const m of xml.matchAll(re)) {
    const loc = tagText(m[1], "loc");
    if (loc) entries.push({ loc, lastmod: tagText(m[1], "lastmod") });
    if (entries.length >= max) break;
  }
  return { kind: isIndex ? "index" : "urlset", entries };
}

export type FeedItem = {
  title: string | null;
  link: string | null;
  guid: string | null;
  description: string | null;
  published: string | null;
  updated: string | null;
  categories: string[];
  images: string[];
};

/** RSS 2.0 <item> and Atom <entry> elements. */
export function parseFeed(xml: string, base: string, max = 500): FeedItem[] {
  const items: FeedItem[] = [];
  const isAtom = /<feed\b[^>]*xmlns=["']http:\/\/www\.w3\.org\/2005\/Atom/i.test(xml) && !/<item\b/i.test(xml);
  const re = isAtom ? /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi : /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  for (const m of xml.matchAll(re)) {
    const b = m[1];
    let link = tagText(b, "link");
    if (!link || isAtom) {
      const l = b.match(/<link\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>/i);
      if (l) link = decodeEntities(l[1]);
    }
    const images = new Set<string>();
    for (const e of b.matchAll(/<(?:enclosure|media:content|media:thumbnail)\b[^>]*>/gi)) {
      const url = attr(e[0], "url");
      const type = attr(e[0], "type");
      if (url && (!type || type.startsWith("image/"))) {
        const abs = absoluteUrl(url, base);
        if (abs) images.add(abs);
      }
    }
    items.push({
      title: tagText(b, "title"),
      link: link ? absoluteUrl(link, base) : null,
      guid: tagText(b, "guid") ?? tagText(b, "id"),
      description: tagText(b, "description") ?? tagText(b, "summary") ?? tagText(b, "content:encoded") ?? tagText(b, "content"),
      published: tagText(b, "pubDate") ?? tagText(b, "published") ?? tagText(b, "dc:date"),
      updated: tagText(b, "updated") ?? tagText(b, "atom:updated"),
      categories: [...b.matchAll(/<category\b[^>]*?(?:term=["']([^"']+)["'][^>]*\/?>|>([\s\S]*?)<\/category>)/gi)]
        .map((c) => decodeEntities(unCdata(c[1] ?? c[2] ?? "")).trim())
        .filter(Boolean)
        .slice(0, 20),
      images: [...images].slice(0, 12),
    });
    if (items.length >= max) break;
  }
  return items;
}
