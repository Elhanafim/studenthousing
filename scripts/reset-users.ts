/**
 * Delete every user account except the admin's, and make that account the admin.
 *
 *   npm run reset:users
 *     Dry run: shows what would be deleted and changes nothing.
 *
 *   npm run reset:users -- --confirm
 *     Deletes every account whose email is not ADMIN_EMAIL, with everything they own
 *     (listings, messages, reviews, favorites, booking and visit requests, dossiers).
 *     Then makes ADMIN_EMAIL an ADMIN: an existing account keeps its password, a
 *     missing one is created with ADMIN_PASSWORD.
 *
 * Reads ADMIN_EMAIL, DATABASE_URL and (only to create the account) ADMIN_PASSWORD from
 * the environment or .env. There are no defaults. This cannot be undone: take a backup
 * first (Neon console → Branches → create a branch from the current state).
 */
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import bcrypt from "bcryptjs";

const CONFIRM_FLAG = "--confirm";
const MIN_PASSWORD_LENGTH = 12;

class ScriptError extends Error {}

function fail(message: string): never {
  console.error(`❌ ${message}`);
  process.exit(1);
}

const unknownArgs = process.argv.slice(2).filter((arg) => arg !== CONFIRM_FLAG);
if (unknownArgs.length > 0) {
  fail(`Unknown option: ${unknownArgs.join(" ")}. Use npm run reset:users, then npm run reset:users -- --confirm.`);
}
const CONFIRM = process.argv.includes(CONFIRM_FLAG);

const ADMIN_EMAIL = process.env.ADMIN_EMAIL?.trim() ?? "";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? "";
if (!ADMIN_EMAIL) fail("Missing ADMIN_EMAIL. Set it in the environment or .env, then run the script again.");
if (!process.env.DATABASE_URL) fail("Missing DATABASE_URL. Set it in the environment or .env, then run the script again.");

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

async function main() {
  // Signup stores emails as typed, so match the admin's address in any letter case.
  const matches = await prisma.user.findMany({
    where: { email: { equals: ADMIN_EMAIL, mode: "insensitive" } },
    select: { id: true, email: true, role: true },
  });
  if (matches.length > 1) {
    throw new ScriptError(
      `${matches.length} accounts use ${ADMIN_EMAIL} in different letter cases (${matches.map((u) => u.email).join(", ")}). Nothing was changed.`
    );
  }
  const admin = matches[0] ?? null;

  const doomed = await prisma.user.findMany({
    where: admin ? { id: { not: admin.id } } : {},
    select: { id: true, email: true, role: true },
    orderBy: { createdAt: "asc" },
  });
  const ids = doomed.map((u) => u.id);
  // Messages and reviews do not cascade with their author, so they are deleted first.
  const messageScope = { OR: [{ senderId: { in: ids } }, { receiverId: { in: ids } }] };
  const reviewScope = { OR: [{ reviewerId: { in: ids } }, { revieweeId: { in: ids } }] };
  const [listings, messages, reviews] = await Promise.all([
    prisma.listing.count({ where: { hostId: { in: ids } } }),
    prisma.message.count({ where: messageScope }),
    prisma.review.count({ where: reviewScope }),
  ]);

  console.log(admin ? `Keeping ${admin.email} (${admin.role}).` : `No account uses ${ADMIN_EMAIL} yet: it will be created.`);
  console.log(`Deleting ${doomed.length} account(s), ${listings} listing(s), ${messages} message(s), ${reviews} review(s):`);
  for (const u of doomed) console.log(`  • ${u.email ?? "(no email)"} — ${u.role}`);

  let password: string | undefined;
  if (!admin) {
    if (ADMIN_PASSWORD.length < MIN_PASSWORD_LENGTH) {
      throw new ScriptError(
        `ADMIN_PASSWORD must be set and at least ${MIN_PASSWORD_LENGTH} characters to create the admin account. Nothing was changed.`
      );
    }
    password = await bcrypt.hash(ADMIN_PASSWORD, 12);
  }

  if (!CONFIRM) {
    console.log(`\nDry run: nothing was changed. To do it, run npm run reset:users -- ${CONFIRM_FLAG}`);
    return;
  }

  const adminData = { role: "ADMIN" as const, isVerified: true };
  await prisma.$transaction(async (tx) => {
    await tx.message.deleteMany({ where: messageScope });
    await tx.review.deleteMany({ where: reviewScope });
    await tx.user.deleteMany({ where: { id: { in: ids } } });
    if (admin) {
      await tx.user.update({ where: { id: admin.id }, data: adminData });
      // Keep an existing confirmation date; set one only if the address was never confirmed.
      await tx.user.updateMany({ where: { id: admin.id, emailVerified: null }, data: { emailVerified: new Date() } });
    } else {
      await tx.user.create({
        data: { ...adminData, email: ADMIN_EMAIL, name: "Admin", password, emailVerified: new Date() },
      });
    }
  }, { maxWait: 30_000, timeout: 120_000 }); // a sleeping Neon database can take seconds to wake

  console.log(`\n✅ Deleted ${doomed.length} account(s). ${admin?.email ?? ADMIN_EMAIL} is the only account and it is ADMIN.`);
  if (!admin) console.log("   Sign in with ADMIN_PASSWORD; change it later with npm run seed:admin:reset.");
  console.log(
    "   Sessions are signed tokens, so a deleted user's open session lasts until it expires.\n" +
      "   To sign everyone out now, change AUTH_SECRET where the app runs and redeploy."
  );
}

main()
  .catch((error) => {
    console.error(error instanceof ScriptError ? `❌ ${error.message}` : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
