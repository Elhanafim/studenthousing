import { NextResponse, after } from "next/server";
import { auth } from "@/lib/auth";
import { consumeVerificationToken } from "@/lib/verification";
import { sendWelcomeEmail } from "@/lib/follow-up-emails";

// GET /api/auth/verify-email?token=… — target of the link in the confirmation email.
// Signed-in users land on their dashboard, everyone else on the sign-in page
// (signed-in users are redirected away from /auth/*, which would drop the status).
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") ?? "";
  const result = await consumeVerificationToken(token);

  if (result.outcome === "verified" && result.firstConfirmation) {
    const { userId } = result;
    after(async () => {
      try {
        await sendWelcomeEmail(userId);
      } catch (err) {
        console.error(`[verification] Could not send the welcome email to user ${userId}:`, err);
      }
    });
  }

  const status = result.outcome === "verified" ? "success" : result.outcome;
  const session = await auth();
  const target = session?.user ? "/dashboard" : "/auth/signin";

  return NextResponse.redirect(new URL(`${target}?verify=${status}`, req.url));
}
