import { describe, expect, it } from 'vitest';
import {
  POWERED_SCORE_FACTOR, batteryRecharge, maxRescues, motorCapacity,
  motorThrust, parawingDrive, parawingTurnFactor, parawingUpwindDrag,
  poweredFactor, rescueCost, windAt,
} from '../src/gear';
import { HARBOUR_WIND } from '../src/areas';
import { FOILS } from '../src/config';
import {
  UPGRADE_COSTS_BY_ID, effectiveFoil, parseProgress,
} from '../src/progress';
import {
  POINTS, accrue, awardStyle, checkSpeedTier, createRunScore, detectStyle,
} from '../src/scoring';

const W = { storm: 0, sunset: 0, harbour: 0, lake: 0 };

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
    /* zone edge veers smoothly, never snaps */
    const edge = windAt({ ...W, harbour: 0.5 }, { dx: 0, dz: 0, speed: 0 });
    /* opposing winds veer through east with a speed dip at the
       convergence edge — direction between, strength below both */
    expect(edge.dz).toBeGreaterThan(home.dz);
    expect(edge.dz).toBeLessThan(harbour.dz);
    expect(edge.speed).toBeLessThan(home.speed);
  });
});

describe('motor', () => {
  it('level 0 is no motor; capacity/thrust grow per level', () => {
    expect(motorCapacity(0)).toBe(0);
    expect(motorThrust(0, 3)).toBe(0);
    expect(maxRescues(0)).toBe(0);
    for (let lv = 1; lv < 5; lv++) {
      expect(motorCapacity(lv + 1)).toBeGreaterThan(motorCapacity(lv));
      expect(motorThrust(lv + 1, 3)).toBeGreaterThan(motorThrust(lv, 3));
    }
    expect(maxRescues(1)).toBe(1);
    expect(maxRescues(5)).toBe(3);
  });

  it('thrust is a restart tool: strong slow, gone at top speed', () => {
    expect(motorThrust(1, 2)).toBeGreaterThan(1.2);
    expect(motorThrust(1, 14)).toBe(0); /* 27 kn: no help */
    expect(motorThrust(5, 14)).toBe(0);
    expect(motorThrust(3, 6)).toBeGreaterThan(motorThrust(3, 10));
  });

  it('rescue costs a big battery bite; recharge needs a wave face', () => {
    expect(rescueCost(1)).toBeGreaterThan(motorCapacity(1) * 0.25);
    /* two rescues at L1 would need more than a full battery */
    expect(rescueCost(1) * 2).toBeLessThan(motorCapacity(1));
    expect(batteryRecharge(0, 8, 4)).toBe(0);       /* flat: nothing */
    expect(batteryRecharge(0.9, 3, 4)).toBe(0);     /* slow: nothing */
    expect(batteryRecharge(0.9, 8, 4)).toBeGreaterThan(0.3);
  });
});

describe('parawing', () => {
  const wind = { dx: 0.66, dz: 0.75, speed: 9.5 }; /* harbour */
  it('drives downwind, nothing upwind, fades at target speed', () => {
    const down = parawingDrive(1, wind, 3 * 0.66, 3 * 0.75, 0.66, 0.75, 1);
    expect(down).toBeGreaterThan(0.5);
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

describe('powered scoring cannot farm', () => {
  it('powered factor applies to accrue and style, combo frozen', () => {
    expect(poweredFactor(false, 0)).toBe(1);
    expect(poweredFactor(true, 0)).toBe(POWERED_SCORE_FACTOR);
    expect(poweredFactor(false, 1)).toBe(POWERED_SCORE_FACTOR);
    const free = createRunScore(); accrue(free, 60, 9, true, 1);
    const powered = createRunScore();
    accrue(powered, 60, 9, true, POWERED_SCORE_FACTOR);
    expect(powered.score).toBeCloseTo(free.score * POWERED_SCORE_FACTOR);
    const rs = createRunScore(); rs.powered = true;
    expect(awardStyle(rs, POINTS.link)).toBe(Math.round(50 * 0.25));
    expect(rs.combo).toBe(0); /* no combo growth under power */
    rs.powered = false;
    expect(awardStyle(rs, POINTS.link)).toBe(50);
    expect(rs.combo).toBe(1);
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
    expect(old.stats.motorRescues).toBe(0);
    const bad = parseProgress(JSON.stringify({
      upgrades: { motor: 99, parawing: -3 },
    }));
    expect(bad.upgrades.motor).toBe(5);
    expect(bad.upgrades.parawing).toBe(0);
  });

  it('gear carries physical drag tradeoffs', () => {
    const base = FOILS[1];
    const none = { speed: 0, glide: 0, turn: 0, motor: 0, parawing: 0 };
    const motor = effectiveFoil(base, { ...none, motor: 5 });
    expect(motor.mastDrag).toBeGreaterThan(base.mastDrag);
    const wing = effectiveFoil(base, { ...none, parawing: 5 });
    expect(wing.cd0).toBeGreaterThan(base.cd0);
  });
});
