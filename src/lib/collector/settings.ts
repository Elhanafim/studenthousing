// Engine settings kept in CollectorSetting: the pause switch and cadence overrides.

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { COLLECTOR } from "./config";

export type PauseState = { paused: boolean; since?: string; by?: string; reason?: string };
export type ScheduleSettings = typeof COLLECTOR.schedule;

async function get<T>(key: string, fallback: T): Promise<T> {
  const row = await prisma.collectorSetting.findUnique({ where: { key } });
  return row ? (row.value as T) : fallback;
}

async function set(key: string, value: unknown, userId?: string | null) {
  await prisma.collectorSetting.upsert({
    where: { key },
    create: { key, value: value as Prisma.InputJsonValue, updatedById: userId ?? null },
    update: { value: value as Prisma.InputJsonValue, updatedById: userId ?? null },
  });
}

export async function getPauseState(): Promise<PauseState> {
  return get<PauseState>("pause", { paused: false });
}

export async function setPaused(paused: boolean, userId: string | null, reason?: string) {
  await set("pause", paused ? { paused, since: new Date().toISOString(), by: userId ?? "system", reason } : { paused: false }, userId);
}

export async function getSchedule(): Promise<ScheduleSettings> {
  const overrides = await get<Partial<ScheduleSettings>>("schedule", {});
  const out = { ...COLLECTOR.schedule } as Record<string, number>;
  for (const [k, v] of Object.entries(overrides)) {
    if (k in out && typeof v === "number" && v >= 15) out[k] = Math.round(v);
  }
  return out as ScheduleSettings;
}

export async function setSchedule(values: Partial<ScheduleSettings>, userId: string) {
  const clean: Record<string, number> = {};
  for (const [k, v] of Object.entries(values)) {
    if (k in COLLECTOR.schedule && typeof v === "number" && Number.isFinite(v) && v >= 15) clean[k] = Math.round(v);
  }
  await set("schedule", clean, userId);
}

export async function getWatermark(key: string): Promise<string | null> {
  return get<string | null>(`watermark:${key}`, null);
}

export async function setWatermark(key: string, value: string) {
  await set(`watermark:${key}`, value, null);
}

// ── Scheduled discovery sessions (sessions.ts) ──────────────────────────────

export type SchedulerSettings = {
  /** Off: no scheduled session or scheduled job at all. Manual sessions still run. */
  enabled: boolean;
  /** Session over every listing source (and the search engine, if configured). */
  listingsEveryHours: number;
  /** Session limited to advertisements published recently. */
  recentEveryHours: number;
  /** Session over the residence sources. */
  residencesEveryDays: number;
  /** Drafts from approved sources not checked for this long are checked again. */
  reverifyDraftsEveryDays: number;
};

export const DEFAULT_SCHEDULER: SchedulerSettings = {
  enabled: true,
  listingsEveryHours: 24,
  recentEveryHours: 12,
  residencesEveryDays: 7,
  reverifyDraftsEveryDays: 3,
};

/** Allowed range of each cadence. */
export const SCHEDULER_BOUNDS = {
  listingsEveryHours: [6, 168],
  recentEveryHours: [6, 24],
  residencesEveryDays: [1, 30],
  reverifyDraftsEveryDays: [1, 30],
} as const;

function clamp(v: unknown, [min, max]: readonly [number, number], fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;
}

export function normalizeScheduler(v: Partial<SchedulerSettings>): SchedulerSettings {
  const d = DEFAULT_SCHEDULER;
  return {
    enabled: typeof v.enabled === "boolean" ? v.enabled : d.enabled,
    listingsEveryHours: clamp(v.listingsEveryHours, SCHEDULER_BOUNDS.listingsEveryHours, d.listingsEveryHours),
    recentEveryHours: clamp(v.recentEveryHours, SCHEDULER_BOUNDS.recentEveryHours, d.recentEveryHours),
    residencesEveryDays: clamp(v.residencesEveryDays, SCHEDULER_BOUNDS.residencesEveryDays, d.residencesEveryDays),
    reverifyDraftsEveryDays: clamp(v.reverifyDraftsEveryDays, SCHEDULER_BOUNDS.reverifyDraftsEveryDays, d.reverifyDraftsEveryDays),
  };
}

export async function getScheduler(): Promise<SchedulerSettings> {
  return normalizeScheduler(await get<Partial<SchedulerSettings>>("scheduler", {}));
}

export async function setScheduler(values: Partial<SchedulerSettings>, userId: string): Promise<SchedulerSettings> {
  const clean = normalizeScheduler({ ...(await getScheduler()), ...values });
  await set("scheduler", clean, userId);
  return clean;
}

// ── Search engine for advertisement leads ───────────────────────────────────

/**
 * Leads are stored search results, so the search plan must grant storage rights
 * (Brave: "Data with storage rights" plans). SEARCH_RESULTS_STORAGE_PERMITTED=1 records
 * that the plan in use does; without it the agent does not run the search.
 */
export function searchLeadsConfig(): { configured: true } | { configured: false; reason: string } {
  if (!process.env.BRAVE_SEARCH_API_KEY) {
    return { configured: false, reason: "Moteur de recherche non configuré (variable BRAVE_SEARCH_API_KEY absente)." };
  }
  if (process.env.SEARCH_RESULTS_STORAGE_PERMITTED !== "1") {
    return {
      configured: false,
      reason: "Conserver des résultats de recherche demande une offre Brave Search API avec droits de stockage : indiquez SEARCH_RESULTS_STORAGE_PERMITTED=1 une fois cette offre souscrite.",
    };
  }
  return { configured: true };
}

// ── Automatic publication (publication.ts, autoPublishDrafts) ───────────────

/**
 * On: after each collection batch, every draft that passes the automatic checks is
 * published (a full listing where the source permits reuse, a discovery card
 * otherwise), in the name of the administrator who switched it on. Off: every
 * advertisement waits for an administrator's click. Default: on, as the site owner
 * asked on 13 December 2026.
 */
export type AutoPublishSettings = { enabled: boolean; byUserId?: string | null; since?: string | null };

export async function getAutoPublish(): Promise<AutoPublishSettings> {
  return get<AutoPublishSettings>("autoPublish", { enabled: true });
}

export async function setAutoPublish(enabled: boolean, userId: string): Promise<AutoPublishSettings> {
  const value: AutoPublishSettings = { enabled, byUserId: userId, since: new Date().toISOString() };
  await set("autoPublish", value, userId);
  return value;
}
