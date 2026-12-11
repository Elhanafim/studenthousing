// robots.txt, read the way RFC 9309 describes it:
//   • the group naming our product token wins, else the "*" group;
//   • the longest matching rule wins, "allow" wins a tie; "*" and "$" are supported;
//   • 4xx → no rules (allowed); 5xx or unreachable → everything disallowed for now.
// Crawl-delay (not in the RFC, but widely used) is honoured too.

import { prisma } from "@/lib/prisma";
import { COLLECTOR } from "../config";
import { FetchError, safeFetch } from "./fetcher";

type Rule = { allow: boolean; pattern: string; re: RegExp; length: number };
type Group = { agents: string[]; rules: Rule[]; crawlDelay?: number };

export type RobotsPolicy = {
  /** "parsed" | "missing" (4xx: no restrictions) | "unreachable" (5xx/network: nothing allowed) */
  state: "parsed" | "missing" | "unreachable";
  isAllowed(pathWithQuery: string): boolean;
  crawlDelaySeconds: number | null;
  sitemaps: string[];
  matchedGroup: string | null;
};

function toRegex(pattern: string): RegExp {
  let p = pattern;
  const anchored = p.endsWith("$");
  if (anchored) p = p.slice(0, -1);
  const escaped = p
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${escaped}${anchored ? "$" : ""}`);
}

/** Percent-encoding is compared in a normalised form, as RFC 9309 §2.2.2 asks. */
function normalizePath(path: string): string {
  try {
    return encodeURI(decodeURI(path));
  } catch {
    return path;
  }
}

export function parseRobots(body: string, token: string = COLLECTOR.robotsToken): Omit<RobotsPolicy, "state"> {
  const groups: Group[] = [];
  const sitemaps: string[] = [];
  let current: Group | null = null;
  let lastWasAgent = false;

  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();

    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    if (key === "sitemap") {
      if (value) sitemaps.push(value);
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (key === "allow" || key === "disallow") {
      if (!value) continue; // "Disallow:" with nothing means no restriction
      const pattern = normalizePath(value);
      current.rules.push({ allow: key === "allow", pattern, re: toRegex(pattern), length: pattern.replace(/\*/g, "").length });
    } else if (key === "crawl-delay") {
      const n = Number(value);
      if (Number.isFinite(n) && n >= 0) current.crawlDelay = n;
    }
  }

  const t = token.toLowerCase();
  // Product token match is a case-insensitive prefix of our token (e.g. "bayttalib").
  const specific = groups.filter((g) => g.agents.some((a) => a !== "*" && (t === a || t.startsWith(a))));
  const chosen = specific.length ? specific : groups.filter((g) => g.agents.includes("*"));
  const rules = chosen.flatMap((g) => g.rules);
  const crawlDelay = chosen.map((g) => g.crawlDelay).find((d) => d !== undefined) ?? null;

  return {
    isAllowed(pathWithQuery: string) {
      const path = normalizePath(pathWithQuery || "/");
      if (path === "/robots.txt") return true;
      let best: Rule | null = null;
      for (const r of rules) {
        if (!r.re.test(path)) continue;
        if (!best || r.length > best.length || (r.length === best.length && r.allow && !best.allow)) best = r;
      }
      return best ? best.allow : true;
    },
    crawlDelaySeconds: crawlDelay,
    sitemaps,
    matchedGroup: specific.length ? "specific" : chosen.length ? "*" : null,
  };
}

const memory = new Map<string, { policy: RobotsPolicy; expires: number }>();

function policyFor(status: number, body: string | null): RobotsPolicy {
  if (status >= 200 && status < 300 && body != null) return { state: "parsed", ...parseRobots(body) };
  if (status >= 400 && status < 500) {
    return { state: "missing", isAllowed: () => true, crawlDelaySeconds: null, sitemaps: [], matchedGroup: null };
  }
  return { state: "unreachable", isAllowed: () => false, crawlDelaySeconds: null, sitemaps: [], matchedGroup: null };
}

/** The robots policy of an origin, cached in memory and in RobotsCache. */
export async function getRobots(origin: string): Promise<RobotsPolicy> {
  const now = Date.now();
  const hit = memory.get(origin);
  if (hit && hit.expires > now) return hit.policy;

  const cached = await prisma.robotsCache.findUnique({ where: { origin } }).catch(() => null);
  if (cached && cached.expiresAt.getTime() > now) {
    const policy = policyFor(cached.status, cached.body);
    memory.set(origin, { policy, expires: cached.expiresAt.getTime() });
    return policy;
  }

  let status = 0;
  let body: string | null = null;
  try {
    const res = await safeFetch(`${origin}/robots.txt`, { maxBytes: 512 * 1024, headers: { accept: "text/plain,*/*;q=0.5" } });
    status = res.status;
    body = res.status < 300 ? res.text() : null;
  } catch (err) {
    status = err instanceof FetchError && err.code === "BLOCKED_URL" ? 403 : 599;
  }
  const ttl = status >= 500 || status === 0 ? COLLECTOR.robots.errorTtlMs : COLLECTOR.robots.ttlMs;
  const expiresAt = new Date(now + ttl);
  await prisma.robotsCache
    .upsert({
      where: { origin },
      create: { origin, status, body: body?.slice(0, 500_000) ?? null, expiresAt },
      update: { status, body: body?.slice(0, 500_000) ?? null, fetchedAt: new Date(), expiresAt },
    })
    .catch(() => undefined);
  const policy = policyFor(status, body);
  memory.set(origin, { policy, expires: expiresAt.getTime() });
  return policy;
}

export function clearRobotsMemory() {
  memory.clear();
}
