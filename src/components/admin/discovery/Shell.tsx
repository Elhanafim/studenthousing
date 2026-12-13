// The admin holder (sidebar + content area) for /admin/discovered-listings, written
// with the classes of /admin's own holder (src/app/admin/page.tsx) and the same entries.

import Link from "next/link";
import type { ReactNode } from "react";
import { COLLECTION_NAV, PLATFORM_NAV } from "../nav";

export default function DiscoveryShell({ active, children }: { active: string; children: ReactNode }) {
  const items = [...PLATFORM_NAV, ...COLLECTION_NAV];
  return (
    <div className="min-h-screen bg-surface flex">
      <aside className="hidden lg:flex flex-col w-60 bg-white border-r border-line-soft p-4 sticky top-0 h-screen">
        <div className="mb-8 px-2">
          <span className="font-display text-lg font-bold text-ink">Bayt-Talib</span>
          <p className="text-xs text-danger font-semibold mt-0.5">Administration</p>
        </div>
        <nav className="space-y-1 flex-1 overflow-y-auto">
          {items.map(({ id, label, icon: Icon, href }) => (
            <div key={id}>
              {id === COLLECTION_NAV[0].id && <p className="px-3 pt-4 pb-1 text-xs font-semibold text-ink-soft uppercase tracking-wider">Collecte</p>}
              <Link
                href={href}
                aria-current={active === id ? "page" : undefined}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  active === id ? "bg-brand-50 text-brand-700" : "text-ink-soft hover:bg-cloud hover:text-ink"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {label}
              </Link>
            </div>
          ))}
        </nav>
        <Link href="/" className="flex items-center gap-2 px-3 py-2 text-xs text-ink-soft hover:text-ink-soft mt-4">
          ← Retour au site
        </Link>
      </aside>
      <div className="flex-1 min-w-0">
        <div className="lg:hidden flex gap-1 border-b border-line-soft bg-white px-4 py-2 overflow-x-auto">
          {items.map(({ id, label, href }) => (
            <Link
              key={id}
              href={href}
              className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${active === id ? "bg-brand-600 text-white" : "text-ink-soft hover:bg-cloud"}`}
            >
              {label}
            </Link>
          ))}
        </div>
        <div className="max-w-6xl mx-auto px-4 py-8">{children}</div>
      </div>
    </div>
  );
}
