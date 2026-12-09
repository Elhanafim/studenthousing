import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse, after } from "next/server";
import { z } from "zod";
import { getAppUrl, sendEmail } from "@/lib/email";
import { emailChangedNotice } from "@/lib/email-templates";
import { issueVerificationEmail } from "@/lib/verification";

export async function GET() {
  const session = await auth();
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (!userId) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      about: true,
      phone: true,
      image: true,
      email: true,
      emailVerified: true,
      emailNotifications: true,
    },
  });
  return NextResponse.json(user ?? {});
}

export async function PATCH(req: Request) {
  const session = await auth();
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (!userId) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const body = await req.json();
  const { about, phone, image, emailNotifications } = body;
  const email = typeof body.email === "string" ? body.email.trim() : undefined;

  if (about && about.length > 300) {
    return NextResponse.json({ error: "La description ne peut dépasser 300 caractères." }, { status: 400 });
  }

  const current = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, name: true },
  });
  if (!current) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const emailChanged = !!email && email !== current.email;
  if (emailChanged) {
    if (!z.string().email().safeParse(email).success) {
      return NextResponse.json({ error: "Adresse email invalide." }, { status: 400 });
    }
    const taken = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (taken) {
      return NextResponse.json({ error: "Cette adresse email est déjà utilisée." }, { status: 409 });
    }
  }

  await prisma.user.update({
    where: { id: userId },
    data: {
      ...(about !== undefined && { about }),
      ...(phone !== undefined && { phone }),
      ...(image !== undefined && { image }),
      ...(typeof emailNotifications === "boolean" && { emailNotifications }),
      // A new address must be confirmed again.
      ...(emailChanged && { email, emailVerified: null }),
    },
  });

  if (emailChanged) {
    const oldEmail = current.email;
    after(async () => {
      try {
        await issueVerificationEmail({ id: userId, email: email!, name: current.name });
        if (oldEmail) {
          await sendEmail(
            oldEmail,
            emailChangedNotice({ name: current.name, newEmail: email!, url: `${getAppUrl()}/help` })
          );
        }
      } catch (err) {
        console.error("[profile] Email-change notifications failed for user %s:", userId, err);
      }
    });
  }

  return NextResponse.json({ success: true, emailChanged });
}
