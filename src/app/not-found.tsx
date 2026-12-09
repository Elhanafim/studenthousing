import type { Metadata } from "next";
import Link from "next/link";
import { DoorArt } from "@/components/illustrations";

export const metadata: Metadata = { title: "Page introuvable" };

export default function NotFound() {
  return (
    <section className="py-20 text-center md:py-28">
      <div className="container-page">
        <DoorArt className="mx-auto mb-10 h-40 w-auto" />
        <p className="eyebrow mb-4">Erreur 404</p>
        <h1 className="display-2 mx-auto max-w-[620px]">Cette page s&apos;est perdue dans la médina</h1>
        <p className="mx-auto mt-5 max-w-md text-ink-soft">
          Elle n&apos;existe pas ou a été déplacée. Repartez d&apos;un endroit que vous connaissez.
        </p>
        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <Link href="/search" className="btn btn-primary btn-lg">
            Chercher un logement
          </Link>
          <Link href="/" className="btn btn-outline btn-lg">
            Retour à l&apos;accueil
          </Link>
        </div>
      </div>
    </section>
  );
}
