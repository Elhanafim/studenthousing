/**
 * Create the admin account, or change its password.
 *
 *   npm run seed:admin
 *     Creates the admin account. If a user with ADMIN_EMAIL already exists, promotes it
 *     to ADMIN and leaves its password unchanged.
 *
 *   npm run seed:admin:reset
 *     Sets ADMIN_PASSWORD as the new password of the existing ADMIN account. It never
 *     creates an account and never touches one that is not already an admin.
 *
 * Both read ADMIN_EMAIL, ADMIN_PASSWORD and DATABASE_URL from the environment or .env;
 * a variable set in the environment wins over .env. There are no defaults.
 */
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import bcrypt from "bcryptjs";

const RESET_FLAG = "--reset-password";
const MIN_PASSWORD_LENGTH = 12;

/** A failure with a message for the person running the script: printed without a stack trace. */
class ScriptError extends Error {}

function fail(message: string): never {
  console.error(`❌ ${message}`);
  process.exit(1);
}

const unknownArgs = process.argv.slice(2).filter((arg) => arg !== RESET_FLAG);
if (unknownArgs.length > 0) {
  fail(`Unknown option: ${unknownArgs.join(" ")}. Use npm run seed:admin, or npm run seed:admin:reset to change the password.`);
}
const RESET = process.argv.includes(RESET_FLAG);

const ADMIN_EMAIL = process.env.ADMIN_EMAIL?.trim() ?? "";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? "";

const missing = [!ADMIN_EMAIL && "ADMIN_EMAIL", !ADMIN_PASSWORD && "ADMIN_PASSWORD"].filter(Boolean);
if (missing.length > 0) {
  fail(`Missing ${missing.join(" and ")}. Set ${missing.length > 1 ? "them" : "it"} in the environment or .env, then run the script again.`);
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

/** Hashes ADMIN_PASSWORD, after checking it is long enough to protect an admin account. */
async function hashNewPassword(): Promise<string> {
  if (ADMIN_PASSWORD.length < MIN_PASSWORD_LENGTH) {
    throw new ScriptError(`ADMIN_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters. Nothing was changed.`);
  }
  return bcrypt.hash(ADMIN_PASSWORD, 12);
}

async function resetPassword() {
  const admin = await prisma.user.findUnique({
    where: { email: ADMIN_EMAIL },
    select: { id: true, role: true, password: true },
  });
  if (!admin) {
    throw new ScriptError(
      `No account uses ${ADMIN_EMAIL}. Nothing was changed. Check ADMIN_EMAIL, or run npm run seed:admin to create the account.`
    );
  }
  if (admin.role !== "ADMIN") {
    throw new ScriptError(`${ADMIN_EMAIL} is not an admin account, so its password was not changed.`);
  }
  if (admin.password && (await bcrypt.compare(ADMIN_PASSWORD, admin.password))) {
    throw new ScriptError("ADMIN_PASSWORD is the account's current password. Set a new one, then run the script again.");
  }

  await prisma.user.update({ where: { id: admin.id }, data: { password: await hashNewPassword() } });
  console.log(`✅ Password changed for ${ADMIN_EMAIL}.`);
  console.log(
    "   Anyone already signed in stays signed in: sessions are signed tokens that a password change does not revoke.\n" +
      "   To sign everyone out, change AUTH_SECRET where the app runs and redeploy."
  );
}

async function createOrPromote() {
  const existing = await prisma.user.findUnique({ where: { email: ADMIN_EMAIL }, select: { id: true } });

  if (existing) {
    await prisma.user.update({
      where: { id: existing.id },
      data: { role: "ADMIN", emailVerified: new Date(), isVerified: true },
    });
    console.log(`✅ Existing user ${ADMIN_EMAIL} promoted to ADMIN. Its password was not changed.`);
    console.log("   To change it, run npm run seed:admin:reset.");
    return;
  }

  await prisma.user.create({
    data: {
      name: "EL HANAFI MOHAMMED",
      email: ADMIN_EMAIL,
      password: await hashNewPassword(),
      role: "ADMIN",
      emailVerified: new Date(),
      isVerified: true,
    },
  });
  console.log(`✅ Admin user created: ${ADMIN_EMAIL}`);
}

(RESET ? resetPassword() : createOrPromote())
  .catch((error) => {
    console.error(error instanceof ScriptError ? `❌ ${error.message}` : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
