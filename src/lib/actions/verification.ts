"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth-guard";
import { issueVerificationEmail, resendCooldownRemaining } from "@/lib/verification";

/**
 * Form action behind the "Renvoyer le lien" button on the dashboard.
 * Redirects back to the dashboard with ?verify=<status> so the page can show
 * the outcome without any client-side state.
 */
export async function resendVerificationEmail(): Promise<void> {
  const guard = await requireUser();
  if (!guard.ok) redirect("/auth/signin");

  const user = await prisma.user.findUnique({
    where: { id: guard.userId },
    select: { id: true, email: true, name: true, emailVerified: true },
  });

  let status: "sent" | "cooldown" | "failed" | "success";
  if (!user?.email) {
    status = "failed";
  } else if (user.emailVerified) {
    status = "success";
  } else if ((await resendCooldownRemaining(user.id)) > 0) {
    status = "cooldown";
  } else {
    const result = await issueVerificationEmail({ id: user.id, email: user.email, name: user.name });
    status = result.ok ? "sent" : "failed";
  }

  redirect(`/dashboard?verify=${status}`);
}
