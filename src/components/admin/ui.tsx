// Presentational pieces of the admin page, written with the classes its original
// tabs use (src/app/admin/page.tsx), so every admin section reads the same.

import Link from "next/link";
import type { ReactNode } from "react";

export type Tone = "success" | "warning" | "danger" | "info" | "neutral";

/** Tinted pairs used by the admin pills and row actions. */
export const TONE_PAIR: Record<Tone, string> = {
  success: "bg-mint-50 text-mint",
  warning: "bg-sand text-warning",
  danger: "bg-rose-50 text-danger",
  info: "bg-chaouen text-majorelle",
  neutral: "bg-cloud text-ink",
};

export const ACTION_TONE: Record<Tone, string> = {
  success: "bg-mint-50 text-mint hover:bg-mint-50",
  warning: "bg-sand text-warning hover:bg-sand-200",
  danger: "bg-rose-50 text-danger hover:bg-rose",
  info: "bg-chaouen text-majorelle hover:bg-chaouen-200",
  neutral: "bg-cloud text-ink-soft hover:bg-line-soft",
};

export const ACTION_BUTTON =
  "flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50";

export function PageTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 mb-6 flex-wrap">
      <h1 className="text-2xl font-bold text-ink">{children}</h1>
      {aside}
    </div>
  );
}

export function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`text-[11px] font-semibold px-2 py-1 rounded-full whitespace-nowrap ${TONE_PAIR[tone]}`}>{children}</span>;
}

export function FilterChips({ items }: { items: { href: string; label: string; active: boolean }[] }) {
  return (
    <div className="flex gap-2 mb-6 flex-wrap">
      {items.map(({ href, label, active }) => (
        <Link
          key={href}
          href={href}
          className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors ${
            active ? "bg-brand-600 text-white" : "bg-white text-ink-soft border border-line-soft hover:bg-cloud"
          }`}
        >
          {label}
        </Link>
      ))}
    </div>
  );
}

type Column = { label: string; className?: string };

/** Header cell visibility follows its column: pass the same `hide` to the body cells. */
export function AdminTable({ columns, children }: { columns: Column[]; children: ReactNode }) {
  return (
    <div className="bg-white rounded-2xl ring-1 ring-line-soft overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-cloud border-b border-line-soft">
          <tr>
            {columns.map((c, i) => (
              <th
                key={c.label}
                className={`${i === 0 ? "px-6" : "px-4"} py-3 text-left text-xs font-semibold text-ink-soft uppercase tracking-wider ${c.className ?? ""}`}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line-soft">{children}</tbody>
      </table>
    </div>
  );
}

export function EmptyBlock({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="bg-white rounded-2xl ring-1 ring-line-soft p-12 text-center">
      <div className="flex justify-center mb-3">{icon}</div>
      <p className="text-ink-soft">{children}</p>
    </div>
  );
}

export function MetricTile({ label, value, icon, tone, href }: { label: string; value: ReactNode; icon: ReactNode; tone: Tone; href?: string }) {
  const [bg, color] = TONE_PAIR[tone].split(" ");
  const body = (
    <>
      <div className={`w-10 h-10 ${bg} rounded-xl flex items-center justify-center mb-3 ${color}`}>{icon}</div>
      <div className={`text-3xl font-bold ${color} mb-1`}>{value}</div>
      <div className="text-xs text-ink-soft">{label}</div>
    </>
  );
  return href ? (
    <Link href={href} className="block bg-white rounded-2xl ring-1 ring-line-soft p-5 hover:bg-cloud transition-colors">
      {body}
    </Link>
  ) : (
    <div className="bg-white rounded-2xl ring-1 ring-line-soft p-5">{body}</div>
  );
}

export function SectionCard({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="bg-white rounded-2xl ring-1 ring-line-soft p-6 mb-6">
      <div className="flex items-start justify-between gap-4 mb-4">
        <h2 className="text-sm font-semibold text-ink">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Previous / next links for a list read 50 rows at a time. */
export function Pager({ page, hasNext, hrefFor }: { page: number; hasNext: boolean; hrefFor: (page: number) => string }) {
  if (page <= 1 && !hasNext) return null;
  const chip = "px-4 py-2 rounded-xl text-sm font-medium transition-colors bg-white text-ink-soft border border-line-soft hover:bg-cloud";
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-2 mt-4">
      {page > 1 ? <Link href={hrefFor(page - 1)} className={chip}>← Précédent</Link> : <span />}
      <span className="text-xs text-ink-soft">Page {page}</span>
      {hasNext ? <Link href={hrefFor(page + 1)} className={chip}>Suivant →</Link> : <span />}
    </nav>
  );
}

/** A label and a value in a detail list. */
export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-ink-soft">{label}</dt>
      <dd className="text-sm text-ink mt-0.5 break-words">{children ?? <span className="text-ink-soft">Non renseigné</span>}</dd>
    </div>
  );
}

export function formatDate(d: Date | null | undefined, withTime = false): string {
  if (!d) return "—";
  return withTime
    ? new Date(d).toLocaleString("fr-MA", { dateStyle: "short", timeStyle: "short" })
    : new Date(d).toLocaleDateString("fr-MA");
}

/** Builds a URL under `base` from the current filters, dropping empty values. */
export function hrefWith(base: string, params: Record<string, string | number | null | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined && v !== "") q.set(k, String(v));
  const s = q.toString();
  return s ? `${base}?${s}` : base;
}

/** Builds an /admin URL from the current filters, dropping empty values. */
export function adminHref(params: Record<string, string | number | null | undefined>): string {
  return hrefWith("/admin", params);
}
