import { describe, expect, it } from 'vitest';
import { FOILS } from '../src/config';
import {
  MAX_LEVEL, UPGRADE_COSTS, effectiveFoil, parseProgress,
} from '../src/progress';
import {
  POINTS, accrue, awardStyle, bankRun, checkSpeedTier, comboMultiplier,
  createRunScore, detectStyle, primeSpeedTiers,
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

  it('launch speed does not farm the first speed tier on restart', () => {
    /* every start launches at 7.4 m/s = 14.39 kn, above the 14 kn
       tier: primed away, it pays nothing no matter how often the
       run is restarted and banked */
    for (let restart = 0; restart < 5; restart++) {
      const rs = createRunScore();
      primeSpeedTiers(rs, 7.4 * 1.944);
      expect(checkSpeedTier(rs, 7.4 * 1.944)).toBe(0);
      expect(rs.score).toBe(0);
      /* genuinely reaching the next tier still pays that tier only */
      expect(checkSpeedTier(rs, 17.5)).toBe(50);
    }
  });

  it('speed tiers are area-multiplied like other points', () => {
    const rs = createRunScore();
    primeSpeedTiers(rs, 7.4 * 1.944);
    rs.areaMult = 2.2; /* Storm Island centre */
    expect(checkSpeedTier(rs, 20.5)).toBe(Math.round((50 + 90) * 2.2));
    expect(rs.speedPts).toBe(Math.round((50 + 90) * 2.2));
    const edge = createRunScore();
    edge.areaMult = 1.43; /* continuous multiplier at the zone edge */
    expect(checkSpeedTier(edge, 14.5)).toBe(Math.round(25 * 1.43));
  });

  it('big turn cannot be farmed by holding one circle', () => {
    const rs = createRunScore();
    const step = (roll: number, heading: number, dt = 1 / 60) =>
      detectStyle(rs, { dt, roll, onWave: 0, heading, clearance: 0.7, submersion: 0.9 });
    /* 20 s of continuous banked circling, heading wrapping round and
       round: exactly one big turn, not one per 60 degrees */
    let heading = 0;
    for (let i = 0; i < 20 * 60; i++) { heading += 0.02; step(32, heading); }
    expect(rs.bigTurns).toBe(1);

    /* fresh run: a brief unbank inside the cooldown does not let a
       second turn fire early */
    const rs2 = createRunScore();
    const step2 = (roll: number, h: number) =>
      detectStyle(rs2, { dt: 1 / 60, roll, onWave: 0, heading: h, clearance: 0.7, submersion: 0.9 });
    let h2 = 0;
    for (let i = 0; i < 90; i++) { h2 += 0.02; step2(32, h2); }
    expect(rs2.bigTurns).toBe(1);
    for (let i = 0; i < 30; i++) step2(0, h2); /* unbank: re-arms */
    for (let i = 0; i < 120; i++) { h2 -= 0.02; step2(-32, h2); }
    expect(rs2.bigTurns).toBe(1); /* cooldown still running */
    for (let i = 0; i < 5 * 60; i++) step2(0, h2);
    for (let i = 0; i < 120; i++) { h2 += 0.02; step2(32, h2); }
    expect(rs2.bigTurns).toBe(2);
    /* unbank + cooldown expiry: a fresh committed turn counts again
       (linked S-turns still pay) */
    for (let i = 0; i < 5 * 60; i++) step(0, heading);
    for (let i = 0; i < 120; i++) { heading -= 0.02; step(-32, heading); }
    expect(rs.bigTurns).toBe(2);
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
    const speed = effectiveFoil(base, { speed: 5, glide: 0, turn: 0, stamina: 0, motor: 0, parawing: 0 });
    expect(speed.cd0).toBeLessThan(base.cd0);
    expect(speed.stallSpeed).toBeGreaterThan(base.stallSpeed);
    const glide = effectiveFoil(base, { speed: 0, glide: 5, turn: 0, stamina: 0, motor: 0, parawing: 0 });
    expect(glide.ar).toBeGreaterThan(base.ar);
    expect(glide.stallSpeed).toBeLessThan(base.stallSpeed);
    expect(glide.yawRate).toBeLessThan(base.yawRate);
    const turn = effectiveFoil(base, { speed: 0, glide: 0, turn: 5, stamina: 0, motor: 0, parawing: 0 });
    expect(turn.maxRoll).toBe(base.maxRoll);
    expect(turn.yawRate).toBeGreaterThan(base.yawRate);
    expect(turn.rollRate).toBeGreaterThan(base.rollRate);
    expect(turn.cd0).toBeGreaterThan(base.cd0);
  });
});

describe('combo refresh rules + gear-end tier priming', () => {
  it('perfect-pump/stall-save style awards pay but do not grow/refresh combo', () => {
    const rs = createRunScore();
    awardStyle(rs, POINTS.link); /* combo 1, timer 7 */
    rs.comboTimer = 2;
    const pts = awardStyle(rs, POINTS.perfectPump, undefined,
      { refreshCombo: false });
    expect(pts).toBe(Math.round(POINTS.perfectPump * 1.2)); /* multiplier applies */
    expect(rs.combo).toBe(1);
    expect(rs.comboTimer).toBe(2); /* not refreshed */
    awardStyle(rs, POINTS.stallSave, undefined, { refreshCombo: false });
    expect(rs.combo).toBe(1);
    expect(rs.comboTimer).toBe(2);
    /* ordinary style still grows + refreshes */
    awardStyle(rs, POINTS.link);
    expect(rs.combo).toBe(2);
    expect(rs.comboTimer).toBe(7);
  });

  it('tiers met under power are primed away when gear ends', () => {
    const rs = createRunScore();
    primeSpeedTiers(rs, 7.4 * 1.944); /* launch */
    rs.powered = true;
    expect(checkSpeedTier(rs, 24)).toBe(0); /* boost to 24 kn pays nothing */
    rs.powered = false;
    primeSpeedTiers(rs, 24); /* gear-end priming at coast speed */
    expect(checkSpeedTier(rs, 24)).toBe(0); /* no coast-out payout */
    expect(checkSpeedTier(rs, 26.5)).toBe(200); /* genuinely faster pays */
  });
});
