import { describe, expect, it } from 'vitest';
import {
  difficultyAt, difficultyLabel, progressionOf, runPressureOf,
  totalUpgradeLevels, type DifficultyInput,
} from '../src/difficulty';
import { FOILS } from '../src/config';
import {
  UPGRADE_COSTS, UPGRADE_COSTS_BY_ID, effectiveFoil,
} from '../src/progress';
import { POINTS, accrue, awardStyle, createRunScore } from '../src/scoring';
import { motorBoostSeconds, parawingDuration } from '../src/gear';

const at = (patch: Partial<DifficultyInput>) => difficultyAt({
  islands: 0, areas: 0, upgradeLevels: 0, runTime: 0, runScore: 0, ...patch,
});
const FRESH = at({});
const MAXED_START = at({ islands: 7, areas: 3, upgradeLevels: 30 });
const MAXED_LONG = at({
  islands: 7, areas: 3, upgradeLevels: 30, runTime: 300, runScore: 3500,
});

describe('difficulty scaling', () => {
  it('beginner is forgiven versus the old flat tuning', () => {
    expect(FRESH.pressure).toBe(0);
    expect(FRESH.pumpCost).toBeLessThan(1);          /* cheaper pumps */
    expect(FRESH.staminaRegen).toBeGreaterThan(1);   /* faster regen */
    expect(FRESH.stallGrace).toBeGreaterThan(0.55);  /* old flat grace */
    expect(FRESH.stallGracePumped).toBeGreaterThan(0.95);
    expect(FRESH.comboWindow).toBeGreaterThan(7);    /* old flat window */
    expect(FRESH.passiveIncome).toBeGreaterThan(1);
    expect(FRESH.styleIncome).toBeGreaterThan(1);
    expect(FRESH.discoveryRefill).toBe(1);
    /* a whole short first run stays pressure-free */
    expect(at({ runTime: 40, runScore: 250 }).pressure).toBe(0);
  });

  it('endgame long run is squeezed on every factor', () => {
    expect(MAXED_LONG.pressure).toBe(1);
    expect(MAXED_LONG.pumpCost).toBeGreaterThan(1.2);
    expect(MAXED_LONG.staminaRegen).toBeLessThan(0.8);
    expect(MAXED_LONG.stallGrace).toBeLessThan(0.55);
    expect(MAXED_LONG.stallGracePumped).toBeLessThan(0.95);
    expect(MAXED_LONG.comboWindow).toBeLessThan(7);
    expect(MAXED_LONG.passiveIncome).toBeLessThan(0.8);
    expect(MAXED_LONG.styleIncome).toBeLessThan(0.85);
    expect(MAXED_LONG.discoveryRefill).toBeLessThan(0.7);
    expect(MAXED_LONG.tiredFrac).toBeGreaterThan(FRESH.tiredFrac);
    expect(MAXED_LONG.pumpRescue).toBeLessThan(FRESH.pumpRescue);
    /* maxed at launch is already harder than fresh, before endurance */
    expect(MAXED_START.pressure).toBeGreaterThan(0.7);
    expect(MAXED_START.comboWindow).toBeLessThan(7);
  });

  it('no cliffs: one island / area / level moves factors by <4%', () => {
    const keys = ['pumpCost', 'staminaRegen', 'stallGrace', 'comboWindow',
      'passiveIncome', 'styleIncome', 'discoveryRefill'] as const;
    for (let isl = 0; isl < 7; isl++) {
      const a = at({ islands: isl, areas: 1, upgradeLevels: 6, runTime: 90, runScore: 600 });
      const b = at({ islands: isl + 1, areas: 1, upgradeLevels: 6, runTime: 90, runScore: 600 });
      for (const k of keys)
        expect(Math.abs(b[k] / a[k] - 1)).toBeLessThan(0.04);
    }
    for (let lv = 0; lv < 30; lv++) {
      const a = at({ islands: 3, areas: 2, upgradeLevels: lv });
      const b = at({ islands: 3, areas: 2, upgradeLevels: lv + 1 });
      for (const k of keys)
        expect(Math.abs(b[k] / a[k] - 1)).toBeLessThan(0.02);
    }
    /* time/score sweep: monotone, bounded slope, no jumps */
    let prev = at({ islands: 3, areas: 2, upgradeLevels: 8 });
    for (let t = 10; t <= 600; t += 10) {
      const d = at({ islands: 3, areas: 2, upgradeLevels: 8,
        runTime: t, runScore: t * 12 });
      expect(d.pressure).toBeGreaterThanOrEqual(prev.pressure);
      expect(d.pressure - prev.pressure).toBeLessThan(0.03);
      prev = d;
    }
  });

  it('pressure is monotone in every input and capped', () => {
    expect(progressionOf(7, 3, 30)).toBeCloseTo(1);
    expect(progressionOf(99, 99, 99)).toBeCloseTo(1);
    expect(runPressureOf(0, 0)).toBe(0);
    expect(runPressureOf(300, 3500)).toBeCloseTo(1);
    expect(runPressureOf(9999, 999999)).toBeCloseTo(1);
    expect(at({ islands: 2 }).pressure)
      .toBeLessThan(at({ islands: 3 }).pressure);
    expect(at({ areas: 1 }).pressure)
      .toBeLessThan(at({ areas: 2 }).pressure);
    expect(at({ upgradeLevels: 5 }).pressure)
      .toBeLessThan(at({ upgradeLevels: 6 }).pressure);
    expect(difficultyLabel(0)).toBe('Fresh legs');
    expect(difficultyLabel(1)).toBe('Foil master');
    expect(totalUpgradeLevels({ speed: 2, glide: 1 })).toBe(3);
  });

  it('local water: storm costs legs, lake gives a little back', () => {
    const base = { islands: 5, areas: 3, upgradeLevels: 16, runTime: 60, runScore: 500 };
    const home = difficultyAt(base);
    const storm = difficultyAt({ ...base,
      areaW: { storm: 1, sunset: 0, harbour: 0, lake: 0, paradise: 0 } });
    const lake = difficultyAt({ ...base,
      areaW: { storm: 0, sunset: 0, harbour: 0, lake: 1, paradise: 0 } });
    const paradise = difficultyAt({ ...base,
      areaW: { storm: 0, sunset: 0, harbour: 0, lake: 0, paradise: 1 } });
    expect(storm.pumpCost).toBeGreaterThan(home.pumpCost * 1.1);
    expect(storm.staminaRegen).toBeLessThan(home.staminaRegen);
    expect(lake.pumpCost).toBeLessThan(home.pumpCost);
    /* paradise pressure is a whisper next to storm */
    expect(paradise.pumpCost - home.pumpCost)
      .toBeLessThan((storm.pumpCost - home.pumpCost) / 3);
  });

  it('upgrades still help net, but stamina no longer trivialises', () => {
    const base = FOILS[1];
    const none = { speed: 0, glide: 0, turn: 0, stamina: 0, motor: 0, parawing: 0 };
    const freshPumps = base.staminaMax / (base.pumpCost * FRESH.pumpCost);
    const maxStam = effectiveFoil(base, { ...none, stamina: 5 });
    const maxedPumps = maxStam.staminaMax /
      (maxStam.pumpCost * MAXED_LONG.pumpCost);
    /* maxed stamina on a long endgame run: clearly more pumps than a
       fresh rider, nowhere near the old flat 56.5 */
    expect(maxedPumps).toBeGreaterThan(freshPumps * 1.25);
    expect(maxedPumps).toBeLessThan(45);
    /* buying one level (pressure included) still nets more pumps */
    for (let lv = 0; lv < 5; lv++) {
      const pumps = (l: number) => {
        const f = effectiveFoil(base, { ...none, stamina: l });
        const d = at({ islands: 3, areas: 2, upgradeLevels: l, runTime: 60, runScore: 400 });
        return f.staminaMax / (f.pumpCost * d.pumpCost);
      };
      expect(pumps(lv + 1)).toBeGreaterThan(pumps(lv));
    }
  });

  it('scoring factors wire through combo window and income', () => {
    const rs = createRunScore();
    rs.comboWindow = FRESH.comboWindow;
    rs.passiveIncome = FRESH.passiveIncome;
    rs.styleIncome = FRESH.styleIncome;
    const style = awardStyle(rs, POINTS.link);
    expect(style).toBe(Math.round(POINTS.link * FRESH.styleIncome));
    expect(rs.comboTimer).toBeCloseTo(FRESH.comboWindow);
    const freshTimer = rs.comboTimer;
    accrue(rs, 60, 7, true);
    expect(rs.timePts).toBeCloseTo(120 * FRESH.passiveIncome);
    const hard = createRunScore();
    hard.comboWindow = MAXED_LONG.comboWindow;
    hard.styleIncome = MAXED_LONG.styleIncome;
    expect(awardStyle(hard, POINTS.link)).toBeLessThan(style);
    expect(hard.comboTimer).toBeLessThan(freshTimer);
  });

  it('costs: first level stays cheap, later levels steepen', () => {
    expect(UPGRADE_COSTS[0]).toBe(150);
    expect(UPGRADE_COSTS_BY_ID.motor[0]).toBe(400);
    expect(UPGRADE_COSTS_BY_ID.parawing[0]).toBe(350);
    for (const costs of Object.values(UPGRADE_COSTS_BY_ID)) {
      for (let i = 1; i < costs.length; i++)
        expect(costs[i]).toBeGreaterThan(costs[i - 1]);
    }
    const total = Object.values(UPGRADE_COSTS_BY_ID)
      .flat().reduce((a, b) => a + b, 0);
    expect(total).toBe(32300); /* was 25,000 flat-era */
  });

  it('gear stays one-use at every level (difficulty never rations it)', () => {
    for (let lv = 1; lv <= 5; lv++) {
      expect(motorBoostSeconds(lv)).toBe(4);
      expect(parawingDuration(lv)).toBeGreaterThanOrEqual(8);
      expect(parawingDuration(lv)).toBeLessThanOrEqual(10);
    }
  });
});
