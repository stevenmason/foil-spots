import { cssVar, type TokenName } from './theme';
import type { Hour } from './weather';

// Shared condition display helpers (Weather circles,
// tooltips): one compass/arrow/tide implementation so every surface
// describes the same forecast the same way.

export const compass = (deg: number) =>
  ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][
    Math.round((((deg % 360) + 360) % 360) / 22.5) % 16
  ];

export const ft = (m: number) => `${(m * 3.28084).toFixed(1)} ft`;
// Period is 0 when Open-Meteo omits it; "@ 0s" would read as data.
export const periodText = (s: number) => (s > 0 ? ` @ ${Math.round(s)}s` : '');

// THE direction arrow — one geometry for every surface (card meta,
// tooltips, map popups, Weather KPI circles, swell detail, live
// harbour rows, by-hour graphs), so a style change here updates all
// of them (Steven, 24 Dec 2026). Thin stroke arrow from the Dec 2026
// weather mockup, pointing where the wind/swell is heading
// (from-direction + 180). Size is the only per-surface variant.
//
// Length/opacity scale with strength: a light arrow is smaller AND
// fainter, a strong one larger and full-strength — the stroke
// scales with the glyph, so weight follows too. The low end is
// deliberately subtle (3 kn ≈ 0.68x at 46% opacity) but never
// vanishes: direction is always paired with compass text, and the
// chevron stays readable at inline text size.
const ARROW_PATH = 'M12 20.5 V3.5 M5.5 10 L12 3.5 L18.5 10';
export const arrowScaleOpacity = (strength: number, max: number) => {
  const r = Math.max(0, Math.min(1, strength / max));
  return { scale: 0.62 + r * 0.58, opacity: 0.4 + r * 0.6 };
};

// The glyph alone, for embedding in an existing SVG (by-hour
// graphs): centred on the origin, pointing up, colour inherited
// from the parent's `color`.
export function DirArrowGlyph() {
  return (
    <path d={ARROW_PATH} transform="translate(-12 -12)" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  );
}

export function DirArrow({ fromDeg, strength, max, token, size = 22 }: {
  fromDeg: number; strength: number; max: number; token: TokenName; size?: number;
}) {
  const { scale, opacity } = arrowScaleOpacity(strength, max);
  return (
    <svg className="dir-arrow" width={size} height={size} viewBox="0 0 24 24" aria-hidden
      style={{ transform: `rotate(${(fromDeg + 180) % 360}deg) scale(${scale})`, opacity, color: cssVar(token) }}>
      <path d={ARROW_PATH} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// The same arrow as an HTML string for the imperative strip
// tooltip / map popup builders, sharing the one geometry above
// instead of each inlining their own copy.
export const dirArrowSvg = (fromDeg: number, strength: number, max: number, token: TokenName) => {
  const { scale, opacity } = arrowScaleOpacity(strength, max);
  return `<svg class="dir-arrow" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" style="transform:rotate(${(fromDeg + 180) % 360}deg) scale(${scale});opacity:${opacity};color:${cssVar(token)}"><path d="${ARROW_PATH}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
};

// Tide as a circle whose background fills to tide height with a wave top.
export function TideCircle({ levelM, tide, clipId, hatM }: {
  levelM: number; tide: 'incoming' | 'outgoing'; clipId: string; hatM: number;
}) {
  // levelM is metres above chart datum; LAT ≈ 0, HAT ≈ hatM
  // (Tauranga 2.2 m, Wellington 1.95 m).
  const pct = Math.max(4, Math.min(96, (levelM / hatM) * 100));
  const y = 56 - (pct / 100) * 56;
  return (
    <span className="kpi-icon tide-circle" aria-hidden>
      <svg viewBox="0 0 56 56" width="56" height="56">
        <defs><clipPath id={clipId}><circle cx="28" cy="28" r="28" /></clipPath></defs>
        <g clipPath={`url(#${clipId})`}>
          <path className="tide-wave" d={`M0 ${y} Q 14 ${y - 5} 28 ${y} T 56 ${y} V56 H0 Z`} />
        </g>
      </svg>
      <span className="tide-circle-arrow">{tide === 'incoming' ? '▲' : '▼'}</span>
    </span>
  );
}

// hoursSinceLow/High is fractional (harmonic turning points) and 99
// only as an unknown sentinel; never show that sentinel to the user.
export const tideSince = (h: Hour): string | null => {
  const since = h.tide === 'incoming' ? h.hoursSinceLow : h.hoursSinceHigh;
  return since >= 99 ? null : `~${Math.round(since)}h after ${h.tide === 'incoming' ? 'low' : 'high'}`;
};

// Both sentinels set means no tide extremum precedes this hour, so
// the direction itself is a default guess, not data — don't present
// it as fact.
export const tideKnown = (h: Hour): boolean => h.hoursSinceLow < 99 || h.hoursSinceHigh < 99;

// Live harbour link-out, target from the location config. With
// cacheBust, stamp the click time on the href: the source
// regenerates that image every few minutes at a fixed URL, and
// without the stamp the browser can serve a cached copy and
// "live" quietly goes stale.
export function LiveHarbourLink({ href, cacheBust, className = 'jump-link', label = 'Live harbour data ↗' }: {
  href: string; cacheBust?: boolean; className?: string; label?: string;
}) {
  return (
    <a className={className} href={href} target="_blank" rel="noreferrer"
      onClick={cacheBust ? (e) => { e.currentTarget.href = `${href}?t=${Date.now()}`; } : undefined}>
      {label}
    </a>
  );
}
