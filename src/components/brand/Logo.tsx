import Link from "next/link";

/** Horseshoe arch with a khatam (8-point zellige star) — the Bayt-Talib mark. */
export function LogoMark({ className = "w-7 h-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M5 23V15.5A7.5 7.5 0 1 1 19 15.5V23Z" fill="#1E2A9C" />
      <g transform="translate(12 11.2)">
        <rect x="-3" y="-3" width="6" height="6" fill="#F2A93B" />
        <rect x="-3" y="-3" width="6" height="6" fill="#F2A93B" transform="rotate(45)" />
        <circle r="1.3" fill="#1E2A9C" />
      </g>
    </svg>
  );
}

export default function Logo({ href = "/", className = "" }: { href?: string; className?: string }) {
  return (
    <Link href={href} className={`inline-flex items-center gap-2 shrink-0 ${className}`} aria-label="Bayt-Talib — Accueil">
      <LogoMark />
      <span className="font-display text-[22px] leading-none font-medium tracking-[-0.03em] text-ink">
        bayt-talib
      </span>
    </Link>
  );
}
