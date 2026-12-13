// Structured engine log, stored in CollectionLog and mirrored to the console.
// Messages and data pass through redactContacts: logs never keep personal contacts.

import type { LogLevel, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { redactContacts } from "./normalize/contact";

function scrub(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[…]";
  if (typeof value === "string") return redactContacts(value).slice(0, 2_000);
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => scrub(v, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value).slice(0, 50)) {
      if (/phone|email|password|token|secret|authorization|cookie/i.test(k)) continue;
      out[k] = scrub(v, depth + 1);
    }
    return out;
  }
  return value;
}

export class JobLogger {
  private buffer: Prisma.CollectionLogCreateManyInput[] = [];
  private lastFlush = Date.now();

  constructor(private readonly jobId: string | null, private readonly sourceId: string | null) {}

  private push(level: LogLevel, message: string, data?: Record<string, unknown>, url?: string) {
    const clean = redactContacts(message).slice(0, 1_000);
    const line = `[collector${this.jobId ? `:${this.jobId.slice(-6)}` : ""}] ${level} ${clean}`;
    if (level === "ERROR") console.error(line);
    else if (level === "WARN") console.warn(line);
    else if (level !== "DEBUG" || process.env.COLLECTOR_DEBUG === "1") console.log(line);
    if (level === "DEBUG" && process.env.COLLECTOR_DEBUG !== "1") return;
    this.buffer.push({
      jobId: this.jobId,
      sourceId: this.sourceId,
      level,
      message: clean,
      url: url?.slice(0, 1_000) ?? null,
      data: data ? (scrub(data) as Prisma.InputJsonValue) : undefined,
    });
    // Written in batches, and at least every 10 s so an interrupted run keeps its trail.
    if (this.buffer.length >= 50 || Date.now() - this.lastFlush > 10_000) void this.flush();
  }

  debug(message: string, data?: Record<string, unknown>, url?: string) { this.push("DEBUG", message, data, url); }
  info(message: string, data?: Record<string, unknown>, url?: string) { this.push("INFO", message, data, url); }
  warn(message: string, data?: Record<string, unknown>, url?: string) { this.push("WARN", message, data, url); }
  error(message: string, data?: Record<string, unknown>, url?: string) { this.push("ERROR", message, data, url); }

  async flush() {
    this.lastFlush = Date.now();
    if (!this.buffer.length) return;
    const batch = this.buffer;
    this.buffer = [];
    await prisma.collectionLog.createMany({ data: batch }).catch((e) => console.error("[collector] log write failed", e));
  }
}
