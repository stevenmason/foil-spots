import { describe, expect, it } from 'vitest';
import { SPOTS, scoreSpot, spotShortName, spotSlug, windDirectionNote, type Spot } from './pump-scoring';
import { makeHour } from './test-helpers';
import type { Hour } from './weather';

const byName = (name: string): Spot => SPOTS.find((sp) => sp.name === name)!;
const salisbury = byName('Salisbury Wharf'); // high-only: too shallow at low
const strand = byName('Tauranga Strand'); // high-best

// Calm (≤5 kn) so the direction modifier is zero and only tide moves
// the score; 90° is also neutral for Strand (good 225–315°) at 12 kn.
const calm = { windKn: 3, windDir: 90 };
// Incoming, `h` hours after low (previous high was a half-cycle earlier).
const afterLow = (h: number, over: Partial<Hour> = {}): Hour =>
  makeHour({ ...calm, tide: 'incoming', hoursSinceLow: h, hoursSinceHigh: 6.2 + h, ...over });
// Outgoing, `h` hours after high (previous low was a half-cycle earlier).
const afterHigh = (h: number, over: Partial<Hour> = {}): Hour =>
  makeHour({ ...calm, tide: 'outgoing', hoursSinceHigh: h, hoursSinceLow: 6.2 + h, ...over });

function maxStep(values: number[]): number {
  let max = 0;
  for (let i = 1; i < values.length; i++) max = Math.max(max, Math.abs(values[i] - values[i - 1]));
  return max;
}

// The tide adjustment used to be binary inside/outside 1h of high/low:
// calm Salisbury jumped 15 → 100 between 1h and 1.5h after low, calm
// Strand 88 → 100, 12 kn Strand 60 → 72 leaving low and 72 → 77
// entering the near-high window. These tables pin the smoothed
// transitions with the endpoints (full +5/−12 and the 15 cap within
// 1h of the extremum) unchanged.
describe('Salisbury Wharf (high-only) tide cap', () => {
  it('cap rises smoothly after low instead of lifting in one step', () => {
    const table: [number, number][] = [
      [0, 15], [0.5, 15], [1, 15], // within 1h of low: capped as before
      [1.5, 36], [2, 58], [2.5, 79], // depth-recovery ramp (cap 36.25/57.5/78.75)
      [3, 100], [4, 100], // ramp done by 3h from low
    ];
    for (const [h, expected] of table) {
      expect(scoreSpot(salisbury, afterLow(h)), `${h}h after low`).toBe(expected);
    }
  });

  it('approaching low on the outgoing tide mirrors leaving it', () => {
    // hoursSinceHigh 5.7 ≈ 0.5h before low, 4.2 ≈ 2h before low
    // (6.2h half-cycle), so the cap must match the after-low table.
    const table: [number, number][] = [
      [3.2, 100], [3.7, 79], [4.2, 58], [4.7, 36], [5.2, 15], [5.7, 15],
    ];
    for (const [h, expected] of table) {
      expect(scoreSpot(salisbury, afterHigh(h)), `${h}h after high`).toBe(expected);
    }
  });

  it('near-high bonus endpoint is preserved, tapering on approach', () => {
    // 12 kn easterly (good direction): 72 + 12 = 84 before tide.
    const easterly = { windKn: 12, windDir: 90 };
    expect(scoreSpot(salisbury, afterLow(3.1, easterly))).toBe(84); // mid-tide
    expect(scoreSpot(salisbury, afterLow(4.2, easterly))).toBe(86); // 2h before high: +5/3
    expect(scoreSpot(salisbury, afterLow(5.7, easterly))).toBe(89); // within 1h of high: +5
    expect(scoreSpot(salisbury, afterHigh(0.5, easterly))).toBe(89);
  });
});

describe('high-best tide bonus/penalty (Strand)', () => {
  it('calm: low penalty tapers away by 2.5h after low', () => {
    const table: [number, number][] = [
      [0.5, 88], [1, 88], // full −12 within 1h of low, as before
      [1.5, 92], [2, 96], // −8, −4 as the weight tapers
      [2.5, 100], [3.1, 100], // penalty gone; mid-tide full marks
    ];
    for (const [h, expected] of table) {
      expect(scoreSpot(strand, afterLow(h)), `${h}h after low`).toBe(expected);
    }
  });

  it('calm: approaching low on the outgoing tide mirrors leaving it', () => {
    const table: [number, number][] = [
      [3.7, 100], [4.2, 96], [4.7, 92], [5.2, 88], [5.7, 88],
    ];
    for (const [h, expected] of table) {
      expect(scoreSpot(strand, afterHigh(h)), `${h}h after high`).toBe(expected);
    }
  });

  it('12 kn neutral direction: both steps smooth out', () => {
    // Base 72 at 12 kn; 90° is outside Strand's good range and its
    // 20° taper, so only tide moves these.
    const neutral = { windKn: 12, windDir: 90 };
    const incoming: [number, number][] = [
      [0.5, 60], // full −12 near low (was 60 → 72 in one step)
      [1.5, 64], [2, 68], [2.5, 72], [3.1, 72],
      [4.2, 74], // 2h before high: +5/3 (was 72 → 77 in one step)
      [4.7, 75], // 1.5h before high: +10/3
      [5.2, 77], [5.7, 77], // full +5 within 1h of high, as before
    ];
    for (const [h, expected] of incoming) {
      expect(scoreSpot(strand, afterLow(h, neutral)), `${h}h after low`).toBe(expected);
    }
    const outgoing: [number, number][] = [
      [0.5, 77], [1.5, 75], [2, 74], [2.5, 72], // bonus tapers after high
      [4.2, 68], [5.7, 60], // penalty tapers in approaching low
    ];
    for (const [h, expected] of outgoing) {
      expect(scoreSpot(strand, afterHigh(h, neutral)), `${h}h after high`).toBe(expected);
    }
  });
});

describe('tide continuity sweep', () => {
  // A full semidiurnal cycle in 0.1h steps: incoming 0–6.2h after
  // low, then outgoing 0–6.2h after high, wrapping back to low.
  const cycle = (spot: Spot, over: Partial<Hour> = {}): number[] => {
    const scores = [];
    for (let i = 0; i <= 124; i++) {
      const t = i / 10;
      scores.push(scoreSpot(spot, t <= 6.2 ? afterLow(t, over) : afterHigh(t - 6.2, over)));
    }
    return scores;
  };

  it('no cliff anywhere in the cycle (Salisbury ≤6, Strand ≤3 per 0.1h)', () => {
    const sal = cycle(salisbury);
    expect(maxStep(sal)).toBeLessThanOrEqual(6);
    expect(Math.abs(sal[0] - sal[sal.length - 1])).toBeLessThanOrEqual(6);
    for (const over of [{}, { windKn: 12, windDir: 90 }]) {
      const scores = cycle(strand, over);
      expect(maxStep(scores)).toBeLessThanOrEqual(3);
      expect(Math.abs(scores[0] - scores[scores.length - 1])).toBeLessThanOrEqual(3);
    }
    // Every spot, calm: the old binary step was 85 points at Salisbury.
    for (const spot of SPOTS) {
      expect(maxStep(cycle(spot)), spot.name).toBeLessThanOrEqual(6);
    }
  });
});

describe('unknown tide (99 sentinel)', () => {
  it('both sentinels: no tide adjustment at all', () => {
    const unknown = { hoursSinceLow: 99, hoursSinceHigh: 99 };
    expect(scoreSpot(salisbury, afterLow(0, unknown))).toBe(100); // not capped
    expect(scoreSpot(strand, afterLow(0, unknown))).toBe(100); // not penalised
    expect(scoreSpot(strand, afterLow(0, { ...unknown, windKn: 12 }))).toBe(72); // no bonus either
  });

  it('sentinel on the relevant since blocks adjustment; the other does not', () => {
    // Incoming reads hoursSinceLow: 99 there means unknown even if
    // hoursSinceHigh looks near-high (no +5), while 99 on
    // hoursSinceHigh is just the previous cycle and must not block
    // the near-low penalty/cap.
    const neutral12 = { windKn: 12, windDir: 90 };
    expect(scoreSpot(strand, makeHour({
      ...neutral12, tide: 'incoming', hoursSinceLow: 99, hoursSinceHigh: 0.5,
    }))).toBe(72);
    expect(scoreSpot(strand, makeHour({
      ...neutral12, tide: 'outgoing', hoursSinceHigh: 99, hoursSinceLow: 0.5,
    }))).toBe(72);
    expect(scoreSpot(strand, makeHour({
      ...calm, tide: 'incoming', hoursSinceLow: 0.5, hoursSinceHigh: 99,
    }))).toBe(88);
    expect(scoreSpot(salisbury, makeHour({
      ...calm, tide: 'incoming', hoursSinceLow: 0.5, hoursSinceHigh: 99,
    }))).toBe(15);
  });
});

describe('wind/direction scoring unchanged by the extraction', () => {
  it('any-tide spot ignores tide; good/bad direction still ± at 12 kn mid-tide', () => {
    const leisure = byName('Leisure Island Rock Start');
    expect(scoreSpot(leisure, afterLow(0.5))).toBe(100);
    expect(scoreSpot(leisure, afterHigh(0.5, { windKn: 12, windDir: 90 }))).toBe(72);
    // Strand good westerly, Marina bad westerly, both mid-tide (3.1h
    // after low: no tide weight either way).
    expect(scoreSpot(strand, afterLow(3.1, { windKn: 12, windDir: 270 }))).toBe(84);
    expect(scoreSpot(byName('Tauranga Marina'), afterLow(3.1, { windKn: 12, windDir: 270 }))).toBe(54);
  });
});

describe('spot slugs and short names (map pins / deep links)', () => {
  it('slugs are unique and URL-safe for every spot', () => {
    const slugs = SPOTS.map((sp) => spotSlug(sp.name));
    expect(new Set(slugs).size).toBe(SPOTS.length);
    for (const s of slugs) expect(s).toMatch(/^[a-z0-9-]+$/);
    expect(spotSlug('Sulphur Point Boat Ramp')).toBe('sulphur-point-boat-ramp');
  });

  it('short names drop the shared prefix/suffix only', () => {
    expect(SPOTS.map((sp) => spotShortName(sp.name))).toEqual([
      'Marina', 'Strand', 'Salisbury Wharf', 'Leisure Island', 'Sulphur Point',
    ]);
  });
});

describe('windDirectionNote', () => {
  const marina = byName('Tauranga Marina'); // bad on westerlies 225–315°
  const strandSpot = byName('Tauranga Strand'); // good on westerlies

  it('names good/bad directions only once wind matters', () => {
    expect(windDirectionNote(strandSpot, makeHour({ windKn: 12, windDir: 270 }))).toBe('good');
    expect(windDirectionNote(marina, makeHour({ windKn: 12, windDir: 270 }))).toBe('bad');
    // Calm: direction doesn't move the score, so no claim.
    expect(windDirectionNote(marina, makeHour({ windKn: 3, windDir: 270 }))).toBeNull();
    // Neutral direction for both.
    expect(windDirectionNote(marina, makeHour({ windKn: 12, windDir: 90 }))).toBeNull();
  });

  it('handles ranges wrapping past north', () => {
    const leisure = byName('Leisure Island Rock Start'); // bad 315–405°
    expect(windDirectionNote(leisure, makeHour({ windKn: 12, windDir: 0 }))).toBe('bad');
    expect(windDirectionNote(leisure, makeHour({ windKn: 12, windDir: 180 }))).toBeNull();
  });
});
