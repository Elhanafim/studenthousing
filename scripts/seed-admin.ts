/**
 * Seed the admin user.
 * Usage: npm run seed:admin   (loads .env)
 *
 * Requires ADMIN_EMAIL, ADMIN_PASSWORD and DATABASE_URL in the environment (or .env).
 * There are no defaults: the script stops if either admin variable is missing.
 */
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import bcrypt from "bcryptjs";

const ADMIN_EMAIL = process.env.ADMIN_EMAIL?.trim() ?? "";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? "";

const missing = [!ADMIN_EMAIL && "ADMIN_EMAIL", !ADMIN_PASSWORD && "ADMIN_PASSWORD"].filter(Boolean);
if (missing.length > 0) {
  console.error(
    `❌ Missing ${missing.join(" and ")}. Set ${missing.length > 1 ? "them" : "it"} in the environment or .env, then run the script again.`
  );
  process.exit(1);
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter } as any);

async function main() {
  const existing = await prisma.user.findUnique({ where: { email: ADMIN_EMAIL } });

  if (existing) {
    // Update role to ADMIN and mark verified
    await prisma.user.update({
      where: { email: ADMIN_EMAIL },
      data: { role: "ADMIN", emailVerified: new Date(), isVerified: true },
    });
    console.log(`✅ Existing user ${ADMIN_EMAIL} promoted to ADMIN.`);
    return;
  }

  const hashedPassword = await bcrypt.hash(ADMIN_PASSWORD, 12);
  await prisma.user.create({
    data: {
      name: "EL HANAFI MOHAMMED",
      email: ADMIN_EMAIL,
      password: hashedPassword,
      role: "ADMIN",
      emailVerified: new Date(),
      isVerified: true,
    },
  });

  console.log(`✅ Admin user created: ${ADMIN_EMAIL}`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
