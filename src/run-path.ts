// Display geometry for downwind run lines: smoothing, plus a small
// lateral offset for runs whose lines overlap another run's.
//
// Smoothing is Chaikin corner-cutting on a densified path. It was
// chosen over a spline (Catmull-Rom/Bezier) because it can never
// overshoot the original polyline — the smoothed line stays inside
// the corridor of the source line, so a bend around a headland
// rounds the corner instead of bulging onto land. Measured across
// every Tauranga/Wellington run, the smoothed line never strays
// more than ~55 m from the source polyline, and the endpoints
// (start/finish) are preserved exactly.
//
// The offset is in screen pixels, converted through the map's
// current metres-per-pixel, so the separation between overlapping
// lines looks the same at every zoom instead of growing into a
// fake detour when zoomed in (a fixed-metres offset would be
// ~90 px at street zoom). It tapers to zero at both ends, so the
// start marker and the finish stay on the true endpoints and
// offset lines converge where they genuinely share a beach.

export type LatLng = [number, number];

const EARTH_R = 6371000;
const rad = (deg: number): number => (deg * Math.PI) / 180;

// Local equirectangular projection to metres around the path's mean
// latitude — plenty accurate at run scale (a few km), and keeps the
// geometry maths in plain Euclidean terms.
interface Projector {
  toM: (p: LatLng) => [number, number];
  toLatLng: (p: [number, number]) => LatLng;
}

const projector = (path: LatLng[]): Projector => {
  const lat0 = path.reduce((s, p) => s + p[0], 0) / path.length;
  const kx = rad(1) * EARTH_R * Math.cos(rad(lat0));
  const ky = rad(1) * EARTH_R;
  return {
    toM: ([lat, lng]) => [lng * kx, lat * ky],
    toLatLng: ([x, y]) => [y / ky, x / kx],
  };
};

// Subdivide long segments so Chaikin's corner rounding has a
// consistent radius (~a quarter of the local point spacing)
// instead of starting kilometres before a bend on a long segment
// and finishing metres after it on a short one.
const densify = (pts: [number, number][], maxSegM = 500): [number, number][] => {
  const out: [number, number][] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(d / maxSegM));
    for (let j = 1; j <= n; j++) {
      out.push([a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]);
    }
  }
  return out;
};

const chaikin = (pts: [number, number][], iterations = 3, cut = 0.25): [number, number][] => {
  let p = pts;
  for (let k = 0; k < iterations; k++) {
    const out: [number, number][] = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i];
      const b = p[i + 1];
      out.push([a[0] + (b[0] - a[0]) * cut, a[1] + (b[1] - a[1]) * cut]);
      out.push([a[0] + (b[0] - a[0]) * (1 - cut), a[1] + (b[1] - a[1]) * (1 - cut)]);
    }
    out.push(p[p.length - 1]);
    p = out;
  }
  return p;
};

const smoothM = (path: LatLng[]): { pts: [number, number][]; proj: Projector } => {
  const proj = projector(path);
  return { pts: chaikin(densify(path.map(proj.toM))), proj };
};

/** Smoothed display line for a run path; endpoints exact. */
export const smoothPath = (path: LatLng[]): LatLng[] => {
  if (path.length < 2) return path;
  const { pts, proj } = smoothM(path);
  return pts.map(proj.toLatLng);
};

/** Point at an arc-length fraction of a path (0 start, 1 finish),
 *  so label anchors and a run's representative point spread evenly
 *  along the line whatever the waypoint spacing. */
export const pathPointAtFraction = (path: LatLng[], f: number): LatLng => {
  const seg: number[] = [];
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const d = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    seg.push(d); total += d;
  }
  let want = total * f;
  for (let i = 0; i < seg.length; i++) {
    if (want <= seg[i] || i === seg.length - 1) {
      const t = seg[i] ? Math.min(1, want / seg[i]) : 0;
      return [path[i][0] + (path[i + 1][0] - path[i][0]) * t,
        path[i][1] + (path[i + 1][1] - path[i][1]) * t];
    }
    want -= seg[i];
  }
  return path[path.length - 1];
};

/** Ground metres per screen pixel at a latitude/zoom (Web Mercator). */
export const metersPerPixel = (lat: number, zoom: number): number =>
  (156543.03392 * Math.cos(rad(lat))) / 2 ** zoom;

// Offset ramps in/out over this fraction of the run's length at
// each end, so the line leaves and arrives on its true endpoints.
// Kept short by default: the Seatoun overlap is only the last
// ~2 km of a 12 km run, and a longer taper would shrink the
// separation (and with it, which line a tap lands on) over most
// of that stretch. A run can declare a longer `mapOffsetTaper`
// when the shore curves back toward the lane near an endpoint
// (Kinloch's lane fans out from the shared Four Mile finish
// instead of cutting across the Rangatira/Acacia peninsula).
const TAPER_FRACTION = 0.06;

// Ground-distance cap on the offset. Pixel separation is the
// point, but zoomed far out even a 9 px offset grows into a
// multi-km fake detour (Kinloch at z8 drew over land). Capping
// the metres lets lanes compress when zoomed out instead; the
// cap only bites below z9, so separation is unchanged at every
// practical zoom.
const MAX_OFFSET_M = 3200;

const smoothstep = (t: number): number => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

/**
 * The line to draw for a run on the main map: smoothed, and shifted
 * sideways by `mapOffsetPx` screen pixels when the run declares
 * one. Positive offset is to the left of the direction of travel
 * (for both Wellington cases that is the harbour/water side:
 * Petone → Seatoun shifts east off the Kau Bay line, Eastbourne →
 * Petone shifts west off its own reverse). Recompute on zoom so
 * the pixel separation holds; the hit line must use the same
 * result so taps land on the line the user sees.
 */
export const displayPath = (
  run: { path: LatLng[]; mapOffsetPx?: number; mapOffsetTaper?: number },
  mPerPx: number,
): LatLng[] => {
  const smoothed = smoothPath(run.path);
  const offsetPx = run.mapOffsetPx ?? 0;
  if (!offsetPx || smoothed.length < 3) return smoothed;
  const proj = projector(smoothed);
  const pts = smoothed.map(proj.toM);
  // Arc-length fraction per point, for the end taper.
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  const total = cum[cum.length - 1] || 1;
  const offsetM = Math.sign(offsetPx) * Math.min(Math.abs(offsetPx) * mPerPx, MAX_OFFSET_M);
  const taperFraction = run.mapOffsetTaper ?? TAPER_FRACTION;
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    // Left of travel: rotate heading (east, north) by +90°.
    const nx = -dy / len;
    const ny = dx / len;
    const frac = cum[i] / total;
    const taper = smoothstep(Math.min(frac, 1 - frac) / taperFraction);
    return proj.toLatLng([p[0] + nx * offsetM * taper, p[1] + ny * offsetM * taper]);
  });
};
