import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type GuardResult =
  | { ok: true; userId: string }
  | { ok: false; error: string };

export const EMAIL_NOT_VERIFIED_ERROR =
  "Confirmez votre adresse email pour continuer : cliquez sur le lien que nous vous avons envoyé, ou demandez-en un nouveau depuis votre tableau de bord.";

/** Requires a signed-in user. */
export async function requireUser(): Promise<GuardResult> {
  const session = await auth();

  if (!session?.user) {
    console.warn("[auth-guard] Unauthenticated access attempt");
    return { ok: false, error: "Non autorisé. Veuillez vous connecter." };
  }

  const userId = (session.user as { id?: string }).id;
  if (!userId) {
    console.warn("[auth-guard] Session missing user id");
    return { ok: false, error: "Session invalide. Veuillez vous reconnecter." };
  }

  return { ok: true, userId };
}

/**
 * Requires a signed-in user whose email address is confirmed.
 * Users can sign in before confirming; this guard protects the actions that
 * reach other people: publishing a listing, messaging, booking and visit requests.
 * The check reads the database, so it takes effect as soon as the link is clicked.
 */
export async function requireVerifiedUser(): Promise<GuardResult> {
  const guard = await requireUser();
  if (!guard.ok) return guard;

  const user = await prisma.user.findUnique({
    where: { id: guard.userId },
    select: { emailVerified: true },
  });
  if (!user) return { ok: false, error: "Session invalide. Veuillez vous reconnecter." };
  if (!user.emailVerified) {
    console.warn(`[auth-guard] Unverified email for user ${guard.userId}`);
    return { ok: false, error: EMAIL_NOT_VERIFIED_ERROR };
  }

  return guard;
}

/** Requires a signed-in administrator. The role is read from the database on every call. */
export async function requireAdmin(): Promise<GuardResult> {
  const guard = await requireUser();
  if (!guard.ok) return guard;
  const user = await prisma.user.findUnique({ where: { id: guard.userId }, select: { role: true } });
  if (user?.role !== "ADMIN") {
    console.warn(`[auth-guard] Non-admin access attempt by ${guard.userId}`);
    return { ok: false, error: "Accès réservé aux administrateurs." };
  }
  return guard;
}
