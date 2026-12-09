import type { Metadata } from "next";
import Link from "next/link";
import SignUpWizard from "@/components/auth/SignUpWizard";
import { LogoMark } from "@/components/brand/Logo";
import { OutlineCloud } from "@/components/illustrations";

export const metadata: Metadata = { title: "Créer un compte" };

export default function SignUpPage() {
  return (
    <section className="relative overflow-hidden bg-chaouen px-5 py-16 md:py-24">
      <div className="card-outline relative z-10 mx-auto w-full max-w-[520px] bg-white p-8 sm:p-10">
        <LogoMark className="mb-6 h-10 w-10" />
        <SignUpWizard />
        <p className="mt-8 border-t border-line-soft pt-6 text-center text-[15px] text-ink-soft">
          Déjà un compte ?{" "}
          <Link href="/auth/signin" className="link-underline text-ink">
            Se connecter
          </Link>
        </p>
      </div>
      <OutlineCloud className="pointer-events-none absolute left-[8%] top-16 hidden w-24 md:block" />
      <OutlineCloud className="pointer-events-none absolute bottom-16 right-[10%] hidden w-16 md:block" />
    </section>
  );
}
