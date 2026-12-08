import { Plus } from "lucide-react";

export type FaqItem = { q: string; a: React.ReactNode };

/** Accordion of white cards on a tinted section — no JavaScript needed. `open` unfolds every answer. */
export default function Faq({ items, open = false }: { items: FaqItem[]; open?: boolean }) {
  return (
    <div className="space-y-3">
      {items.map(({ q, a }) => (
        <details key={q} open={open} className="group card-soft open:shadow-[var(--shadow-card)]">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-2xl px-5 py-5 text-[15px] font-normal text-ink [&::-webkit-details-marker]:hidden">
            {q}
            <Plus className="h-5 w-5 shrink-0 transition-transform duration-200 group-open:rotate-45" aria-hidden="true" />
          </summary>
          <div className="px-5 pb-5 text-[15px] leading-relaxed text-ink-soft">{a}</div>
        </details>
      ))}
    </div>
  );
}
