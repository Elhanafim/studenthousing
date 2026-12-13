import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);

function createPrismaClient() {
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["query", "warn", "error"] : ["warn", "error"],
    // The password hash is left out of every User row this client returns, nested ones
    // included, so a broad `include: { host: true }` can never hand it to a page.
    // Sign-in (src/lib/auth.ts) is the one query that asks for it by name.
    omit: { user: { password: true } },
  });
}

// Typed from createPrismaClient so the omission shows in every result type.
const globalForPrisma = global as unknown as { prisma?: ReturnType<typeof createPrismaClient> };

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
