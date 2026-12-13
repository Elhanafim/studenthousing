import { createHash } from "node:crypto";

const TRACKING = /^(utm_[a-z]+|fbclid|gclid|dclid|msclkid|yclid|mc_[a-z]+|ref|ref_src|igshid|_ga|_gl|spm|from)$/i;

/** One URL per advertisement: no fragment, no tracking parameters, sorted query, lower-case host. */
export function canonicalizeUrl(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (u.username || u.password) return null;
  u.hash = "";
  u.hostname = u.hostname.toLowerCase();
  const kept = [...u.searchParams.entries()].filter(([k]) => !TRACKING.test(k)).sort(([a], [b]) => a.localeCompare(b));
  u.search = "";
  for (const [k, v] of kept) u.searchParams.append(k, v);
  if (u.pathname.length > 1 && u.pathname.endsWith("/")) u.pathname = u.pathname.slice(0, -1);
  return u.toString();
}

export function urlHash(canonical: string): string {
  return createHash("sha256").update(canonical).digest("hex");
}
