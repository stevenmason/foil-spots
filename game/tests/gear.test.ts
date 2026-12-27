import { describe, expect, it } from 'vitest';
import {
  MOTOR_BOOST_SECONDS, POWERED_SCORE_FACTOR, isGearPowered,
  motorBoostSeconds, motorThrust, parawingDrive, parawingDuration,
  parawingTurnFactor, parawingUpwindDrag, poweredFactor, windAt,
} from '../src/gear';
import { HARBOUR_WIND } from '../src/areas';
import { FOILS, railCatch, rollSpring } from '../src/config';
import {
  UPGRADE_COSTS_BY_ID, effectiveFoil, parseProgress,
} from '../src/progress';
import {
  POINTS, accrue, awardStyle, checkSpeedTier, createRunScore, detectStyle,
} from '../src/scoring';

const W = { storm: 0, sunset: 0, harbour: 0, lake: 0, paradise: 0 };

describe('wind field', () => {
  it('home wind travels with the swell, harbour bends SE, lake calms', () => {
    const home = windAt({ ...W }, { dx: 0, dz: 0, speed: 0 });
    expect(home.dz).toBeLessThan(-0.9); /* onshore, toward -Z */
    expect(home.speed).toBeCloseTo(7, 0);
    const harbour = windAt({ ...W, harbour: 1 }, { dx: 0, dz: 0, speed: 0 });
    expect(harbour.dx).toBeGreaterThan(0.5);
    expect(harbour.dz).toBeGreaterThan(0.5);
    expect(harbour.speed).toBeGreaterThan(8.5);
    expect(harbour.dx).toBeCloseTo(HARBOUR_WIND.dx, 1);
    const lake = windAt({ ...W, lake: 1 }, { dx: 0, dz: 0, speed: 0 });
    expect(lake.speed).toBeLessThan(3.5);
    const storm = windAt({ ...W, storm: 1 }, { dx: 0, dz: 0, speed: 0 });
    expect(storm.speed).toBeGreaterThan(11);
    /* paradise: lovely light breeze, still following the swell */
    const paradise = windAt({ ...W, paradise: 1 }, { dx: 0, dz: 0, speed: 0 });
    expect(paradise.speed).toBeGreaterThan(3.5);
    expect(paradise.speed).toBeLessThan(5.5);
    expect(paradise.dz).toBeLessThan(-0.9);
    /* zone edge veers smoothly, never snaps */
    const edge = windAt({ ...W, harbour: 0.5 }, { dx: 0, dz: 0, speed: 0 });
    /* opposing winds veer through east with a speed dip at the
       convergence edge — direction between, strength below both */
    expect(edge.dz).toBeGreaterThan(home.dz);
    expect(edge.dz).toBeLessThan(harbour.dz);
    expect(edge.speed).toBeLessThan(home.speed);
  });
});

describe('motor: one 4 s boost per run', () => {
  it('level 0 is no motor; boost is 4 s at every level (quality, not quantity)', () => {
    expect(motorBoostSeconds(0)).toBe(0);
    expect(motorThrust(0, 3)).toBe(0);
    for (let lv = 1; lv <= 5; lv++) {
      expect(motorBoostSeconds(lv)).toBe(MOTOR_BOOST_SECONDS);
      expect(MOTOR_BOOST_SECONDS).toBe(4);
    }
    /* upgrades buy thrust, never a second/longer boost */
    for (let lv = 1; lv < 5; lv++) {
      expect(motorThrust(lv + 1, 3)).toBeGreaterThan(motorThrust(lv, 3));
    }
  });

  it('boost is a clutch tool: strong slow, gone at top speed', () => {
    expect(motorThrust(1, 2)).toBeGreaterThan(1.8);
    expect(motorThrust(1, 14)).toBe(0); /* 27 kn: no help */
    expect(motorThrust(5, 15)).toBe(0);
    expect(motorThrust(3, 6)).toBeGreaterThan(motorThrust(3, 12));
    /* higher levels keep helping a little faster (fade later) */
    expect(motorThrust(5, 10)).toBeGreaterThan(motorThrust(1, 10));
  });
});

describe('parawing: one extra-life deploy per run', () => {
  const wind = { dx: 0.66, dz: 0.75, speed: 9.5 }; /* harbour */
  it('deploy lasts ~10 s; levels stretch it a little, never add one', () => {
    expect(parawingDuration(0)).toBe(0);
    for (let lv = 1; lv <= 5; lv++) {
      expect(parawingDuration(lv)).toBeGreaterThanOrEqual(8);
      expect(parawingDuration(lv)).toBeLessThanOrEqual(11);
    }
    expect(parawingDuration(5)).toBeGreaterThan(parawingDuration(1));
  });
  it('drives downwind, nothing upwind, fades at target speed', () => {
    const down = parawingDrive(1, wind, 3 * 0.66, 3 * 0.75, 0.66, 0.75, 1);
    expect(down).toBeGreaterThan(1.35); /* x1.6 review pass: was ~0.89 */
    expect(down).toBeLessThan(1.55);
    const up = parawingDrive(1, wind, 0, 0, -0.66, -0.75, 1);
    expect(up).toBe(0);
    const cross = parawingDrive(1, wind, 0, 0, -0.75, 0.66, 1);
    expect(cross).toBeGreaterThan(0); /* apparent wind still pushes */
    expect(cross).toBeLessThan(down);
    /* at/above target speed the drive lets go */
    const fast = parawingDrive(1, wind, 12 * 0.66, 12 * 0.75, 0.66, 0.75, 1);
    expect(fast).toBe(0);
    /* higher level drives harder and faster */
    expect(parawingDrive(5, wind, 3 * 0.66, 3 * 0.75, 0.66, 0.75, 1))
      .toBeGreaterThan(down);
    /* stowed / unowned = nothing */
    expect(parawingDrive(1, wind, 0, 0, 0.66, 0.75, 0)).toBe(0);
    expect(parawingDrive(0, wind, 0, 0, 0.66, 0.75, 1)).toBe(0);
  });

  it('turn authority is cut while up; upwind drag punishes pumping out', () => {
    expect(parawingTurnFactor(0)).toBe(1);
    expect(parawingTurnFactor(1)).toBeCloseTo(0.42);
    expect(parawingUpwindDrag(3, wind, -0.66, -0.75, 1)).toBeGreaterThan(0);
    expect(parawingUpwindDrag(3, wind, 0.66, 0.75, 1)).toBe(0);
  });
});

describe('powered seconds pay 0 and freeze the combo', () => {
  it('powered factor is 0; accrue pays nothing and combo clock freezes', () => {
    expect(POWERED_SCORE_FACTOR).toBe(0);
    expect(poweredFactor(false)).toBe(1);
    expect(poweredFactor(true)).toBe(0);
    expect(isGearPowered(0, false, 0)).toBe(false);
    expect(isGearPowered(2, false, 0)).toBe(true);   /* boost running */
    expect(isGearPowered(0, true, 0)).toBe(true);    /* wing deploying */
    expect(isGearPowered(0, false, 0.4)).toBe(true); /* wing collapsing */
    expect(isGearPowered(0, false, 0.02)).toBe(false);
    const rs = createRunScore();
    awardStyle(rs, POINTS.link); awardStyle(rs, POINTS.link);
    expect(rs.combo).toBe(2);
    const scoreBefore = rs.score, timerBefore = rs.comboTimer;
    accrue(rs, 10, 9, true, poweredFactor(true)); /* 10 powered seconds */
    expect(rs.score).toBe(scoreBefore);           /* 0 points */
    expect(rs.combo).toBe(2);                     /* chain survives */
    expect(rs.comboTimer).toBe(timerBefore);      /* clock frozen */
    accrue(rs, 10, 9, true, poweredFactor(false));
    expect(rs.score).toBeGreaterThan(scoreBefore);
    expect(rs.combo).toBe(0); /* unpowered time decays it again */
  });

  it('style pays 0 under power and does not grow/refresh combo', () => {
    const rs = createRunScore(); rs.powered = true;
    rs.combo = 3; rs.comboTimer = 5;
    expect(awardStyle(rs, POINTS.link)).toBe(0);
    expect(rs.score).toBe(0);
    expect(rs.combo).toBe(3);
    expect(rs.comboTimer).toBe(5);
    rs.powered = false;
    expect(awardStyle(rs, POINTS.link)).toBeGreaterThan(50);
    expect(rs.combo).toBe(4);
  });

  it('speed tiers neither pay nor consume under power', () => {
    const rs = createRunScore(); rs.powered = true;
    expect(checkSpeedTier(rs, 30)).toBe(0);
    expect(rs.speedTier).toBe(0);
    rs.powered = false;
    expect(checkSpeedTier(rs, 30)).toBeGreaterThan(0);
  });

  it('style detectors freeze under power', () => {
    const rs = createRunScore(); rs.powered = true;
    for (let i = 0; i < 200; i++) {
      detectStyle(rs, { dt: 1 / 60, roll: 35, onWave: 0.9,
        heading: i * 0.03, clearance: 0.7, submersion: 0.9 });
    }
    expect(rs.pocketCarves).toBe(0);
    expect(rs.bigTurns).toBe(0);
    expect(rs.score).toBe(0);
  });
});

describe('gear shop / progress', () => {
  it('gear costs rise and unlock above foil tweaks', () => {
    for (const id of ['motor', 'parawing'] as const) {
      const costs = UPGRADE_COSTS_BY_ID[id];
      expect(costs[0]).toBeGreaterThan(150);
      for (let i = 1; i < costs.length; i++) {
        expect(costs[i]).toBeGreaterThan(costs[i - 1]);
      }
    }
  });

  it('old saves parse with gear at level 0; corrupt gear clamps', () => {
    const old = parseProgress(JSON.stringify({
      points: 100, upgrades: { speed: 2, glide: 1, turn: 0 },
    }));
    expect(old.upgrades.motor).toBe(0);
    expect(old.upgrades.parawing).toBe(0);
    expect(old.stats.motorBoosts).toBe(0);
    expect(old.stats.parawingDeploys).toBe(0);
    /* pre-rework saves: auto-rescue tally carries into motor boosts */
    const legacy = parseProgress(JSON.stringify({
      stats: { motorRescues: 7, parawingTime: 42 },
    }));
    expect(legacy.stats.motorBoosts).toBe(7);
    expect(legacy.stats.parawingTime).toBe(42);
    const bad = parseProgress(JSON.stringify({
      upgrades: { motor: 99, parawing: -3 },
    }));
    expect(bad.upgrades.motor).toBe(5);
    expect(bad.upgrades.parawing).toBe(0);
  });

  it('gear carries physical drag tradeoffs', () => {
    const base = FOILS[1];
    const none = { speed: 0, glide: 0, turn: 0, stamina: 0, motor: 0, parawing: 0 };
    const motor = effectiveFoil(base, { ...none, motor: 5 });
    expect(motor.mastDrag).toBeGreaterThan(base.mastDrag);
    const wing = effectiveFoil(base, { ...none, parawing: 5 });
    expect(wing.cd0).toBeGreaterThan(base.cd0);
  });
});

describe('roll spring + rail catch', () => {
  it('rollRate wires into stiffness: surf > mid > glide, turn upgrades quicken', () => {
    const s = FOILS.map((f) => rollSpring(f.rollRate, 1).stiffness);
    expect(s[0]).toBeGreaterThan(s[1]);
    expect(s[1]).toBeGreaterThan(s[2]);
    /* Mid keeps its tuned feel (was stiffness 24 at full input) */
    expect(s[1]).toBeGreaterThan(22);
    expect(s[1]).toBeLessThan(28);
    expect(rollSpring(2.1 * Math.pow(1.08, 5), 1).stiffness)
      .toBeGreaterThan(s[1] * 1.8);
    /* gentle input is softer than committed input */
    expect(rollSpring(2.1, 0).stiffness)
      .toBeLessThan(rollSpring(2.1, 1).stiffness);
  });

  it('rail catch is reachable on every foil, gentle touchdowns safe', () => {
    for (const f of FOILS) {
      /* only big-carve bank can catch a rail; glide's 30deg cap cannot */
      expect(railCatch(44, f.maxRoll, -2)).toBe(true);
      expect(railCatch(-44, f.maxRoll, -2)).toBe(true);
      expect(railCatch(f.maxRoll, f.maxRoll, -0.5)).toBe(false);
      expect(railCatch(f.maxRoll * 0.5, f.maxRoll, -3)).toBe(false);
    }
  });
});
