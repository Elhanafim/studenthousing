import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import PublishWizard from "@/components/listings/PublishWizard";

export const metadata: Metadata = {
  title: "Publier une annonce",
  description: "Publiez votre annonce de logement étudiant gratuitement au Maroc.",
};

export default async function PublishPage() {
  const session = await auth();
  if (!session?.user) redirect("/auth/signin?callbackUrl=/publish");

  // Publishing needs a confirmed email (createListing checks it). Say so before
  // the host fills in the whole wizard, not only when it is submitted.
  const userId = (session.user as { id?: string }).id;
  const user = userId
    ? await prisma.user.findUnique({ where: { id: userId }, select: { email: true, emailVerified: true } })
    : null;

  return (
    <div className="bg-cloud px-5 py-12 md:py-16">
      <div className="mx-auto max-w-3xl">
        <div className="mb-10 text-center">
          <span className="tag tag-rose normal-case tracking-normal">Gratuit · 0 % de commission</span>
          <h1 className="display-2 mt-4">Publier une annonce</h1>
          <p className="mx-auto mt-3 max-w-lg text-[15px] text-ink-soft">
            Votre annonce est visible dès sa publication. Notre équipe la vérifie ensuite sous 24 à 48 h.
          </p>
        </div>
        {user && !user.emailVerified && (
          <p role="status" className="mb-6 rounded-xl border border-sand-200 bg-sand px-4 py-3 text-sm text-warning">
            Confirmez votre adresse email pour publier votre annonce : cliquez sur le lien que nous vous avons
            envoyé à <strong className="break-all">{user.email}</strong>, ou demandez-en un nouveau depuis votre{" "}
            <Link href="/dashboard" className="link-underline">tableau de bord</Link>.
          </p>
        )}
        <PublishWizard />
      </div>
    </div>
  );
}
