// Engine-wide defaults. Every value here is a default, not a target: a source's own
// limits (robots.txt Crawl-delay, its row in HousingSource) always win when stricter.

const DAY_MS = 24 * 60 * 60 * 1000;

function envInt(name: string, fallback: number): number {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

export const COLLECTOR = {
  /** Product token matched against robots.txt groups. */
  robotsToken: "BaytTalibCollector",
  /** Sent with every request; points site owners to the page that explains the crawler. */
  userAgent(): string {
    if (process.env.COLLECTOR_USER_AGENT) return process.env.COLLECTOR_USER_AGENT;
    const base = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "https://student-housing-morocco.vercel.app").replace(/\/$/, "");
    return `BaytTalibCollector/1.0 (+${base}/collecte)`;
  },

  http: {
    timeoutMs: envInt("COLLECTOR_HTTP_TIMEOUT_MS", 20_000),
    maxBytes: envInt("COLLECTOR_HTTP_MAX_BYTES", 5 * 1024 * 1024),
    maxDecompressedBytes: 15 * 1024 * 1024,
    maxRedirects: 5,
    /** Floor on the gap between two requests to one host, whatever a source says. */
    minHostIntervalMs: 1_000,
  },

  robots: {
    ttlMs: DAY_MS,
    errorTtlMs: 60 * 60 * 1000,
    /** A Crawl-delay above this makes the source too slow to collect in a serverless tick. */
    maxCrawlDelaySeconds: 60,
  },

  runner: {
    /** Time budget of one scheduled tick (the function itself is allowed 300 s). */
    tickBudgetMs: envInt("COLLECTOR_TICK_BUDGET_MS", 240_000),
    leaseMs: 5 * 60 * 1000,
    maxJobsPerTick: 20,
    backoffBaseMs: 5 * 60 * 1000,
    backoffMaxMs: DAY_MS,
  },

  /** Default cadences (minutes), overridable per source and in CollectorSetting "schedule". */
  schedule: {
    discoverListingsMinutes: 6 * 60,
    discoverResidencesMinutes: 7 * 24 * 60,
    syncUniversitiesMinutes: 30 * 24 * 60,
    verifyListingsMinutes: 48 * 60,
    rerankMinutes: 24 * 60,
    reviewStaleMinutes: 7 * 24 * 60,
    refreshComplianceMinutes: 7 * 24 * 60,
  },

  /** Freshness buckets, in hours since the publication date given by the source. */
  freshnessHours: { H24: 24, D3: 72, D7: 168, D15: 360, D30: 720 },

  verification: {
    /** Consecutive "gone" answers (404/410/removed marker) before REMOVED… */
    goneChecksBeforeRemoved: 3,
    /** …spread over at least this long, so one bad hour never removes a listing. */
    goneMinSpanMs: 48 * 60 * 60 * 1000,
    /** Errors (5xx, timeouts) never change availability; after this many it becomes UNKNOWN. */
    errorChecksBeforeUnknown: 6,
    batchSize: 50,
    /** A listing published longer ago than this, and not confirmed since, is marked EXPIRED by REVIEW_STALE. */
    staleAfterDays: 90,
  },

  /** How long working records are kept (pruned by the weekly REVIEW_STALE job). Listings and residences are never pruned. */
  retention: {
    infoLogDays: 90,
    errorLogDays: 365,
    /** Checks that changed no status; a check that changed one is kept as the audit trail. */
    unchangedVerificationDays: 180,
    fetchCacheDays: 90,
    expiredRobotsDays: 30,
  },

  dedupe: {
    highConfidence: 0.85,
    mediumConfidence: 0.6,
    priceTolerance: 0.12,
    batchSize: 200,
  },

  /** Overpass API mirrors, tried in order. */
  overpassEndpoints(): string[] {
    const env = process.env.OVERPASS_ENDPOINTS?.split(",").map((s) => s.trim()).filter(Boolean);
    return env?.length
      ? env
      : [
          "https://overpass-api.de/api/interpreter",
          // Public instance whose operator invites any use, commercial included (overpass.private.coffee, read 2026-12-11).
          "https://overpass.private.coffee/api/interpreter",
          "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
        ];
  },
} as const;
