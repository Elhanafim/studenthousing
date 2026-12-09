/**
 * Original Moroccan illustrations for Bayt-Talib, in a flat pastel + fine line style.
 * All decorative: rendered with aria-hidden.
 */

const C = {
  ink: "#0D0D0D",
  blue: "#1E2A9C",
  sky: "#E3EEFB",
  sky2: "#C8DCF5",
  rose: "#FBD3E6",
  rose3: "#F5A9CB",
  sand: "#F4EFEA",
  sand2: "#E8DED3",
  clay: "#CF4419",
  coral: "#EE7B52",
  saffron: "#F2A93B",
  mint: "#16834A",
  white: "#FFFFFF",
};

type ArtProps = { className?: string };

/** Horseshoe arch path in a box (x, y = top-left, w = width, h = height). */
function archPath(x: number, y: number, w: number, h: number) {
  const r = w / 2 + w * 0.06;
  const legInset = w * 0.06;
  const springY = y + r + w * 0.12;
  return `M${x + legInset} ${y + h}V${springY}A${r} ${r} 0 1 1 ${x + w - legInset} ${springY}V${y + h}Z`;
}

function Star({ x, y, s, fill, core }: { x: number; y: number; s: number; fill: string; core?: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x={-s / 2} y={-s / 2} width={s} height={s} fill={fill} />
      <rect x={-s / 2} y={-s / 2} width={s} height={s} fill={fill} transform="rotate(45)" />
      {core && <circle r={s * 0.22} fill={core} />}
    </g>
  );
}

/* ─── Hero: Koutoubia-style minaret, riad, palm, lattice ─────────────────── */
export function HeroScene({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 460 250" className={className} aria-hidden="true">
      {/* terracotta lattice */}
      <g stroke={C.coral} strokeWidth="1.1" fill="none" opacity="0.9">
        {[0, 34, 68].map((o) => (
          <g key={o}>
            <path d={`M${o} 148 L${o + 68} 216 L${o} 250`} />
            <path d={`M${o + 68} 148 L${o} 216 L${o + 68} 250`} />
          </g>
        ))}
      </g>

      {/* outline cloud */}
      <path d="M38 64c0-9 8-15 16-13 3-9 17-12 23-3 8-3 16 3 15 11h6c3 0 3 5 0 5H38c-4 0-4 0 0 0Z" fill={C.white} stroke={C.blue} strokeWidth="1.2" />
      {/* birds */}
      <path d="M196 40q5-5 9 0q4-5 9 0" stroke={C.blue} strokeWidth="1.3" fill="none" strokeLinecap="round" />
      <path d="M222 56q3-3 6 0q3-3 6 0" stroke={C.blue} strokeWidth="1.2" fill="none" strokeLinecap="round" />

      {/* white hill */}
      <path d="M0 250V150C48 118 120 92 196 100C262 107 292 146 304 170C344 160 400 182 444 250Z" fill={C.white} />

      {/* minaret */}
      <g>
        <line x1="150" y1="22" x2="150" y2="46" stroke={C.blue} strokeWidth="1.4" />
        <circle cx="150" cy="40" r="4" fill={C.saffron} />
        <circle cx="150" cy="32" r="3.2" fill={C.saffron} />
        <circle cx="150" cy="25" r="2.4" fill={C.saffron} />
        <path d="M140 60q10-16 20 0Z" fill={C.blue} />
        <rect x="139" y="60" width="22" height="22" fill={C.blue} />
        <rect x="145" y="66" width="10" height="12" rx="5" fill={C.rose} />
        <path d="M126 88h48v-6h-48Z" fill={C.blue} />
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <rect key={i} x={127 + i * 8} y="78" width="5" height="6" fill={C.blue} />
        ))}
        <rect x="128" y="88" width="44" height="162" fill={C.rose} />
        <rect x="128" y="88" width="44" height="162" fill="none" stroke={C.blue} strokeWidth="1.2" />
        {/* zellige band */}
        <rect x="128" y="104" width="44" height="12" fill={C.rose3} />
        {[0, 1, 2, 3].map((i) => (
          <Star key={i} x={134 + i * 11} y={110} s={4.4} fill={C.white} />
        ))}
        <path d={archPath(138, 124, 24, 34)} fill={C.white} stroke={C.blue} strokeWidth="1.2" />
        <line x1="150" y1="130" x2="150" y2="158" stroke={C.blue} strokeWidth="1" />
        <path d={archPath(134, 172, 14, 22)} fill={C.blue} />
        <path d={archPath(152, 172, 14, 22)} fill={C.blue} />
        <rect x="128" y="206" width="44" height="8" fill={C.rose3} />
      </g>

      {/* riad */}
      <g>
        <rect x="172" y="164" width="118" height="86" fill={C.sand} stroke={C.blue} strokeWidth="1.2" />
        <path d="M172 164h118" stroke={C.blue} strokeWidth="3" />
        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
          <path key={i} d={`M${176 + i * 11.5} 164l4-6 4 6`} fill={C.blue} />
        ))}
        <path d={archPath(214, 186, 34, 64)} fill={C.blue} />
        <path d={archPath(219, 192, 24, 58)} fill="none" stroke={C.saffron} strokeWidth="1.2" />
        {[204, 214, 224, 234].map((y) => (
          <g key={y}>
            <circle cx="225" cy={y} r="1.3" fill={C.saffron} />
            <circle cx="237" cy={y} r="1.3" fill={C.saffron} />
          </g>
        ))}
        <path d={archPath(184, 190, 18, 26)} fill={C.rose} stroke={C.blue} strokeWidth="1.1" />
        <path d={archPath(260, 190, 18, 26)} fill={C.rose} stroke={C.blue} strokeWidth="1.1" />
        <path d="M184 222h18M260 222h18" stroke={C.blue} strokeWidth="1.4" />
      </g>

      {/* palm */}
      <g>
        <path d="M318 250C320 214 316 182 306 150" stroke={C.blue} strokeWidth="3" fill="none" strokeLinecap="round" />
        <path d="M306 150c-14-8-30-6-40 6c14-2 26 0 40-6Z" fill={C.mint} />
        <path d="M306 150c-6-14-20-22-34-20c12 6 22 12 34 20Z" fill={C.mint} />
        <path d="M306 150c4-16 18-24 32-24c-10 8-20 14-32 24Z" fill={C.mint} />
        <path d="M306 150c14-6 30-2 38 10c-14-4-26-6-38-10Z" fill={C.mint} />
        <path d="M306 150c2 12-4 26-14 32c2-12 6-22 14-32Z" fill={C.mint} />
        <circle cx="304" cy="156" r="3" fill={C.clay} />
        <circle cx="310" cy="155" r="2.6" fill={C.saffron} />
      </g>

      {/* lantern */}
      <g>
        <line x1="380" y1="196" x2="380" y2="208" stroke={C.blue} strokeWidth="1.2" />
        <path d="M372 208h16l-3 6h-10Z" fill={C.blue} />
        <path d="M373 214h14l-2 20h-10Z" fill={C.saffron} stroke={C.blue} strokeWidth="1.1" />
        <path d="M376 218l4 6 4-6M376 230l4-6 4 6" stroke={C.clay} strokeWidth="0.9" fill="none" />
        <path d="M374 234h12l-3 5h-6Z" fill={C.blue} />
      </g>
    </svg>
  );
}

/* ─── Small cloud used on the right of the hero ──────────────────────────── */
export function OutlineCloud({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 80 32" className={className} aria-hidden="true">
      <path d="M8 28c-6 0-6-9 1-9c0-9 10-13 16-7c3-8 16-9 20-1c8-2 14 4 13 11h6c4 0 4 6 0 6Z" fill="none" stroke="#1E2A9C" strokeWidth="1.2" />
    </svg>
  );
}

/* ─── "Why" card illustrations ───────────────────────────────────────────── */
export function MintTeaArt({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 140 100" className={className} aria-hidden="true">
      {/* teapot */}
      <path d="M30 88h40l-4-8H34Z" fill={C.blue} />
      <path d="M34 80c-6-22 2-36 16-36s22 14 16 36Z" fill={C.blue} />
      <path d="M66 62c10-4 16-14 18-22" stroke={C.blue} strokeWidth="4" fill="none" strokeLinecap="round" />
      <path d="M34 58c-10-2-12 12-2 16" stroke={C.blue} strokeWidth="3.5" fill="none" />
      <path d="M40 44c2-8 18-8 20 0Z" fill={C.rose3} />
      <circle cx="50" cy="34" r="3.5" fill={C.saffron} />
      <path d="M38 64h24" stroke={C.saffron} strokeWidth="1.2" />
      {/* tea glass */}
      <path d="M92 50h26l-4 38h-18Z" fill={C.rose} stroke={C.blue} strokeWidth="1.2" />
      <path d="M93.5 64h23l-2.4 24h-18.2Z" fill={C.saffron} opacity="0.85" />
      <path d="M96 56l3 8M110 56l-2 10" stroke={C.white} strokeWidth="1.2" />
      {/* mint */}
      <path d="M112 50c2-10 10-14 16-12c-2 8-8 12-16 12Z" fill={C.mint} />
      <path d="M110 50c-6-6-6-14-2-18c4 4 6 12 2 18Z" fill={C.mint} />
      {/* steam */}
      <path d="M100 40c-4-4 4-6 0-12M108 42c-4-4 4-6 0-12" stroke={C.coral} strokeWidth="1.2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function SafeDoorArt({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 140 100" className={className} aria-hidden="true">
      <path d="M70 6l34 12v26c0 24-14 40-34 50c-20-10-34-26-34-50V18Z" fill={C.rose} />
      <path d={archPath(52, 26, 36, 70)} fill={C.blue} />
      <path d={archPath(57, 32, 26, 64)} fill="none" stroke={C.saffron} strokeWidth="1.2" />
      <circle cx="70" cy="62" r="4.5" fill={C.white} />
      <path d="M68 64h4l1.5 10h-7Z" fill={C.white} />
      <rect x="22" y="80" width="26" height="14" rx="3" fill={C.clay} />
      <path d="M27 80v-6a8 8 0 0 1 16 0v6" stroke={C.clay} strokeWidth="3" fill="none" />
      <Star x={112} y={26} s={9} fill={C.saffron} />
      <Star x={24} y={30} s={6} fill={C.blue} />
    </svg>
  );
}

export function TajineArt({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 140 100" className={className} aria-hidden="true">
      <ellipse cx="60" cy="86" rx="44" ry="7" fill={C.clay} />
      <path d="M20 80h80c-2 6-8 8-14 8H34c-6 0-12-2-14-8Z" fill={C.clay} />
      <path d="M24 80c8-28 22-48 36-60c14 12 28 32 36 60Z" fill={C.rose} />
      <path d="M32 66h56M38 54h44" stroke={C.rose3} strokeWidth="2" />
      <path d="M60 20c-4 0-6-3-6-6c0-4 3-6 6-6s6 2 6 6c0 3-2 6-6 6Z" fill={C.blue} />
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <ellipse cx="116" cy={88 - i * 7} rx="12" ry="4" fill={C.saffron} />
          <ellipse cx="116" cy={86 - i * 7} rx="12" ry="4" fill="#F7C56E" />
        </g>
      ))}
      <path d="M110 52c0-6 12-6 12 0" stroke={C.blue} strokeWidth="1.2" fill="none" />
      <text x="116" y="50" textAnchor="middle" fontSize="10" fill={C.blue} fontFamily="sans-serif">DH</text>
    </svg>
  );
}

export function PlaneArt({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 140 100" className={className} aria-hidden="true">
      <path d="M14 82c22-4 30-22 48-26s30 6 44-10" stroke={C.coral} strokeWidth="1.4" strokeDasharray="3 5" fill="none" strokeLinecap="round" />
      <path d="M100 20l30 10-30 12 4-10Z" fill={C.blue} />
      <path d="M104 32l26-2-22 14Z" fill={C.sky2} />
      <path d="M30 40c0-9 14-9 14 0c0 8-7 14-7 14s-7-6-7-14Z" fill={C.clay} />
      <circle cx="37" cy="40" r="3" fill={C.white} />
      <ellipse cx="86" cy="72" rx="24" ry="10" fill={C.rose} />
      <Star x={20} y={18} s={6} fill={C.saffron} />
      <Star x={120} y={78} s={5} fill={C.rose3} />
    </svg>
  );
}

/* ─── Housing type illustrations ─────────────────────────────────────────── */
export function RoomArt({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 200 130" className={className} aria-hidden="true">
      <rect width="200" height="130" fill={C.sky} />
      <path d={archPath(116, 14, 46, 60)} fill={C.white} stroke={C.blue} strokeWidth="1.5" />
      <path d="M139 18v56M116 48h46" stroke={C.blue} strokeWidth="1.2" />
      <rect x="0" y="104" width="200" height="26" fill={C.sand2} />
      <rect x="22" y="58" width="10" height="50" rx="2" fill={C.blue} />
      <rect x="26" y="78" width="104" height="24" rx="4" fill={C.white} stroke={C.blue} strokeWidth="1.2" />
      <path d="M58 78h72v24H58Z" fill={C.rose} />
      <path d="M58 86h72M58 94h72" stroke={C.rose3} strokeWidth="1.2" />
      <rect x="34" y="70" width="22" height="10" rx="5" fill={C.white} stroke={C.blue} strokeWidth="1.2" />
      <rect x="26" y="102" width="6" height="10" fill={C.blue} />
      <rect x="124" y="102" width="6" height="10" fill={C.blue} />
      <path d="M140 112h46l4 10H136Z" fill={C.clay} />
      <path d="M146 116h36" stroke={C.saffron} strokeWidth="1.5" strokeDasharray="4 3" />
    </svg>
  );
}

export function StudioArt({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 200 130" className={className} aria-hidden="true">
      <rect width="200" height="130" fill="#FFEEF6" />
      <path d={archPath(24, 16, 40, 54)} fill={C.white} stroke={C.blue} strokeWidth="1.5" />
      <path d="M44 20v50" stroke={C.blue} strokeWidth="1.2" />
      <rect x="0" y="108" width="200" height="22" fill={C.sand2} />
      <rect x="70" y="74" width="100" height="6" rx="2" fill={C.blue} />
      <path d="M78 80v30M162 80v30" stroke={C.blue} strokeWidth="3" />
      <rect x="96" y="54" width="34" height="22" rx="3" fill={C.ink} />
      <rect x="99" y="57" width="28" height="15" rx="1.5" fill={C.sky2} />
      <path d="M90 76h46" stroke={C.ink} strokeWidth="2" />
      <path d="M150 74V50l-10-8" stroke={C.blue} strokeWidth="2" fill="none" />
      <path d="M132 40l10-8 8 12Z" fill={C.saffron} />
      <rect x="28" y="88" width="14" height="20" rx="3" fill={C.clay} />
      <path d="M35 88c-10-8-6-22 0-26c6 4 10 18 0 26Z" fill={C.mint} />
      <path d="M35 88c8-10 18-10 22-6c-6 6-14 8-22 6Z" fill={C.mint} />
      <Star x={180} y={26} s={8} fill={C.rose3} />
    </svg>
  );
}

export function ApartmentArt({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 200 130" className={className} aria-hidden="true">
      <rect width="200" height="130" fill={C.sand} />
      <rect x="52" y="20" width="96" height="110" fill={C.white} stroke={C.blue} strokeWidth="1.5" />
      <path d="M48 20h104" stroke={C.blue} strokeWidth="4" />
      {[0, 1, 2].map((row) =>
        [0, 1, 2].map((col) => (
          <path key={`${row}-${col}`} d={archPath(64 + col * 26, 30 + row * 26, 16, 20)} fill={row === 1 && col === 2 ? C.saffron : C.sky2} stroke={C.blue} strokeWidth="1.1" />
        )),
      )}
      <path d="M60 76h80" stroke={C.blue} strokeWidth="1.2" />
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <line key={i} x1={62 + i * 10} y1="76" x2={62 + i * 10} y2="70" stroke={C.blue} strokeWidth="1" />
      ))}
      <path d={archPath(88, 96, 24, 34)} fill={C.blue} />
      <rect x="14" y="94" width="30" height="36" rx="4" fill={C.rose} />
      <rect x="156" y="80" width="30" height="50" rx="4" fill={C.rose3} />
      <path d="M171 80c-8-10-4-24 0-28c4 4 8 18 0 28Z" fill={C.mint} />
    </svg>
  );
}

export function HomestayArt({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 200 130" className={className} aria-hidden="true">
      <rect width="200" height="130" fill={C.rose} />
      {[0, 1, 2].map((i) => (
        <path key={i} d={archPath(22 + i * 56, 18, 44, 86)} fill="#FFEEF6" stroke={C.blue} strokeWidth="1.5" />
      ))}
      <rect x="0" y="104" width="200" height="26" fill={C.white} />
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
        <Star key={i} x={10 + i * 20} y={117} s={7} fill={i % 2 ? C.sky2 : C.saffron} />
      ))}
      <ellipse cx="100" cy="100" rx="30" ry="7" fill={C.blue} />
      <path d="M84 100v-10h32v10" fill={C.blue} />
      <path d="M100 90v-12" stroke={C.blue} strokeWidth="3" />
      <path d="M94 78c2-8 10-8 12 0" stroke={C.sky2} strokeWidth="2" fill="none" />
      <path d="M44 104V70" stroke={C.blue} strokeWidth="3" />
      <circle cx="44" cy="58" r="16" fill={C.mint} />
      {[[38, 52], [50, 56], [42, 64], [52, 66]].map(([x, y]) => (
        <circle key={`${x}${y}`} cx={x} cy={y} r="2.6" fill={C.saffron} />
      ))}
    </svg>
  );
}

/* ─── Final CTA: Moroccan door + key ─────────────────────────────────────── */
export function DoorArt({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 240 200" className={className} aria-hidden="true">
      <ellipse cx="120" cy="192" rx="96" ry="8" fill={C.sand2} />
      <path d={archPath(58, 8, 124, 186)} fill={C.rose} />
      <path d={archPath(70, 22, 100, 172)} fill={C.blue} />
      <path d={archPath(80, 34, 80, 160)} fill="none" stroke={C.saffron} strokeWidth="1.5" />
      <path d="M120 72v122" stroke={C.saffron} strokeWidth="1.2" />
      {[90, 112, 134, 156, 178].map((y) => (
        <g key={y}>
          <circle cx="98" cy={y} r="2" fill={C.saffron} />
          <circle cx="142" cy={y} r="2" fill={C.saffron} />
        </g>
      ))}
      <Star x={120} y={66} s={16} fill={C.saffron} core={C.blue} />
      <circle cx="128" cy="128" r="6" fill="none" stroke={C.saffron} strokeWidth="2" />
      <g transform="translate(176 132) rotate(-30)">
        <circle r="10" fill="none" stroke={C.clay} strokeWidth="4" />
        <path d="M10 0h30M32 0v8M38 0v6" stroke={C.clay} strokeWidth="4" strokeLinecap="round" />
      </g>
      <path d="M30 60c0-7 6-11 12-10c2-7 13-9 17-2c6-2 12 2 11 8" fill="none" stroke={C.blue} strokeWidth="1.2" />
    </svg>
  );
}

/* ─── Zellige band (repeating khatam stars) ──────────────────────────────── */
export function ZelligeBand({ className, tone = "rose" }: ArtProps & { tone?: "rose" | "sky" | "sand" }) {
  const bg = tone === "rose" ? C.rose : tone === "sky" ? C.sky : C.sand;
  const id = `zellige-${tone}`;
  return (
    <svg className={className} aria-hidden="true" preserveAspectRatio="none">
      <defs>
        <pattern id={id} width="28" height="28" patternUnits="userSpaceOnUse">
          <rect width="28" height="28" fill={bg} />
          <g transform="translate(14 14)">
            <rect x="-6" y="-6" width="12" height="12" fill="none" stroke={C.blue} strokeWidth="0.8" />
            <rect x="-6" y="-6" width="12" height="12" fill="none" stroke={C.blue} strokeWidth="0.8" transform="rotate(45)" />
            <circle r="2" fill={C.saffron} />
          </g>
          <path d="M0 0l4 4M28 0l-4 4M0 28l4-4M28 28l-4-4" stroke={C.clay} strokeWidth="0.8" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}
