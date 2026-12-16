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
  if (h.tide !== v.tide) return 15;
  const since = v.tide === 'incoming' ? h.hoursSinceLow : h.hoursSinceHigh;
  const ideal = v.tideOffsetH ?? 2;
  return Math.max(35, 100 - Math.abs(since - ideal) * 18);
}

// Coast: swell that doesn't line up with the wind/run makes bumps hard to
// read. Small swell barely matters; aligned swell is fine at any size;
// large cross/opposing swell is the penalty.
export function swellScore(h: Hour): number {
  if (h.swellM < 0.3) return 95;
  const diff = Math.abs(((h.swellDir - h.windDir + 540) % 360) - 180); // 0 = aligned
  const misalignment = diff / 180; // 0..1
  const sizeFactor = Math.min(1, (h.swellM - 0.3) / 1.2); // full effect ~1.5m+
  return Math.round(100 - misalignment * sizeFactor * 75);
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
      : parts.direction * 0.35 + parts.strength * 0.3 + parts.tide * 0.35;
    // Weak wind can't be green no matter how perfect direction/tide are.
    if (h.windKn < v.minWindKn * 0.8) score = Math.min(score, 45);
    if (!best || score > best.score) best = { hour: h, score: Math.round(score), variantLabel: v.label, parts };
  }
  return best!;
}

export type Light = 'green' | 'amber' | 'red';
export const light = (score: number): Light => (score >= 70 ? 'green' : score >= 40 ? 'amber' : 'red');
