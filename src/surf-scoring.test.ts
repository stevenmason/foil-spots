import { describe, expect, it } from 'vitest';
import { SURF_SPOTS, type SurfSpot } from './surf-spots';
import {
  degreesOutsideWindow, scoreSurfSpot, swellDirectionWord, swellHeightScore,
  swellSizeWord, tideScore, tideWord, windClass, windScore,
} from './surf-scoring';
import { makeHour } from './test-helpers';
import type { Hour } from './weather';

// Phase-1 model probes: the curves are provisional, so these tests
// pin the *shape* Steven's scoring rules require — smooth (no
// cliffs), honest gates (flat/blown-out can't be green), labels that
// match geometry — rather than exact scores he hasn't tuned yet.

const spot = SURF_SPOTS[0]; // Playgrounds: ideal swell 30–100°, offshore 245°
const idealSwell = { kind: 'primary' as const, heightM: 0.9, dir: 65, periodS: 11 };
const goodHour = (over: Partial<Hour> = {}): Hour => makeHour({
  windKn: 6, windDir: 245, // light offshore
  swells: [idealSwell],
  seaLevelM: 0.8, tide: 'incoming', hoursSinceLow: 2, hoursSinceHigh: 8.2,
  ...over,
});

function maxStep(values: number[]): number {
  let max = 0;
  for (let i = 1; i < values.length; i++) max = Math.max(max, Math.abs(values[i] - values[i - 1]));
  return max;
}

describe('surf spot data', () => {
  it('every spot has a cited source and no provisional wording in UI copy', () => {
    for (const s of SURF_SPOTS) {
      expect(s.source?.url, s.name).toMatch(/^https:\/\//);
      expect(s.notes, s.name).not.toContain('Provisional');
    }
  });

  it('height thresholds are ordered and usable', () => {
    for (const s of SURF_SPOTS) {
      const { minM, idealMinM, idealMaxM, maxM } = s.swellHeightM;
      expect(minM).toBeGreaterThan(0);
      expect(minM).toBeLessThan(idealMinM);
      expect(idealMinM).toBeLessThan(idealMaxM);
      expect(idealMaxM).toBeLessThan(maxM);
      expect(s.swellScale).toBeGreaterThan(0);
      expect(s.tideStrength).toBeGreaterThanOrEqual(0);
      expect(s.tideStrength).toBeLessThanOrEqual(1);
    }
  });
});

describe('swell scoring', () => {
  it('ideal swell + light offshore scores green', () => {
    const s = scoreSurfSpot(spot, goodHour(), 2.2);
    expect(s.score).toBeGreaterThanOrEqual(80);
    expect(s.effectiveSwellM).toBeCloseTo(0.9, 5);
    expect(s.windClass).toBe('offshore');
  });

  it('flat cannot be green however perfect wind and tide are', () => {
    const s = scoreSurfSpot(spot, goodHour({ swells: [] }), 2.2);
    expect(s.parts.swell).toBe(0);
    expect(s.score).toBeLessThanOrEqual(25);
  });

  it('tiny perfect swell stays amber at best (height gate)', () => {
    const s = scoreSurfSpot(spot, goodHour({
      swells: [{ ...idealSwell, heightM: 0.2 }],
    }), 2.2);
    expect(s.score).toBeLessThan(70);
    expect(swellSizeWord(spot, s.effectiveSwellM)).toBe('small');
  });

  it('oversize swell is gated down too', () => {
    const s = scoreSurfSpot(spot, goodHour({
      swells: [{ ...idealSwell, heightM: 3.5 }],
    }), 2.2);
    expect(s.score).toBeLessThan(55);
    expect(swellSizeWord(spot, s.effectiveSwellM)).toBe('too big');
  });

  it('misaligned swell contributes little effective height', () => {
    // Same height/period from the SW (behind the beach): outside the
    // 30–100° window by 125°, alignment zero.
    const s = scoreSurfSpot(spot, goodHour({
      swells: [{ ...idealSwell, dir: 225 }],
    }), 2.2);
    expect(s.effectiveSwellM).toBe(0);
    expect(s.score).toBeLessThan(40);
  });

  it('secondary swell counts; wind wave does not', () => {
    const withSecondary = scoreSurfSpot(spot, goodHour({
      swells: [
        { kind: 'primary', heightM: 0.5, dir: 65, periodS: 9 },
        { kind: 'secondary', heightM: 0.5, dir: 65, periodS: 12 },
      ],
    }), 2.2);
    expect(withSecondary.effectiveSwellM).toBeCloseTo(Math.SQRT1_2, 5);
    const windWaveOnly = scoreSurfSpot(spot, goodHour({
      swells: [{ kind: 'wind', heightM: 1.2, dir: 65, periodS: 5 }],
    }), 2.2);
    expect(windWaveOnly.effectiveSwellM).toBe(0);
  });

  it('exposure scale shrinks effective height (Pāpāmoa shadow)', () => {
    const papamoa = SURF_SPOTS.find((s) => s.id === 'papamoa-domain')!;
    const s = scoreSurfSpot(papamoa, goodHour(), 2.2);
    expect(s.effectiveSwellM).toBeCloseTo(0.9 * papamoa.swellScale, 5);
  });

  it('height curve is continuous across the whole range', () => {
    const values = Array.from({ length: 401 }, (_, i) => swellHeightScore(spot, i / 100));
    expect(maxStep(values)).toBeLessThanOrEqual(2); // per 1 cm
  });

  it('score is continuous as swell height and direction sweep', () => {
    const byHeight = Array.from({ length: 61 }, (_, i) =>
      scoreSurfSpot(spot, goodHour({ swells: [{ ...idealSwell, heightM: i / 20 }] }), 2.2).score);
    expect(maxStep(byHeight)).toBeLessThanOrEqual(6); // per 5 cm
    const byDir = Array.from({ length: 73 }, (_, i) =>
      scoreSurfSpot(spot, goodHour({ swells: [{ ...idealSwell, dir: i * 5 }] }), 2.2).score);
    expect(maxStep(byDir)).toBeLessThanOrEqual(6); // per 5°
    // Wrap: 355° and 0° are neighbours, not a cliff.
    expect(Math.abs(byDir[71] - byDir[72])).toBeLessThanOrEqual(6);
  });
});

describe('wind scoring', () => {
  it('classes follow geometry relative to offshore', () => {
    expect(windClass(spot, 2, 65)).toBe('glassy'); // light: direction irrelevant
    expect(windClass(spot, 10, 245)).toBe('offshore');
    expect(windClass(spot, 10, 245 + 65)).toBe('cross-offshore');
    expect(windClass(spot, 10, 245 + 90)).toBe('cross-shore');
    expect(windClass(spot, 10, 245 + 120)).toBe('cross-onshore');
    expect(windClass(spot, 10, 65)).toBe('onshore');
  });

  it('glassy and light offshore are best; onshore degrades fast', () => {
    expect(windScore(spot, 0, 65)).toBe(100);
    expect(windScore(spot, 8, 245)).toBe(100);
    expect(windScore(spot, 10, 65)).toBeLessThan(70); // 10 kn onshore
    expect(windScore(spot, 20, 65)).toBeLessThan(25); // 20 kn onshore
    // Cross-shore sits between offshore and onshore at same strength.
    const cross = windScore(spot, 15, 245 + 90);
    expect(cross).toBeLessThan(windScore(spot, 15, 245));
    expect(cross).toBeGreaterThan(windScore(spot, 15, 65));
  });

  it('strong offshore eventually hurts (hold-up), smoothly', () => {
    expect(windScore(spot, spot.strongOffshoreKn, 245)).toBe(100);
    expect(windScore(spot, 30, 245)).toBeLessThan(75);
    expect(windScore(spot, 30, 245)).toBeGreaterThan(windScore(spot, 30, 65));
  });

  it('blown-out onshore cannot be green on perfect swell', () => {
    const s = scoreSurfSpot(spot, goodHour({ windKn: 22, windDir: 65 }), 2.2);
    expect(s.score).toBeLessThan(55);
  });

  it('score is continuous as wind strength and direction sweep', () => {
    for (const dir of [245, 335, 65]) {
      const byKn = Array.from({ length: 81 }, (_, i) =>
        scoreSurfSpot(spot, goodHour({ windKn: i / 2, windDir: dir }), 2.2).score);
      expect(maxStep(byKn), `dir ${dir}`).toBeLessThanOrEqual(4); // per 0.5 kn
    }
    const byDir = Array.from({ length: 73 }, (_, i) =>
      scoreSurfSpot(spot, goodHour({ windKn: 15, windDir: i * 5 }), 2.2).score);
    expect(maxStep(byDir)).toBeLessThanOrEqual(5); // per 5°
  });
});

describe('tide scoring', () => {
  it('preferred height scores full, opposite end fades by strength', () => {
    // Playgrounds prefers low-mid (target 0.35 × 2.2 m ≈ 0.77 m).
    expect(tideScore(spot, goodHour({ seaLevelM: 0.77 }), 2.2)).toBeCloseTo(100, 0);
    const atHigh = tideScore(spot, goodHour({ seaLevelM: 2.1 }), 2.2);
    expect(atHigh).toBeLessThan(65);
    expect(atHigh).toBeGreaterThan(30); // preference, not a gate, at strength 0.6
  });

  it('any-tide spot: tide part neutral and weight renormalised', () => {
    const tay = SURF_SPOTS.find((s) => s.id === 'tay-street')!;
    const low = scoreSurfSpot(tay, goodHour({ seaLevelM: 0.1 }), 2.2);
    const high = scoreSurfSpot(tay, goodHour({ seaLevelM: 2.1 }), 2.2);
    expect(low.score).toBe(high.score);
    expect(tideWord(tay, goodHour(), 2.2)).toBe('any tide');
  });

  it('unknown tide is neutral, not scored as a guess', () => {
    const unknown = goodHour({ hoursSinceLow: 99, hoursSinceHigh: 99 });
    expect(tideScore(spot, unknown, 2.2)).toBe(75);
    expect(tideWord(spot, unknown, 2.2)).toBe('tide unknown');
  });

  it('score is continuous across the tide range', () => {
    const values = Array.from({ length: 45 }, (_, i) =>
      scoreSurfSpot(spot, goodHour({ seaLevelM: i / 20 }), 2.2).score);
    expect(maxStep(values)).toBeLessThanOrEqual(3); // per 5 cm
  });
});

describe('labels match geometry', () => {
  it('direction window handles wrap', () => {
    expect(degreesOutsideWindow(65, [30, 100])).toBe(0);
    expect(degreesOutsideWindow(10, [30, 100])).toBe(20);
    expect(degreesOutsideWindow(0, [350, 380])).toBe(0);
    expect(degreesOutsideWindow(340, [350, 380])).toBe(10);
    expect(swellDirectionWord(0)).toBe('inside ideal window');
    expect(swellDirectionWord(50)).toBe('well outside ideal window');
  });

  it('size words follow the spot thresholds', () => {
    const custom: SurfSpot = {
      ...spot,
      swellHeightM: { minM: 0.5, idealMinM: 0.8, idealMaxM: 1.4, maxM: 2.2 },
    };
    expect(swellSizeWord(custom, 0.2)).toBe('too small');
    expect(swellSizeWord(custom, 0.4)).toBe('small');
    expect(swellSizeWord(custom, 0.65)).toBe('workable size');
    expect(swellSizeWord(custom, 1.1)).toBe('ideal size');
    expect(swellSizeWord(custom, 1.8)).toBe('big');
    expect(swellSizeWord(custom, 2.6)).toBe('too big');
  });

  it('every provisional spot scores every swept hour in 0–100', () => {
    for (const s of SURF_SPOTS) {
      for (let kn = 0; kn <= 35; kn += 5) {
        for (let dir = 0; dir < 360; dir += 30) {
          const scored = scoreSurfSpot(s, goodHour({ windKn: kn, windDir: dir }), 2.2);
          expect(scored.score, `${s.name} ${kn}kn ${dir}°`).toBeGreaterThanOrEqual(0);
          expect(scored.score, `${s.name} ${kn}kn ${dir}°`).toBeLessThanOrEqual(100);
        }
      }
    }
  });
});
