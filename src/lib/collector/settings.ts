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
