import type { Hour, SwellComponent } from './weather';
import type { SurfSpot, TidePreference } from './surf-spots';

// Surf-foil scoring, phase 1: a generic model driven entirely by the
// per-spot parameters in surf-spots.ts (Steven to tune/replace).
// Three parts, all 0–100, all piecewise-linear in their inputs so no
// small forecast change can cliff the score (the lesson from every
// downwind/dock-start scoring fix):
//
//   swell 55% — effective height (components aligned to the spot's
//               ideal direction window, combined by energy, scaled
//               by the spot's exposure), direction alignment, and
//               period. Height gates the part: perfect direction
//               and period can't make a ripple score well, and
//               oversize swell is gated the same way.
//   wind  30% — strength × direction relative to the spot's offshore
//               direction: glassy/light is best, offshore cleans it
//               up until strong offshore hold-up, cross-shore in
//               between, onshore chops it up fast.
//   tide  15% — height against the spot's preferred part of the
//               cycle (LINZ height, metres above chart datum).
//               Spots with no preference ('any' / strength 0) drop
//               the tide weight and swell/wind renormalise, rather
//               than a constant tide part flattening every hour.
//
// Two smooth ceilings keep the weighted sum honest, same idea as the
// downwind weak-wind ceiling: no swell or a howling onshore can't be
// green however perfect everything else is. Both ceilings are linear
// in their part score, so they never introduce a step.

export interface SurfScoredHour {
  hour: Hour;
  score: number; // 0–100
  parts: { swell: number; wind: number; tide: number };
  // Effective (aligned, exposure-scaled) swell height at the spot.
  effectiveSwellM: number;
  // Dominant aligned component, for display (direction/period).
  dominant: SwellComponent | null;
  windClass: WindClass;
}

export type WindClass = 'glassy' | 'offshore' | 'cross-offshore' | 'cross-shore' | 'cross-onshore' | 'onshore';

// Piecewise-linear interpolation over sorted [x, y] anchors, holding
// the end values outside the range. Every curve below is built from
// this so continuity is structural, not tuned per curve.
function curve(anchors: [number, number][], x: number): number {
  if (x <= anchors[0][0]) return anchors[0][1];
  for (let i = 1; i < anchors.length; i++) {
    if (x <= anchors[i][0]) {
      const [x0, y0] = anchors[i - 1];
      const [x1, y1] = anchors[i];
      return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return anchors[anchors.length - 1][1];
}

const clamp100 = (v: number) => Math.max(0, Math.min(100, v));

// Degrees outside a [min, max] window that may wrap past 360
// (0 = inside). Same geometry as downwind's direction window.
export function degreesOutsideWindow(dir: number, [min, max]: [number, number]): number {
  let best = Infinity;
  for (const d of [dir, dir + 360, dir - 360]) {
    if (d >= min && d <= max) return 0;
    best = Math.min(best, Math.abs(d - min), Math.abs(d - max));
  }
  return best;
}

// Smallest angle between two compass directions, 0–180.
export const angleDiff = (a: number, b: number): number =>
  Math.abs(((a - b + 540) % 360) - 180);

// How much of a swell component counts at this spot: full inside the
// ideal direction window, tapering to nothing 120° outside it. The
// tail is long and shallow on purpose: ending alignment at 90°
// dropped the total ~7 points across one 5° step there (the height
// gate and swell ceiling multiply the taper), and some wrap-around
// energy does reach a beach from well outside its best window.
const alignment = (outsideDeg: number): number =>
  curve([[0, 1], [30, 0.78], [60, 0.45], [90, 0.15], [120, 0]], outsideDeg);

// Height part from the spot's own thresholds: nothing at flat,
// "works from" is the borderline, ideal band full marks, fading
// through "max" to poor well beyond it. Anchors are built from the
// spot's numbers so editing surf-spots.ts moves the whole curve.
export function swellHeightScore(spot: SurfSpot, effectiveM: number): number {
  const { minM, idealMinM, idealMaxM, maxM } = spot.swellHeightM;
  // Anchor spacing keeps every slope ≤ ~160 points/metre at the
  // provisional thresholds, so 5 cm of forecast swell moves the
  // total by at most ~5 points — steep enough to rank, never a cliff.
  return clamp100(curve([
    [0, 0],
    [minM, 40],
    [idealMinM, 85],
    [(idealMinM + idealMaxM) / 2, 100],
    [idealMaxM, 92],
    [maxM, 45],
    [maxM * 1.5, 15],
  ], effectiveM));
}

// Direction part: 100 inside the ideal window, −1/° outside it
// (30° out = 70, 60° = 40, gone by 100°). Gentler than downwind's
// −2/°: a beach break still produces peaks on a swell somewhat
// outside its best window, it just gets smaller/less lined up —
// and the height gate already charges for the lost size via the
// alignment taper, so direction shouldn't double-charge at full rate.
export const swellDirectionScore = (outsideDeg: number): number =>
  clamp100(100 - outsideDeg);

// Period part: longer period = more energy and better-shaped waves
// for foiling at the same height. Full marks at the spot's ideal
// period, fading below it; unknown period (0 from the API) is
// neutral rather than scored as 0 s chop.
export function periodScore(spot: SurfSpot, periodS: number): number {
  if (periodS <= 0) return 70;
  const ideal = Math.max(6, spot.idealPeriodS);
  return clamp100(curve([
    [3, 30], [5, 50], [7, 70], [ideal, 100],
  ], periodS));
}

interface SwellParts {
  part: number;
  effectiveM: number;
  dominant: SwellComponent | null;
  outsideDeg: number; // dominant component's degrees outside ideal window
  periodS: number; // energy-weighted period of aligned components
}

function swellPart(spot: SurfSpot, h: Hour): SwellParts {
  // Primary + secondary swell only: wind wave is local chop, not the
  // wave being ridden (same exclusion as coast downwind scoring).
  const comps = h.swells.filter((c) => c.kind !== 'wind');
  if (!comps.length) {
    return { part: 0, effectiveM: 0, dominant: null, outsideDeg: 0, periodS: 0 };
  }
  const aligned = comps.map((c) => {
    const outside = degreesOutsideWindow(c.dir, spot.swellDirIdealDeg);
    return { c, outside, effM: c.heightM * alignment(outside) };
  });
  // Combined by energy like the Weather tab's combined swell, but on
  // aligned heights: a big misaligned component contributes little,
  // a small well-aligned one still counts for what it is.
  const effectiveM = Math.sqrt(aligned.reduce((a, x) => a + x.effM ** 2, 0)) * spot.swellScale;
  const dominant = aligned.reduce((a, b) => (b.effM > a.effM ? b : a), aligned[0]);
  // Period weighted by aligned energy; components with no period
  // reported don't drag the average toward a fake 0 s.
  const withPeriod = aligned.filter((x) => x.c.periodS > 0 && x.effM > 0);
  const periodS = withPeriod.length
    ? withPeriod.reduce((a, x) => a + x.c.periodS * x.effM ** 2, 0)
      / withPeriod.reduce((a, x) => a + x.effM ** 2, 0)
    : 0;

  const height = swellHeightScore(spot, effectiveM);
  const direction = swellDirectionScore(dominant.outside);
  const period = periodScore(spot, periodS);
  const weighted = height * 0.5 + direction * 0.3 + period * 0.2;
  // Height gate: direction/period can lift the part only a little
  // above what the size alone earns, so tiny-but-perfect and
  // huge-but-perfect both stay honest. Slope 0.9 (not >1) so the
  // gate doesn't steepen the height curve where it binds.
  const part = Math.min(weighted, height * 0.9 + 8);
  return { part: clamp100(part), effectiveM, dominant: dominant.c, outsideDeg: dominant.outside, periodS };
}

// Wind class from direction alone (strength handled separately):
// within 45° of offshore, within 45° of onshore, cross between,
// split at the diagonals. Below 3 kn direction barely matters, so
// it reads "glassy" whatever the compass says (3 kn, not 4: a
// rounded "4 kn (glassy)" beside the knots contradicted itself).
export function windClass(spot: SurfSpot, windKn: number, windDir: number): WindClass {
  if (windKn < 3) return 'glassy';
  const diff = angleDiff(windDir, spot.offshoreDirDeg); // 0 offshore, 180 onshore
  if (diff <= 45) return 'offshore';
  if (diff <= 80) return 'cross-offshore';
  if (diff <= 100) return 'cross-shore';
  if (diff <= 135) return 'cross-onshore';
  return 'onshore';
}

export function windScore(spot: SurfSpot, windKn: number, windDir: number): number {
  const diff = angleDiff(windDir, spot.offshoreDirDeg);
  // 0 = dead offshore, 0.5 = cross-shore, 1 = dead onshore. Cosine
  // so the penalty grows smoothly through the cross-shore angles
  // instead of stepping at the class boundaries above (the class is
  // a label; the score must not jump where the label flips).
  const onshoreExposure = (1 - Math.cos((diff * Math.PI) / 180)) / 2;
  // Onshore/cross penalty by strength: light air barely ruffles it,
  // 10 kn onshore is already poor, 20+ is blown out.
  const onshorePenalty = onshoreExposure * curve([
    [0, 0], [5, 10], [10, 38], [15, 62], [20, 80], [30, 92],
  ], windKn);
  // Strong offshore hold-up: past the spot's threshold the wind
  // starts holding faces up and blowing spray, worse the more
  // offshore it is. Cross/offshore strong wind also just makes
  // paddling and takeoffs hard, charged at a lower rate for all
  // directions past 20 kn.
  const offshorePenalty = (1 - onshoreExposure)
    * Math.min(42, Math.max(0, windKn - spot.strongOffshoreKn) * 2.4);
  const strongPenalty = Math.min(20, Math.max(0, windKn - 20) * 1.2);
  return clamp100(100 - onshorePenalty - offshorePenalty - strongPenalty);
}

// Preferred tide height as a fraction of the local range (chart
// datum ≈ 0 m, HAT = tideHatM — same scale as the Weather tide
// circle). 'any' has no target.
const TIDE_TARGET: Record<Exclude<TidePreference, 'any'>, number> = {
  low: 0.15, 'low-mid': 0.35, mid: 0.5, 'mid-high': 0.7, high: 0.9,
};

export function tideScore(spot: SurfSpot, h: Hour, tideHatM: number): number {
  if (spot.tidePreference === 'any' || spot.tideStrength <= 0) return 100;
  // Unknown tide state (99 sentinels): neutral, don't score a guess.
  if (h.hoursSinceLow >= 99 && h.hoursSinceHigh >= 99) return 75;
  const frac = Math.max(0, Math.min(1, h.seaLevelM / tideHatM));
  const dist = Math.abs(frac - TIDE_TARGET[spot.tidePreference]);
  // Full marks at the preferred height, fading with distance scaled
  // by how much this spot cares. At strength 1 the opposite end of
  // the cycle scores ~0–20; at 0.5 it still scores ~55–65, a
  // preference rather than a gate.
  return clamp100(100 - dist * 130 * spot.tideStrength);
}

export function scoreSurfSpot(spot: SurfSpot, h: Hour, tideHatM: number): SurfScoredHour {
  const swell = swellPart(spot, h);
  const wind = windScore(spot, h.windKn, h.windDir);
  const tide = tideScore(spot, h, tideHatM);
  const tideCounts = spot.tidePreference !== 'any' && spot.tideStrength > 0;
  const weighted = tideCounts
    ? swell.part * 0.55 + wind * 0.3 + tide * 0.15
    : (swell.part * 0.55 + wind * 0.3) / 0.85;
  // Ceilings: flat or blown-out can't be green on the other parts'
  // strength. Linear in the part, so no step where they bite.
  const swellCeiling = 25 + swell.part * 0.75;
  const windCeiling = 35 + wind * 0.65;
  const score = Math.round(clamp100(Math.min(weighted, swellCeiling, windCeiling)));
  return {
    hour: h,
    score,
    parts: { swell: swell.part, wind, tide },
    effectiveSwellM: swell.effectiveM,
    dominant: swell.dominant,
    windClass: windClass(spot, h.windKn, h.windDir),
  };
}

// --- Honest labels -------------------------------------------------
// Words derive from the same geometry/thresholds the score uses, so
// a label can never contradict the numbers beside it (Steven's rule
// from the downwind direction labels).

export function swellSizeWord(spot: SurfSpot, effectiveM: number): string {
  const { minM, idealMinM, idealMaxM, maxM } = spot.swellHeightM;
  if (effectiveM < minM * 0.6) return 'too small';
  if (effectiveM < minM) return 'small';
  if (effectiveM < idealMinM) return 'workable size';
  if (effectiveM <= idealMaxM) return 'ideal size';
  if (effectiveM <= maxM) return 'big';
  return 'too big';
}

export function swellDirectionWord(outsideDeg: number): string {
  if (outsideDeg === 0) return 'inside ideal window';
  if (outsideDeg <= 15) return 'just outside ideal window';
  if (outsideDeg <= 40) return 'outside ideal window';
  return 'well outside ideal window';
}

export function tideWord(spot: SurfSpot, h: Hour, tideHatM: number): string {
  if (spot.tidePreference === 'any' || spot.tideStrength <= 0) return 'any tide';
  if (h.hoursSinceLow >= 99 && h.hoursSinceHigh >= 99) return 'tide unknown';
  const frac = Math.max(0, Math.min(1, h.seaLevelM / tideHatM));
  const dist = Math.abs(frac - TIDE_TARGET[spot.tidePreference]);
  const pref = spot.tidePreference.replace('-', ' to ');
  if (dist <= 0.15) return `near preferred ${pref} tide`;
  if (dist <= 0.35) return `off preferred ${pref} tide`;
  return `wrong end of tide (prefers ${pref})`;
}
