import { describe, expect, it } from 'vitest';
import {
  AUCKLAND_PUMP_SPOTS, SPOTS, scoreSpot, spotBySlug, spotShortName, spotSlug,
  windDirectionNote, type Spot,
} from './pump-scoring';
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

// Recalibrated 22 Dec 2026 (Steven: pump ratings seemed high vs
// downwind/surf; Strand only very high on slack tide + very little
// wind). The old model — 100 to 5 kn, 72 at 12 kn +12 good direction,
// tide only +5/−12 and no running-tide penalty — scored Strand 100
// calm on a ripping mid-tide, 92 at 10 kn westerly mid-tide and 77
// (green) at 15 kn. Now: weighted wind/tide parts, direction scales
// effective wind, and multiplicative wind + current gates, so 85+
// needs genuinely aligned conditions and 10 kn+ lands amber/red.
describe('Strand: very high only on slack + very little wind', () => {
  const slackHigh = (over: Partial<Hour> = {}) => afterHigh(0, over);
  it('slack high: calm/3 kn very high, 5 kn high, 8 kn green, 10+ amber/red', () => {
    const table: [number, number][] = [
      [0, 100], [3, 96], [5, 87], [8, 77], [10, 65], [12, 53], [15, 38], [20, 22],
    ];
    for (const [kn, expected] of table) {
      expect(scoreSpot(strand, slackHigh({ windKn: kn, windDir: 270 })), `${kn} kn westerly slack`).toBe(expected);
    }
  });

  it('running tide drops it materially even when calm', () => {
    // Calm (3 kn), hours after high: slack 94 (neutral dir), then the
    // current gate + tide part pull it down through amber to red.
    const table: [number, number][] = [
      [0, 94], [0.5, 84], [1, 72], [2, 54], [3.1, 47],
    ];
    for (const [h, expected] of table) {
      expect(scoreSpot(strand, afterHigh(h)), `${h}h after high`).toBe(expected);
    }
    // Slack low works but murky: below slack high, still good calm.
    expect(scoreSpot(strand, afterLow(0))).toBe(83);
    expect(scoreSpot(strand, afterLow(0, { windKn: 0 }))).toBe(88);
  });

  it('wind and running tide compound', () => {
    expect(scoreSpot(strand, afterHigh(3.1, { windKn: 0 }))).toBe(50); // calm, ripping
    expect(scoreSpot(strand, afterHigh(3.1, { windKn: 10, windDir: 270 }))).toBe(31);
    expect(scoreSpot(strand, afterHigh(1, { windKn: 10, windDir: 270 }))).toBe(49);
  });
});

describe('all spots: aligned vs misaligned scale', () => {
  // Good/bad directions per spot notes; slack high vs mid-tide.
  const dirs: Record<string, [number, number]> = {
    'Tauranga Marina': [90, 270], 'Tauranga Strand': [270, 90],
    'Salisbury Wharf': [90, 270], 'Leisure Island Rock Start': [180, 0],
    'Sulphur Point Boat Ramp': [180, 315],
  };
  it('85+ only calm/light + slack; 10 kn good-direction slack is amber; 15 kn red', () => {
    for (const spot of SPOTS) {
      const [good] = dirs[spot.name];
      const at = (kn: number, h: number) =>
        scoreSpot(spot, afterHigh(h, { windKn: kn, windDir: good }));
      expect(at(3, 0), `${spot.name} 3 kn slack`).toBeGreaterThanOrEqual(85);
      expect(at(10, 0), `${spot.name} 10 kn slack`).toBeLessThan(70);
      expect(at(10, 0), `${spot.name} 10 kn slack`).toBeGreaterThanOrEqual(40);
      expect(at(15, 0), `${spot.name} 15 kn slack`).toBeLessThan(40);
    }
  });

  it('slack-critical spots fall to red/amber mid-tide calm; any-tide spots stay green', () => {
    const calmMid = (name: string) => scoreSpot(byName(name), afterHigh(3.1, { windKn: 0 }));
    expect(calmMid('Tauranga Strand')).toBe(50);
    expect(calmMid('Sulphur Point Boat Ramp')).toBe(45);
    expect(calmMid('Salisbury Wharf')).toBe(61); // depth ok, not high
    expect(calmMid('Tauranga Marina')).toBe(82); // any tide
    expect(calmMid('Leisure Island Rock Start')).toBe(88); // any tide
  });

  it('bad direction hurts at mid wind, shelter helps', () => {
    for (const spot of SPOTS) {
      const [good, bad] = dirs[spot.name];
      const g = scoreSpot(spot, afterHigh(0, { windKn: 10, windDir: good }));
      const b = scoreSpot(spot, afterHigh(0, { windKn: 10, windDir: bad }));
      expect(g - b, spot.name).toBeGreaterThanOrEqual(7);
    }
    // Marina sheltered easterly vs exposed westerly at 8 kn slack.
    const marina = byName('Tauranga Marina');
    expect(scoreSpot(marina, afterHigh(0, { windKn: 8, windDir: 90 }))).toBe(75);
    expect(scoreSpot(marina, afterHigh(0, { windKn: 8, windDir: 270 }))).toBe(57);
  });
});

describe('Salisbury Wharf (high-only) depth cap', () => {
  it('cap rises smoothly after low; gated score takes over once depth returns', () => {
    const table: [number, number][] = [
      [0, 15], [0.5, 15], [1, 15], // within 1h of low: too shallow
      [1.5, 36], [2, 58], // depth cap binding
      [2.5, 59], [3, 58], [4, 63], // depth back; current/away-from-high hold it amber
      [5.7, 90], // near high, calm: very high
    ];
    for (const [h, expected] of table) {
      expect(scoreSpot(salisbury, afterLow(h)), `${h}h after low`).toBe(expected);
    }
  });

  it('approaching low mirrors leaving it', () => {
    const table: [number, number][] = [
      [3.2, 58], [3.7, 59], [4.2, 58], [4.7, 36], [5.2, 15], [5.7, 15],
    ];
    for (const [h, expected] of table) {
      expect(scoreSpot(salisbury, afterHigh(h)), `${h}h after high`).toBe(expected);
    }
  });

  it('12 kn easterly near high is amber, not the old 89', () => {
    const easterly = { windKn: 12, windDir: 90 };
    expect(scoreSpot(salisbury, afterLow(3.1, easterly))).toBe(31); // mid-tide
    expect(scoreSpot(salisbury, afterLow(5.7, easterly))).toBe(50); // near high
    expect(scoreSpot(salisbury, afterHigh(0.5, easterly))).toBe(50);
  });
});

describe('continuity sweeps (no cliffs, no flat ceilings)', () => {
  const cycle = (spot: Spot, over: Partial<Hour> = {}): number[] => {
    const scores = [];
    for (let i = 0; i <= 124; i++) {
      const t = i / 10;
      scores.push(scoreSpot(spot, t <= 6.2 ? afterLow(t, over) : afterHigh(t - 6.2, over)));
    }
    return scores;
  };

  it('tide cycle: ≤6 per 0.1h everywhere (Salisbury depth ramp is steepest)', () => {
    for (const spot of SPOTS) {
      const scores = cycle(spot);
      expect(maxStep(scores), spot.name).toBeLessThanOrEqual(6);
      expect(Math.abs(scores[0] - scores[scores.length - 1]), spot.name).toBeLessThanOrEqual(6);
    }
  });

  it('wind 0–30 kn and direction 0–360° move smoothly', () => {
    for (const spot of SPOTS) {
      const wind = Array.from({ length: 301 }, (_, i) =>
        scoreSpot(spot, afterHigh(0, { windKn: i / 10, windDir: 270 })));
      expect(maxStep(wind), `${spot.name} wind`).toBeLessThanOrEqual(2);
      const dir = Array.from({ length: 181 }, (_, i) =>
        scoreSpot(spot, afterHigh(0, { windKn: 12, windDir: i * 2 })));
      expect(maxStep(dir), `${spot.name} direction`).toBeLessThanOrEqual(3);
    }
  });
});

describe('unknown tide (99 sentinel)', () => {
  it('both sentinels: neutral tide part, no current gate or depth cap', () => {
    const unknown = { hoursSinceLow: 99, hoursSinceHigh: 99 };
    expect(scoreSpot(salisbury, afterLow(0, unknown))).toBe(80); // not capped at 15
    expect(scoreSpot(strand, afterLow(0, unknown))).toBe(79); // not slack-100 either
    expect(scoreSpot(strand, afterLow(0, { ...unknown, windKn: 12 }))).toBe(35);
  });

  it('sentinel on the relevant since blocks tide; the other does not', () => {
    const neutral12 = { windKn: 12, windDir: 90 };
    expect(scoreSpot(strand, makeHour({
      ...neutral12, tide: 'incoming', hoursSinceLow: 99, hoursSinceHigh: 0.5,
    }))).toBe(35);
    expect(scoreSpot(strand, makeHour({
      ...neutral12, tide: 'outgoing', hoursSinceHigh: 99, hoursSinceLow: 0.5,
    }))).toBe(35);
    expect(scoreSpot(strand, makeHour({
      ...calm, tide: 'incoming', hoursSinceLow: 0.5, hoursSinceHigh: 99,
    }))).toBe(73);
    expect(scoreSpot(salisbury, makeHour({
      ...calm, tide: 'incoming', hoursSinceLow: 0.5, hoursSinceHigh: 99,
    }))).toBe(15);
  });
});

describe('spot slugs and short names (map pins / deep links)', () => {
  it('slugs are unique and URL-safe for every spot', () => {
    const all = [...SPOTS, ...AUCKLAND_PUMP_SPOTS];
    const slugs = all.map((sp) => spotSlug(sp.name));
    expect(new Set(slugs).size).toBe(all.length);
    for (const s of slugs) expect(s).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(spotSlug('Sulphur Point Boat Ramp')).toBe('sulphur-point-boat-ramp');
  });

  it('Auckland slugs fold macrons, no edge dashes (QA 26 Dec 2026)', () => {
    expect(AUCKLAND_PUMP_SPOTS.map((sp) => spotSlug(sp.name))).toEqual([
      'lake-pupuke-canoe-club-west', 'lake-pupuke-sylvan-park-east',
      'okahu-bay-pontoon', 'hobsonville-point', 'te-atatu-taipari-strand',
      'orakei-basin', 'westhaven', 'manly-pontoon',
    ]);
    // Pre-split shared link still lands, on the preferred west dock.
    expect(spotBySlug(AUCKLAND_PUMP_SPOTS, 'lake-pupuke')?.name)
      .toBe('Lake Pupuke — Canoe Club (west)');
    expect(spotBySlug(AUCKLAND_PUMP_SPOTS, 'nope')).toBeUndefined();
  });

  it('short names drop the shared prefix/suffix only', () => {
    expect(SPOTS.map((sp) => spotShortName(sp.name))).toEqual([
      'Marina', 'Strand', 'Salisbury Wharf', 'Leisure Island', 'Sulphur Point',
    ]);
    // Auckland's eight share one fitted frame; full names
    // overlapped four-deep at 390 px (QA 26 Dec 2026).
    expect(AUCKLAND_PUMP_SPOTS.map((sp) => spotShortName(sp.name))).toEqual([
      'Pupuke west', 'Pupuke east', 'Ōkahu Bay', 'Hobsonville',
      'Te Atatū', 'Ōrākei Basin', 'Westhaven', 'Manly',
    ]);
  });
});

describe('Auckland pump spots (26 Dec 2026)', () => {
  const ak = (name: string) => AUCKLAND_PUMP_SPOTS.find((sp) => sp.name === name)!;
  const calmAt = (spot: Spot, tide: Partial<Hour>) =>
    scoreSpot(spot, makeHour({ windKn: 0, windDir: 270, ...tide }));
  const high = (h: number): Partial<Hour> => h >= 0
    ? { tide: 'outgoing', hoursSinceHigh: h, hoursSinceLow: 6.2 + h }
    : { tide: 'incoming', hoursSinceLow: 6.2 + h, hoursSinceHigh: 12.4 + h };
  const low = (h: number): Partial<Hour> => h >= 0
    ? { tide: 'incoming', hoursSinceLow: h, hoursSinceHigh: 6.2 + h }
    : { tide: 'outgoing', hoursSinceHigh: 6.2 + h, hoursSinceLow: 12.4 + h };

  it('Hobsonville/Te Atatū: high ±1h window, low slack closed, no cliff', () => {
    for (const name of ['Hobsonville Point', 'Te Atatū — Taipari Strand']) {
      const spot = ak(name);
      expect(calmAt(spot, high(0))).toBe(100);
      expect(calmAt(spot, high(1))).toBeGreaterThanOrEqual(70);
      expect(calmAt(spot, high(-1))).toBeGreaterThanOrEqual(70);
      expect(calmAt(spot, high(2))).toBeLessThan(60);
      // The shipped Hobsonville (slack-best) scored 74 here.
      expect(calmAt(spot, low(0))).toBe(15);
      expect(calmAt(spot, low(1))).toBe(15);
      expect(calmAt(spot, low(-1))).toBe(15);
      // Continuous, no discontinuity; Te Atatū's slope is steep
      // (17 pts per half-hour near high) because its window is
      // genuinely narrow — a tuning call for Steven, not a cliff.
      const sweep = [-3, -2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2, 3]
        .map((h) => calmAt(spot, high(h)));
      expect(maxStep(sweep)).toBeLessThanOrEqual(17);
    }
  });

  it('bad-wind directions: Ōkahu easterly, Manly NW–N–E', () => {
    const at = (spot: Spot, dir: number) =>
      scoreSpot(spot, makeHour({ windKn: 10, windDir: dir, ...high(0) }));
    const okahu = ak('Ōkahu Bay Pontoon');
    expect(at(okahu, 90)).toBeLessThan(at(okahu, 270) - 15);
    expect(windDirectionNote(okahu, makeHour({ windKn: 10, windDir: 90 }))).toBe('bad');
    const manly = ak('Manly Pontoon');
    for (const dir of [315, 0, 45, 90]) {
      expect(windDirectionNote(manly, makeHour({ windKn: 10, windDir: dir }))).toBe('bad');
      expect(at(manly, dir)).toBeLessThan(at(manly, 225) - 15);
    }
    expect(windDirectionNote(manly, makeHour({ windKn: 10, windDir: 225 }))).toBe('good');
  });

  it('Pupuke pair ignores tide; calm ceiling needs calm', () => {
    for (const name of ['Lake Pupuke — Canoe Club (west)', 'Lake Pupuke — Sylvan Park (east)']) {
      const spot = ak(name);
      expect(calmAt(spot, high(0))).toBe(calmAt(spot, low(0)));
      expect(scoreSpot(spot, makeHour({ windKn: 15, windDir: 270 }))).toBeLessThan(25);
    }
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
    // Marina is sheltered on non-westerly, so easterly is good there
    // while neutral for Strand (good range is westerly only).
    expect(windDirectionNote(marina, makeHour({ windKn: 12, windDir: 90 }))).toBe('good');
    expect(windDirectionNote(strandSpot, makeHour({ windKn: 12, windDir: 90 }))).toBeNull();
  });

  it('handles ranges wrapping past north', () => {
    const leisure = byName('Leisure Island Rock Start'); // bad 315–405°
    expect(windDirectionNote(leisure, makeHour({ windKn: 12, windDir: 0 }))).toBe('bad');
    expect(windDirectionNote(leisure, makeHour({ windKn: 12, windDir: 180 }))).toBe('good'); // non-northerly = sheltered
  });
});
