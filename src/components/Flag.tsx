/**
 * Small flags for the language pickers. Drawn as SVG because emoji flags show
 * as two letters on Windows. Arabic uses the Tunisian flag (the hotel's country).
 */
export type FlagCode = 'fr' | 'en' | 'ar' | 'de';

/** Points of a five-pointed star centred on (cx, cy), first point facing `angle` (degrees). */
function star(cx: number, cy: number, r: number, angle: number) {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = ((angle + i * 36) * Math.PI) / 180;
    const rr = i % 2 === 0 ? r : r * 0.382;
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
}

export default function Flag({ code, className = 'w-7 h-5' }: { code: FlagCode; className?: string }) {
  const common = {
    className: `${className} rounded-[3px] shrink-0 ring-1 ring-black/10 overflow-hidden`,
    preserveAspectRatio: 'xMidYMid slice',
    'aria-hidden': true,
  } as const;

  if (code === 'fr') {
    return (
      <svg viewBox="0 0 3 2" {...common}>
        <rect width="1" height="2" fill="#002654" />
        <rect x="1" width="1" height="2" fill="#fff" />
        <rect x="2" width="1" height="2" fill="#CE1126" />
      </svg>
    );
  }
  if (code === 'de') {
    return (
      <svg viewBox="0 0 5 3" {...common}>
        <rect width="5" height="1" fill="#000" />
        <rect y="1" width="5" height="1" fill="#DD0000" />
        <rect y="2" width="5" height="1" fill="#FFCE00" />
      </svg>
    );
  }
  if (code === 'ar') {
    return (
      <svg viewBox="0 0 1200 800" {...common}>
        <rect width="1200" height="800" fill="#E70013" />
        <circle cx="600" cy="400" r="200" fill="#fff" />
        <circle cx="600" cy="400" r="150" fill="#E70013" />
        <circle cx="640" cy="400" r="120" fill="#fff" />
        <polygon points={star(628, 400, 90, 180)} fill="#E70013" />
      </svg>
    );
  }
  // en: Union Jack
  return (
    <svg viewBox="0 0 60 30" {...common}>
      <clipPath id="flag-gb-t">
        <path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" />
      </clipPath>
      <rect width="60" height="30" fill="#012169" />
      <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" strokeWidth="6" />
      <path d="M0,0 L60,30 M60,0 L0,30" clipPath="url(#flag-gb-t)" stroke="#C8102E" strokeWidth="4" />
      <path d="M30,0 v30 M0,15 h60" stroke="#fff" strokeWidth="10" />
      <path d="M30,0 v30 M0,15 h60" stroke="#C8102E" strokeWidth="6" />
    </svg>
  );
}
