// Design tokens live in styles.css (:root) — that is the single source
// of truth. DOM/SVG code should reference them with cssVar() so a theme
// change in one place flows everywhere. Leaflet and canvas can't use
// var(), so resolveToken()/tokenAlpha() read the computed token value
// instead of duplicating hex codes in TypeScript.
export type TokenName =
  | 'bg' | 'white' | 'accent-2' | 'muted-2'
  | 'green' | 'amber' | 'red'
  | 'swell-primary' | 'swell-secondary' | 'swell-wind'
  | 'particle-halo' | 'shadow';

/** var() reference for inline styles (SVG fill via currentColor, etc.). */
export const cssVar = (name: TokenName): string => `var(--${name})`;

// Tokens are static for the life of the page, so cache the computed
// values — canvas code asks for these every frame.
const cache = new Map<TokenName, string>();

/** Concrete token value (e.g. "#2ecc71") for Leaflet/canvas. */
export function resolveToken(name: TokenName): string {
  let value = cache.get(name);
  if (value === undefined) {
    value = getComputedStyle(document.documentElement)
      .getPropertyValue(`--${name}`)
      .trim();
    cache.set(name, value);
  }
  return value;
}

/** Token colour at a given opacity, as an rgba() string for canvas. */
export function tokenAlpha(name: TokenName, alpha: number): string {
  const hex = resolveToken(name).replace('#', '');
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/** Score traffic-light → token, shared by list, mini maps and map lines
 *  so "amber" is the same amber everywhere. */
export const scoreToken = (light: 'green' | 'amber' | 'red'): TokenName => light;
