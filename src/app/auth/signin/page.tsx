import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import SignInForm from "@/components/auth/SignInForm";
import { LogoMark } from "@/components/brand/Logo";
import { OutlineCloud } from "@/components/illustrations";

export const metadata: Metadata = { title: "Se connecter" };

export default function SignInPage() {
  return (
    <section className="relative overflow-hidden bg-chaouen px-5 py-16 md:py-24">
      <div className="card-outline relative z-10 mx-auto w-full max-w-[440px] bg-white p-8 sm:p-10">
        <LogoMark className="h-10 w-10" />
        <h1 className="display-3 mt-6">Bon retour parmi nous</h1>
        <p className="mb-8 mt-2 text-[15px] text-ink-soft">Connectez-vous pour retrouver vos demandes, vos messages et vos favoris.</p>

        <Suspense fallback={null}>
          <SignInForm />
        </Suspense>

        <p className="mt-8 border-t border-line-soft pt-6 text-center text-[15px] text-ink-soft">
          Pas encore de compte ?{" "}
          <Link href="/auth/signup" className="link-underline text-ink">
            Inscription gratuite
          </Link>
        </p>
      </div>
      <OutlineCloud className="pointer-events-none absolute left-[8%] top-16 hidden w-24 md:block" />
      <OutlineCloud className="pointer-events-none absolute bottom-16 right-[10%] hidden w-16 md:block" />
    </section>
  );
}
