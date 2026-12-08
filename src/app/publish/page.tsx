import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import PublishWizard from "@/components/listings/PublishWizard";

export const metadata: Metadata = {
  title: "Publier une annonce",
  description: "Publiez votre annonce de logement étudiant gratuitement au Maroc.",
};

export default async function PublishPage() {
  const session = await auth();
  if (!session?.user) redirect("/auth/signin?callbackUrl=/publish");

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
        <PublishWizard />
      </div>
    </div>
  );
}
