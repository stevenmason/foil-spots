import { describe, expect, it } from 'vitest';
import { FOILS } from '../src/config';
import {
  MAX_LEVEL, UPGRADE_COSTS, effectiveFoil, parseProgress,
} from '../src/progress';
import {
  POINTS, accrue, awardStyle, bankRun, checkSpeedTier, comboMultiplier,
  createRunScore, detectStyle,
} from '../src/scoring';

describe('scoring', () => {
  it('combo multiplier grows with style chain and caps', () => {
    expect(comboMultiplier(0)).toBe(1);
    expect(comboMultiplier(4)).toBeCloseTo(1.8);
    expect(comboMultiplier(50)).toBeCloseTo(2.6);
    const rs = createRunScore();
    expect(awardStyle(rs, POINTS.link)).toBe(50);
    expect(awardStyle(rs, POINTS.link)).toBe(60); /* x1.2 */
    expect(rs.combo).toBe(2);
    accrue(rs, 8, 0, false); /* combo timer expires */
    expect(rs.combo).toBe(0);
  });

  it('time and distance accrue steadily', () => {
    const rs = createRunScore();
    accrue(rs, 60, 7, true);
    expect(rs.timePts).toBeCloseTo(120);
    expect(rs.distPts).toBeCloseTo(16.8);
    expect(rs.score).toBeCloseTo(136.8);
  });

  it('speed tiers pay once each', () => {
    const rs = createRunScore();
    expect(checkSpeedTier(rs, 13)).toBe(0);
    expect(checkSpeedTier(rs, 17.5)).toBe(75);
    expect(checkSpeedTier(rs, 17.5)).toBe(0);
    expect(checkSpeedTier(rs, 30)).toBe(90 + 140 + 200);
  });

  it('detects pocket carve, big turn and landed jump', () => {
    const rs = createRunScore();
    let events: string[] = [];
    for (let i = 0; i < 100; i++) {
      events = events.concat(detectStyle(rs, {
        dt: 1 / 120, roll: 30, onWave: 0.8, heading: i * 0.02,
        clearance: 0.7, submersion: 0.9,
      }));
    }
    expect(rs.pocketCarves).toBe(1);
    expect(rs.bigTurns).toBeGreaterThanOrEqual(1);
    expect(events).toContain('pocketCarve');
    /* jump: airborne 0.5 s then foil back in */
    for (let i = 0; i < 60; i++) {
      detectStyle(rs, { dt: 1 / 120, roll: 0, onWave: 0, heading: 0, clearance: 1.1, submersion: 0 });
    }
    const landed = detectStyle(rs, {
      dt: 1 / 120, roll: 0, onWave: 0, heading: 0, clearance: 0.7, submersion: 0.9,
    });
    expect(landed).toContain('jump');
    expect(rs.jumps).toBe(1);
    expect(rs.airTime).toBeCloseTo(0.5, 1);
  });

  it('banking is idempotent and feeds lifetime stats', () => {
    const rs = createRunScore();
    rs.score = 321.9; rs.links = 2; rs.pocketCarves = 1;
    const first = bankRun(rs, { foilTime: 60, distance: 450, topSpeed: 9 });
    expect(first?.points).toBe(321);
    expect(bankRun(rs, { foilTime: 60, distance: 450, topSpeed: 9 })).toBeNull();
  });
});

describe('progress / upgrades', () => {
  it('parses corrupt and out-of-range progress safely', () => {
    expect(parseProgress('not json').points).toBe(0);
    const p = parseProgress(JSON.stringify({
      points: 500.7, upgrades: { speed: 99, glide: -2, turn: 2 },
      stats: { runs: 3.9, links: 'x' },
    }));
    expect(p.points).toBe(500);
    expect(p.upgrades.speed).toBe(MAX_LEVEL);
    expect(p.upgrades.glide).toBe(0);
    expect(p.upgrades.turn).toBe(2);
    expect(p.stats.runs).toBe(3);
    expect(p.stats.links).toBe(0);
  });

  it('costs rise per level', () => {
    for (let i = 1; i < UPGRADE_COSTS.length; i++) {
      expect(UPGRADE_COSTS[i]).toBeGreaterThan(UPGRADE_COSTS[i - 1]);
    }
  });

  it('every upgrade gain carries a physical tradeoff', () => {
    const base = FOILS[1];
    const speed = effectiveFoil(base, { speed: 5, glide: 0, turn: 0 });
    expect(speed.cd0).toBeLessThan(base.cd0);
    expect(speed.stallSpeed).toBeGreaterThan(base.stallSpeed);
    const glide = effectiveFoil(base, { speed: 0, glide: 5, turn: 0 });
    expect(glide.ar).toBeGreaterThan(base.ar);
    expect(glide.stallSpeed).toBeLessThan(base.stallSpeed);
    expect(glide.maxRoll).toBeLessThan(base.maxRoll);
    const turn = effectiveFoil(base, { speed: 0, glide: 0, turn: 5 });
    expect(turn.maxRoll).toBeGreaterThan(base.maxRoll);
    expect(turn.rollRate).toBeGreaterThan(base.rollRate);
    expect(turn.cd0).toBeGreaterThan(base.cd0);
  });
});
