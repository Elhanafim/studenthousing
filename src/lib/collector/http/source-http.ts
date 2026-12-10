// The HTTP client handed to adapters. It binds every request to one source's rules:
// allowed hosts, robots.txt (for crawling methods), politeness interval and Crawl-delay,
// request budget, conditional requests, and the global prohibited-domain list.

import { createHash } from "node:crypto";
import type { HousingSource } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { COLLECTOR } from "../config";
import { ComplianceError, prohibitedReason, registrableDomain } from "../compliance";
import type { JobLogger } from "../log";
import { FetchError, safeFetch, type FetchOptions, type FetchResult } from "./fetcher";
import { getRobots } from "./robots";
import { DeadlineError, waitForHostSlot } from "./throttle";

export class RobotsDisallowedError extends Error {
  constructor(readonly url: string) {
    super(`robots.txt interdit ${url}`);
    this.name = "RobotsDisallowedError";
  }
}

export class RequestBudgetError extends Error {
  constructor() {
    super("Nombre maximal de requêtes atteint pour cette exécution");
    this.name = "RequestBudgetError";
  }
}

const CRAWL_METHODS = new Set(["HTML", "JSON_LD", "SITEMAP", "RSS"]);

export type SourceFetchResult = FetchResult & { notModified: boolean };

export class SourceHttp {
  requests = 0;
  private readonly allowed: string[];
  readonly respectsRobots: boolean;

  constructor(private readonly source: HousingSource, private readonly deadline: number, private readonly log: JobLogger) {
    const cfg = (source.config ?? {}) as { allowedHosts?: string[] };
    this.allowed = [registrableDomain(source.domain), ...(cfg.allowedHosts ?? []).map(registrableDomain)];
    // robots.txt governs crawlers. Documented APIs and partner feeds are governed by
    // their own terms or agreement, recorded on the source.
    this.respectsRobots = CRAWL_METHODS.has(source.acquisitionMethod);
  }

  isAllowedHost(host: string): boolean {
    const h = registrableDomain(host);
    return this.allowed.some((d) => h === d || h.endsWith(`.${d}`));
  }

  timeLeft(): number {
    return this.deadline - Date.now();
  }

  async get(url: string, opts: FetchOptions & { conditional?: boolean; skipRobots?: boolean } = {}): Promise<SourceFetchResult> {
    if (this.timeLeft() < 5_000) throw new DeadlineError();
    if (this.requests >= this.source.maxRequestsPerRun) throw new RequestBudgetError();
    const target = new URL(url);
    const prohibited = prohibitedReason(target.hostname);
    if (prohibited) throw new ComplianceError(`Domaine interdit : ${target.hostname} — ${prohibited}`);
    if (!this.isAllowedHost(target.hostname)) throw new ComplianceError(`Hôte hors du périmètre de la source : ${target.hostname}`);

    let interval = Math.max(this.source.minRequestIntervalMs, COLLECTOR.http.minHostIntervalMs);
    if (this.respectsRobots && !opts.skipRobots) {
      const robots = await getRobots(target.origin);
      if (!robots.isAllowed(`${target.pathname}${target.search}`)) {
        throw new RobotsDisallowedError(url);
      }
      if (robots.crawlDelaySeconds != null) {
        if (robots.crawlDelaySeconds > COLLECTOR.robots.maxCrawlDelaySeconds) {
          throw new ComplianceError(`Crawl-delay de ${robots.crawlDelaySeconds} s : trop lent pour une collecte automatisée`);
        }
        interval = Math.max(interval, robots.crawlDelaySeconds * 1000);
      }
    }

    await waitForHostSlot(target.host, interval, this.deadline);

    const urlHash = createHash("sha256").update(url).digest("hex");
    const headers = { ...(opts.headers ?? {}) };
    if (opts.conditional) {
      const cache = await prisma.fetchCache.findUnique({ where: { urlHash } });
      if (cache?.etag) headers["if-none-match"] = cache.etag;
      if (cache?.lastModified) headers["if-modified-since"] = cache.lastModified;
    }

    this.requests++;
    const started = Date.now();
    let res: FetchResult;
    try {
      res = await safeFetch(url, {
        ...opts,
        headers,
        timeoutMs: Math.min(opts.timeoutMs ?? COLLECTOR.http.timeoutMs, Math.max(1_000, this.timeLeft() - 2_000)),
        allowRedirect: (next) => this.isAllowedHost(next.hostname) && !prohibitedReason(next.hostname),
      });
    } catch (err) {
      this.log.debug(`GET échec ${(err as Error).message}`, { ms: Date.now() - started }, url);
      throw err;
    }
    this.log.debug(`GET ${res.status}`, { ms: Date.now() - started, bytes: res.body.length }, url);

    if (opts.conditional && res.status < 400) {
      const etag = res.headers.etag ?? null;
      const lastModified = res.headers["last-modified"] ?? null;
      await prisma.fetchCache
        .upsert({
          where: { urlHash },
          create: { urlHash, url: url.slice(0, 2_000), etag, lastModified, status: res.status },
          update: { etag, lastModified, status: res.status, fetchedAt: new Date() },
        })
        .catch(() => undefined);
    }
    return { ...res, notModified: res.status === 304 };
  }
}

export { DeadlineError, FetchError };
