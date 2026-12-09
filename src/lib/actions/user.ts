"use server";

import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { after } from "next/server";
import { issueVerificationEmail } from "@/lib/verification";

const registerSchema = z.object({
  name: z.string().min(2, "Le nom est requis"),
  email: z.string().email("Email invalide"),
  password: z.string().min(8, "Le mot de passe doit comporter au moins 8 caractères"),
  role: z.enum(["STUDENT", "HOST"]),
  phone: z.string().optional(),
  university: z.string().optional(),
  profession: z.string().optional(),
  safetyAnswers: z.any().optional(),
});

export async function registerUser(formData: z.infer<typeof registerSchema>) {
  try {
    const validatedData = registerSchema.parse(formData);

    const existingUser = await prisma.user.findUnique({
      where: { email: validatedData.email },
    });

    if (existingUser) {
      return { error: "Un compte existe déjà avec cet email." };
    }

    const hashedPassword = await bcrypt.hash(validatedData.password, 12);

    const user = await prisma.user.create({
      data: {
        name: validatedData.name,
        email: validatedData.email,
        password: hashedPassword,
        role: validatedData.role,
        phone: validatedData.phone,
        university: validatedData.university,
        profession: validatedData.profession,
        safetyAnswers: validatedData.safetyAnswers,
        // emailVerified stays null until the confirmation link is clicked.
      },
    });

    // Send the confirmation link after responding, so signup stays fast and an
    // email outage never blocks account creation (the link can be re-sent from
    // the dashboard).
    after(async () => {
      try {
        await issueVerificationEmail({ id: user.id, email: validatedData.email, name: user.name });
      } catch (err) {
        console.error("[signup] Could not issue verification email for user %s:", user.id, err);
      }
    });

    console.log(`[signup] Registration complete for user ${user.id}`);
    return { success: true, userId: user.id };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { error: error.issues[0].message };
    }
    return { error: "Une erreur est survenue. Réessayez." };
  }
}
