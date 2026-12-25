import type { Run, RunVariant } from './runs';
import type { Hour } from './weather';

export interface ScoredHour {
  hour: Hour;
  score: number; // 0-100
  // The variant that produced this score, kept so the "why" text can
  // name its actual ideal direction range instead of vaguely referring
  // to an "ideal window" the reader can't see.
  variant: RunVariant;
  variantLabel?: string;
  parts: { direction: number; strength: number; tide: number; swell: number };
}

// Angular distance handling windows that wrap past 360 (windMax may
// exceed 360, and a reverse window can sit wholly past it).
function inWindow(dir: number, min: number, max: number): number {
  // returns degrees outside window (0 = inside)
  const candidates = [dir, dir + 360, dir - 360, dir + 720, dir - 720];
  let best = Infinity;
  for (const d of candidates) {
    if (d >= min && d <= max) return 0;
    best = Math.min(best, Math.abs(d - min), Math.abs(d - max));
  }
  return best;
}

// How a wind direction sits against a variant's ideal (optimal) range,
// for display: degrees outside it (0 = inside) and the range itself
// normalised for reading — a range stored as 355–375 (wrapping past
// north) displays as 355–15, while one ending exactly at 360 stays 360
// rather than collapsing to a confusing 0.
export function directionVsIdeal(dir: number, v: RunVariant): {
  outsideDeg: number; idealMin: number; idealMax: number;
} {
  const norm = (x: number) => ((x % 360) + 360) % 360;
  const idealMax = norm(v.windOptMax) || (v.windOptMax > 0 ? 360 : 0);
  return {
    outsideDeg: inWindow(dir, v.windOptMin, v.windOptMax),
    idealMin: norm(v.windOptMin),
    idealMax,
  };
}

// Direction score is a standard rule for every run, based only on how
// far the wind sits outside the variant's ideal (optimal) range:
// 100 inside, −2 points/° to 20° out (60), then −1.5 points/°
// (30° out = 45, 45° out = 22.5, zero by 60°). The previous −1.2/°
// with a 60 floor inside the wider window was too generous — 12°
// outside ideal still scored ~86 and read as "ideal". The wider
// window still matters as a
// hard edge: beyond it an extra −0.5 points/° applies, so a
// land-blocked side (window edge close to the ideal range) falls
// faster than an open side, preserving the Spot Guide's asymmetry
// without per-run tuning. The extra term is zero at the window edge,
// so there is no cliff there.
export function directionScore(dir: number, v: RunVariant): number {
  const outsideOpt = inWindow(dir, v.windOptMin, v.windOptMax);
  const base = outsideOpt <= 20
    ? 100 - outsideOpt * 2
    : 60 - (outsideOpt - 20) * 1.5;
  const outsideWin = inWindow(dir, v.windMin, v.windMax);
  return Math.max(0, base - outsideWin * 0.5);
}

// Word for the direction why-text, from geometry rather than the part
// score, so the label can never contradict the degrees beside it
// ("ideal — 12° outside ideal" was the old partWord behaviour).
export function directionWord(outsideDeg: number): string {
  if (outsideDeg === 0) return 'ideal';
  if (outsideDeg <= 5) return 'good';
  if (outsideDeg <= 20) return 'okay';
  return 'poor';
}

// Steven's wind bands (21 Dec 2026), checked against published
// downwind advice (AFS: 15–25 kn ideal; Uni-Foil: 12–15 light,
// 20–25 ideal experienced, 25+ expert): 15–25 ideal, 12–15 and 25+
// good, 10–12 okay, 8–10 light, below 8 bad. Anchors are for a
// typical run (minWindKn 12); runs needing more wind shift the whole
// curve by (minWindKn − 12), so Tongaroa (20, "needs 20+ kn to be
// really good") reads ideal at 23–33 kn and Speed Creek (18) at
// 21–31 kn. Piecewise-linear between anchors: no cliffs, and no
// flat floor in the usable range (the old curve gave a 12 kn run
// only 79 at 15 kn and didn't reach 100 until 22 kn, underrating
// the ideal band). Beyond 30 kn the −2/kn slope simply continues
// (40 kn = 65, still "good" but harder), floored at 0.
const STRENGTH_ANCHORS: [number, number][] = [
  [0, 0], [4, 15], [8, 35], [10, 55], [12, 75],
  [15, 90], [20, 100], [25, 95], [30, 85],
];

export function strengthScore(kn: number, minKn: number): number {
  const eff = kn - (minKn - 12); // wind relative to a typical run
  if (eff <= 0) return 0;
  for (let i = 1; i < STRENGTH_ANCHORS.length; i++) {
    const [x1, y1] = STRENGTH_ANCHORS[i];
    if (eff <= x1) {
      const [x0, y0] = STRENGTH_ANCHORS[i - 1];
      return y0 + ((eff - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return Math.max(0, 85 - (eff - 30) * 2);
}

// Word for the strength why-text, from Steven's bands (on the same
// shifted wind the score uses) rather than the part score, so the
// label matches the knots beside it: 15 kn is "ideal" even though
// the part is 90, and 26 kn is "good" even though the part is 93.
export function strengthWord(kn: number, minKn: number): string {
  const eff = kn - (minKn - 12);
  if (eff < 8) return 'bad';
  if (eff < 10) return 'light';
  if (eff < 12) return 'okay';
  if (eff < 15) return 'good';
  if (eff <= 25) return 'ideal';
  return 'good';
}

// Weak-wind ceiling anchors, on the same shifted wind as the
// strength curve (eff = kn − (minWindKn − 12)), so a run needing
// more wind borders on green proportionally later: typical run at
// 11 kn, min-15 runs at 14 kn, Speed Creek (18) at 17 kn, Tongaroa
// (20) at 19 kn. Steven (21 Dec 2026): with perfect direction and
// tide/swell, 11 kn should border on green — so the ceiling crosses
// the 70 green boundary exactly there, while 8–10 kn ("light"/
// "okay") stay clearly amber even when everything else is perfect.
// Gone (100) at 15 kn effective, where the ideal band starts.
// Piecewise-linear with slopes of 3.5–8 points/kn: the old
// ratio-based ceiling rose 12.5 points/kn between 80–100% of the
// minimum (10 kn = 60, 11 kn = 72.5, 12 kn = 85), nearly a cliff
// across the very range Steven was reading. Below 0 effective the
// 3.5/kn slope continues to a 0 floor, so very weak wind on a
// high-minimum run (Tongaroa at 8 kn, eff 0) caps at 18, not amber.
const CEILING_ANCHORS: [number, number][] = [
  [0, 18], [4, 32], [6, 42], [8, 52], [10, 64],
  [11, 70], [12, 78], [13, 86], [14, 93], [15, 100],
];

export function weakWindCeiling(kn: number, minKn: number): number {
  const eff = kn - (minKn - 12);
  if (eff <= 0) return Math.max(0, 18 + eff * 3.5);
  for (let i = 1; i < CEILING_ANCHORS.length; i++) {
    const [x1, y1] = CEILING_ANCHORS[i];
    if (eff <= x1) {
      const [x0, y0] = CEILING_ANCHORS[i - 1];
      return y0 + ((eff - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return 100;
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
  const curve = Math.max(35, 100 - Math.abs(since - ideal) * 18);
  // Ramp in from slack water on this side of the turn too. The
  // wrong-tide ramp above smooths correct→wrong (the hour after high
  // matches the hour before it), but wrong→correct still cliffed:
  // established wrong tide floors the part at 5, then the turn hour
  // itself scored 64 (ideal +2h) or 82 (ideal +1h) while the current
  // was still near zero — Sulphur Point jumped 26 → 83 between 9am
  // and the 10am low on 21 Dec 2026, Matakana 29 → 91. Starting the
  // part at that same 5 and reaching the curve at the variant's
  // ideal offset keeps the peak score and timing exactly as taught;
  // only the slack hour(s) before ideal stop reading as green.
  if (ideal > 0 && since < ideal) return 5 + (curve - 5) * (since / ideal);
  return curve;
}

// Word for the tide why-text. Inside the slack ramp (correct
// direction, current still building toward the ideal offset) the
// part is low because the current hasn't built yet, not because
// the tide is wrong — so the word must never be "wrong" there.
// Near the turn itself it is "slack": the threshold is the same
// 0.5h boundary tideSince rounds at, so "slack" always sits beside
// "~0h after low/high" and a part-score word beside "~1h"+. The
// old exact-zero check (since === 0) only ever fired with the
// modelled tide's whole-hour offsets; LINZ fractional hours put
// the first forecast hour after a turn at e.g. 0.11h, which read
// "Tide wrong — incoming, ~0h after low (current still building
// after slack)".
export function tideWord(part: number, building: boolean, sinceH: number): string {
  if (building && sinceH <= 0.5) return 'slack';
  if (part >= 80) return 'ideal';
  if (part >= 60) return 'good';
  if (part >= 40) return 'okay';
  if (part >= 20 || building) return 'poor';
  return 'wrong';
}

// Coast: swell that doesn't line up with the wind/run makes bumps hard to
// read. Even small misaligned swell costs something; large cross/opposing
// swell is heavily penalised. Aligned swell is fine at any size.
// Multiple components: the worst dominates, others add a smaller penalty.
// Wind wave is aligned with the wind by definition, so it never penalises.
// Exported so the "why" text in Downwind ranks components by the same
// penalty that actually cost the points, instead of a copy of the formula.
export function swellComponentPenalty(heightM: number, dir: number, windDir: number): number {
  const diff = Math.abs(((dir - windDir + 540) % 360) - 180); // 0 = aligned
  const misalignment = diff / 180;
  // The flat 30-point base is what makes even small misaligned swell
  // cost, but applied in full at any height it cliffed at the 0.02 m
  // component filter in weather.ts: 0.020 m opposing swell was dropped
  // (swell score 95), 0.021 m scored 69 — ~5 points off a coast run's
  // total for 1 mm — and 2 cm scored almost the same as 10 cm. Ramp
  // the base in with height, reaching full at 0.2 m; at and above
  // 0.2 m scores are exactly as before.
  const base = 30 * Math.min(1, heightM / 0.2);
  return misalignment * (base + 55 * Math.min(1, heightM / 1.2));
}

function componentScore(heightM: number, dir: number, windDir: number): number {
  return Math.max(5, Math.round(100 - swellComponentPenalty(heightM, dir, windDir)));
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
    // Lake: neither tide nor ocean swell exists — direction and
    // strength only, coast weights renormalised without swell
    // (0.45/0.8, 0.35/0.8) so a lake score means the same as a
    // coast score in the same wind.
    // Harbour: tide is key — wind against tide stacks the bumps up.
    // Harbour tide weight is per-variant (default 0.45 Tauranga;
    // Wellington 0.2, small range). Direction/strength split the
    // remainder in their usual 30:25 ratio, so Tauranga scores are
    // unchanged.
    const tideW = v.tideWeight ?? 0.45;
    let score = run.area === 'lake'
      ? parts.direction * 0.5625 + parts.strength * 0.4375
      : run.area === 'coast'
      ? parts.direction * 0.45 + parts.strength * 0.35 + parts.swell * 0.2
      : parts.direction * ((1 - tideW) * 0.3 / 0.55)
        + parts.strength * ((1 - tideW) * 0.25 / 0.55)
        + parts.tide * tideW;
    // Wrong tide in the harbour kills it: no wind-against-tide, no stacked
    // bumps, whatever the wind is doing. Scale rather than cap, so a
    // wrong-tide hour still ranks by its wind instead of every such hour
    // piling up at one flat number (and 40 was still amber).
    if (run.area === 'harbour' && v.tide !== 'any' && h.tide !== v.tide
      && !(h.hoursSinceLow >= 99 && h.hoursSinceHigh >= 99)) {
      // Same slack-water ramp as tideScore: full 0.55 only once the
      // wrong current has had 2h to establish, none at the turn itself.
      const sinceTurn = v.tide === 'incoming' ? h.hoursSinceHigh : h.hoursSinceLow;
      // Wrong-tide scale depth follows the tide weight: full 0.55 at
      // Tauranga's 0.45, gentler where tide carries less of the score.
      score *= 1 - tideW * Math.min(1, sinceTurn / 2);
    }
    // Mirror image on the way back: the 0.55 scale must also ramp
    // *out* after the turn into the correct tide, or removing it in
    // one step re-creates half the cliff even with the tide part
    // ramped above (perfect wind: 31 just before low, 57 at low).
    // Same progress as the part ramp, so at slack the total matches
    // the established-wrong-tide hour before the turn exactly, and
    // by the ideal offset the scale is gone.
    if (run.area === 'harbour' && v.tide !== 'any' && h.tide === v.tide
      && !(h.hoursSinceLow >= 99 && h.hoursSinceHigh >= 99)) {
      const since = v.tide === 'incoming' ? h.hoursSinceLow : h.hoursSinceHigh;
      const ideal = v.tideOffsetH ?? 2;
      if (ideal > 0 && since < ideal) score *= (1 - tideW) + tideW * (since / ideal);
    }
    // Weak wind can't be green no matter how perfect direction/tide
    // are — until 11 kn effective, where Steven wants it bordering
    // on green (see CEILING_ANCHORS). Kept alongside his strength
    // curve rather than removed as double-penalising: strength is
    // only 25% (harbour) / 35% (coast) of the total, so the curve
    // alone lets perfect direction+tide make 8 kn ("light") score
    // ~84 harbour / ~77 coast — green in wind that won't form
    // bumps. The ceiling is the gate that keeps the total honest at
    // the weak end (typical run, perfect else: 8 kn 52, 10 kn 64,
    // 11 kn 70, 12 kn 78, gone at 15 kn where the ideal band
    // starts); the curve still ranks hours below the ceiling
    // whenever direction/tide aren't perfect.
    score = Math.min(score, weakWindCeiling(h.windKn, v.minWindKn));
    // Direction ceiling, same idea: strength+tide alone could make
    // a run amber/green in a wind blowing the wrong way entirely
    // (Wellington QA: Eastbourne → Petone scored 55 as "second
    // window" in a northerly, direction part 0). Cap by direction
    // part — 100 inside ideal (no cap), 72 at 20° out, 30 at 60°+
    // out where direction scores zero. Soft cap (10% of the excess
    // survives) rather than a hard min: a hard cap flattened every
    // wrong-direction hour to exactly 30 whatever the wind/tide, so
    // red hours stopped ranking against each other.
    const dirCeiling = 30 + parts.direction * 0.7;
    if (score > dirCeiling) score = dirCeiling + (score - dirCeiling) * 0.1;
    if (!best || score > best.score) best = { hour: h, score: Math.round(score), variant: v, variantLabel: v.label, parts };
  }
  return best!;
}

export type Light = 'green' | 'amber' | 'red';
export const light = (score: number): Light => (score >= 70 ? 'green' : score >= 40 ? 'amber' : 'red');
