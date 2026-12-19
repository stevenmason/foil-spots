import type { Run, RunVariant } from './runs';
import type { Hour } from './weather';

export interface ScoredHour {
  hour: Hour;
  score: number; // 0-100
  variantLabel?: string;
  parts: { direction: number; strength: number; tide: number; swell: number };
}

// Angular distance handling windows that wrap past 360 (windMax may exceed 360).
function inWindow(dir: number, min: number, max: number): number {
  // returns degrees outside window (0 = inside)
  const candidates = [dir, dir + 360, dir - 360];
  let best = Infinity;
  for (const d of candidates) {
    if (d >= min && d <= max) return 0;
    best = Math.min(best, Math.abs(d - min), Math.abs(d - max));
  }
  return best;
}

function directionScore(dir: number, v: RunVariant): number {
  const outsideOpt = inWindow(dir, v.windOptMin, v.windOptMax);
  if (outsideOpt === 0) return 100;
  const outsideWin = inWindow(dir, v.windMin, v.windMax);
  if (outsideWin === 0) return 100 - Math.min(40, outsideOpt * 1.2);
  return Math.max(0, 60 - outsideWin * 2);
}

function strengthScore(kn: number, minKn: number): number {
  if (kn < minKn * 0.6) return Math.max(0, (kn / (minKn * 0.6)) * 30);
  if (kn < minKn) return 30 + ((kn - minKn * 0.6) / (minKn * 0.4)) * 40;
  if (kn <= minKn + 10) return 70 + ((kn - minKn) / 10) * 30;
  return Math.max(70, 100 - (kn - minKn - 10) * 1.5); // very strong = harder
}

function tideScore(h: Hour, v: RunVariant): number {
  if (v.tide === 'any') return 80;
  // No extremum before this hour in the sea-level series (both
  // hoursSince* are the 99 sentinel): direction is unknown, so score
  // neutrally instead of penalising a guessed direction as "wrong tide".
  if (h.hoursSinceLow >= 99 && h.hoursSinceHigh >= 99) return 80;
  if (h.tide !== v.tide) {
    // Ramp in from slack water instead of switching straight to 5 at
    // the turn: the hour before high (correct tide, far from ideal)
    // floors at 35, so an instant 5 — plus the instant 0.55 scale
    // below — dropped a perfect-wind harbour run ~71 → 32 in one hour
    // while the current was still near zero. At the turn itself the
    // tide part matches that 35 floor; by 2h after it, the wrong
    // current is established and the part reaches 5 as before.
    const sinceTurn = v.tide === 'incoming' ? h.hoursSinceHigh : h.hoursSinceLow;
    return Math.max(5, 35 - 15 * sinceTurn);
  }
  const since = v.tide === 'incoming' ? h.hoursSinceLow : h.hoursSinceHigh;
  const ideal = v.tideOffsetH ?? 2;
  return Math.max(35, 100 - Math.abs(since - ideal) * 18);
}

// Coast: swell that doesn't line up with the wind/run makes bumps hard to
// read. Even small misaligned swell costs something; large cross/opposing
// swell is heavily penalised. Aligned swell is fine at any size.
// Multiple components: the worst dominates, others add a smaller penalty.
// Wind wave is aligned with the wind by definition, so it never penalises.
function componentScore(heightM: number, dir: number, windDir: number): number {
  const diff = Math.abs(((dir - windDir + 540) % 360) - 180); // 0 = aligned
  const misalignment = diff / 180;
  const penalty = misalignment * (30 + 55 * Math.min(1, heightM / 1.2));
  return Math.max(5, Math.round(100 - penalty));
}

export function swellScore(h: Hour): number {
  const scores = h.swells
    .filter((c) => c.kind !== 'wind')
    .map((c) => componentScore(c.heightM, c.dir, h.windDir))
    .sort((a, b) => a - b);
  if (!scores.length) return 95;
  let combined = scores[0];
  for (const extra of scores.slice(1)) combined -= (100 - extra) * 0.3;
  return Math.max(5, Math.round(combined));
}

export function scoreRun(run: Run, h: Hour): ScoredHour {
  let best: ScoredHour | null = null;
  for (const v of run.variants) {
    const parts = {
      direction: directionScore(h.windDir, v),
      strength: strengthScore(h.windKn, v.minWindKn),
      tide: tideScore(h, v),
      swell: swellScore(h),
    };
    // Coast: tide irrelevant, swell alignment matters.
    // Harbour: tide is key — wind against tide stacks the bumps up.
    let score = run.area === 'coast'
      ? parts.direction * 0.45 + parts.strength * 0.35 + parts.swell * 0.2
      : parts.direction * 0.3 + parts.strength * 0.25 + parts.tide * 0.45;
    // Wrong tide in the harbour kills it: no wind-against-tide, no stacked
    // bumps, whatever the wind is doing. Scale rather than cap, so a
    // wrong-tide hour still ranks by its wind instead of every such hour
    // piling up at one flat number (and 40 was still amber).
    if (run.area === 'harbour' && v.tide !== 'any' && h.tide !== v.tide
      && !(h.hoursSinceLow >= 99 && h.hoursSinceHigh >= 99)) {
      // Same slack-water ramp as tideScore: full 0.55 only once the
      // wrong current has had 2h to establish, none at the turn itself.
      const sinceTurn = v.tide === 'incoming' ? h.hoursSinceHigh : h.hoursSinceLow;
      score *= 1 - 0.45 * Math.min(1, sinceTurn / 2);
    }
    // Weak wind can't be green no matter how perfect direction/tide are.
    // The ceiling rises smoothly with wind relative to the run's minimum
    // (55 at 80% of minimum, 85 at the minimum itself, gone by 120%), so
    // hours don't pile up at one flat number and there's no cliff where
    // the cap used to switch off at 80% — Maketu jumped 55 → 88 between
    // 11.9 and 12.0 kn despite needing 15.
    const windRatio = h.windKn / v.minWindKn;
    if (windRatio < 1.2) {
      const ceiling = windRatio < 0.8
        ? 20 + (windRatio / 0.8) * 35
        : windRatio < 1
          ? 55 + (windRatio - 0.8) * 150
          : 85 + (windRatio - 1) * 75;
      score = Math.min(score, ceiling);
    }
    if (!best || score > best.score) best = { hour: h, score: Math.round(score), variantLabel: v.label, parts };
  }
  return best!;
}

export type Light = 'green' | 'amber' | 'red';
export const light = (score: number): Light => (score >= 70 ? 'green' : score >= 40 ? 'amber' : 'red');
