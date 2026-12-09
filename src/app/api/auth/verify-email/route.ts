import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { consumeVerificationToken } from "@/lib/verification";

// GET /api/auth/verify-email?token=… — target of the link in the confirmation email.
// Signed-in users land on their dashboard, everyone else on the sign-in page
// (signed-in users are redirected away from /auth/*, which would drop the status).
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") ?? "";
  const outcome = await consumeVerificationToken(token);

  const status = outcome === "verified" ? "success" : outcome;
  const session = await auth();
  const target = session?.user ? "/dashboard" : "/auth/signin";

  return NextResponse.redirect(new URL(`${target}?verify=${status}`, req.url));
}
