"use client";

import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import { Building, FileText, Home, Search, Shield, Wallet } from "lucide-react";
import Faq from "@/components/shared/Faq";
import { SUPPORT } from "@/lib/site";

export type HelpCategory = {
  id: string;
  title: string;
  icon: "home" | "file" | "wallet" | "shield" | "building";
  faqs: { q: string; a: string }[];
};

const ICONS: Record<HelpCategory["icon"], LucideIcon> = {
  home: Home,
  file: FileText,
  wallet: Wallet,
  shield: Shield,
  building: Building,
};

// Lower-case and drop accents, so "caution" finds "Caution" and "verifie" finds "vérifié".
const normalize = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export default function HelpCenter({ categories, children }: { categories: HelpCategory[]; children: React.ReactNode }) {
  const [query, setQuery] = useState("");
  const q = normalize(query.trim());

  const shown = categories
    .map((c) => ({ ...c, faqs: q ? c.faqs.filter((f) => normalize(`${f.q} ${f.a}`).includes(q)) : c.faqs }))
    .filter((c) => c.faqs.length > 0);
  const count = shown.reduce((n, c) => n + c.faqs.length, 0);

  return (
    <>
      <section className="bg-chaouen">
        <div className="container-page py-16 text-center md:py-20">
          {children}
          <div role="search" className="mx-auto mt-10 max-w-[640px]">
            <label htmlFor="help-query" className="sr-only">
              Chercher dans l&apos;aide
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-6 top-1/2 h-5 w-5 -translate-y-1/2" aria-hidden="true" />
              <input
                id="help-query"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Caution, visite, demande…"
                autoComplete="off"
                className="h-16 w-full rounded-full bg-white pl-14 pr-6 text-[17px] shadow-[var(--shadow-card)] outline-none placeholder:text-ink-soft focus-visible:ring-2 focus-visible:ring-majorelle"
              />
            </div>
          </div>
          <nav aria-label="Rubriques de l'aide" className="mx-auto mt-6 flex max-w-[900px] flex-wrap justify-center gap-2">
            {categories.map((c) => (
              <a key={c.id} href={`#${c.id}`} className="chip bg-white">
                {c.title}
              </a>
            ))}
          </nav>
        </div>
      </section>

      <section className="py-16 md:py-20">
        <div className="mx-auto max-w-[800px] px-5">
          <p aria-live="polite" className={q ? "mb-10 text-[15px] text-ink-soft" : "sr-only"}>
            {q ? `${count} réponse${count > 1 ? "s" : ""} pour « ${query.trim()} »` : ""}
          </p>

          {shown.length === 0 ? (
            <div className="card-outline p-8 text-center">
              <p className="text-lg">Aucune réponse ne correspond à votre recherche.</p>
              <p className="mt-2 text-[15px] text-ink-soft">
                Écrivez-nous à{" "}
                <a href={`mailto:${SUPPORT.email}`} className="link-underline text-ink">
                  {SUPPORT.email}
                </a>{" "}
                : nous vous répondons {SUPPORT.hoursLong}.
              </p>
            </div>
          ) : (
            shown.map((c) => {
              const Icon = ICONS[c.icon];
              return (
                <section key={c.id} id={c.id} aria-labelledby={`${c.id}-title`} className="mb-14 scroll-mt-24 last:mb-0">
                  <div className="mb-6 flex items-center gap-3">
                    <span className="icon-disc">
                      <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                    <h2 id={`${c.id}-title`} className="display-3">
                      {c.title}
                    </h2>
                  </div>
                  <Faq items={c.faqs} open={!!q} />
                </section>
              );
            })
          )}
        </div>
      </section>
    </>
  );
}
