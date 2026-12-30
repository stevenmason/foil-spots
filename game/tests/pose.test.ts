import { describe, expect, it } from 'vitest';
import { PROPORTIONS, bodyLeanDeg, carveCommit, computePose, pumpArmSwing, twoBoneIK, vec, type PoseInput, type Vec } from '../src/pose';
import { SUITS, suitByIdx } from '../src/suits';

const base: PoseInput = {
  mode: 'riding', crouch: 0.3, rollDeg: 0, armSwing: 0, pumpPhase: -1,
  air: 0, stallLevel: 0, crashT: 0, t: 0,
};
const d = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe('rider pose (IK proportions)', () => {
  it('limb lengths stay anatomical in every pose', () => {
    const poses = [
      computePose(base),
      computePose({ ...base, crouch: 0 }),
      computePose({ ...base, crouch: 1, armSwing: -1, pumpPhase: 0.15 }),
      computePose({ ...base, crouch: 0.1, armSwing: 1, pumpPhase: 0.65 }),
      computePose({ ...base, rollDeg: 44 }),
      computePose({ ...base, rollDeg: -44 }),
      computePose({ ...base, air: 1 }),
      computePose({ ...base, stallLevel: 2, t: 1.3 }),
      computePose({ ...base, mode: 'menu', crouch: 0.22, t: 2 }),
      computePose({ ...base, mode: 'crashed', crashT: 0.9, t: 3 }),
    ];
    for (const p of poses) {
      expect(d(p.hipLead, p.kneeLead)).toBeCloseTo(PROPORTIONS.thigh, 2);
      expect(d(p.kneeLead, p.ankleLead)).toBeCloseTo(PROPORTIONS.shin, 2);
      expect(d(p.hipTrail, p.kneeTrail)).toBeCloseTo(PROPORTIONS.thigh, 2);
      expect(d(p.kneeTrail, p.ankleTrail)).toBeCloseTo(PROPORTIONS.shin, 2);
      expect(d(p.shoulderLead, p.elbowLead)).toBeCloseTo(PROPORTIONS.upperArm, 2);
      expect(d(p.elbowLead, p.wristLead)).toBeCloseTo(PROPORTIONS.forearm, 2);
      expect(d(p.shoulderTrail, p.elbowTrail)).toBeCloseTo(PROPORTIONS.upperArm, 2);
      expect(d(p.elbowTrail, p.wristTrail)).toBeCloseTo(PROPORTIONS.forearm, 2);
      /* head above shoulders, feet on the deck unless crashed */
      expect(p.head.y).toBeGreaterThan(p.shoulderC.y);
      if (p.crashK === 0) {
        expect(p.ankleLead.y).toBeCloseTo(PROPORTIONS.ankleHeight, 5);
        expect(p.ankleLead.z).toBeGreaterThan(p.ankleTrail.z);
      }
    }
  });

  it('two-bone IK bends toward the pole', () => {
    const j = twoBoneIK(vec(0, 1, 0), vec(0, 0.2, 0), 0.44, 0.44, vec(0, 0, 1));
    expect(j.z).toBeGreaterThan(0.1); /* knee forward */
    expect(d(vec(0, 1, 0), j)).toBeCloseTo(0.44, 3);
  });

  it('normal turns counter-lean: mass stays over the board, both ways', () => {
    /* Board-local x toward the outside rail is the counter-lean: the
       board banks under the rider while hips/torso stay over it.
       World x (board roll applied) is what "mass over board" means. */
    const worldX = (p: ReturnType<typeof computePose>, rollDeg: number, v: Vec) => {
      const r = rollDeg * Math.PI / 180;
      return v.x * Math.cos(r) - v.y * Math.sin(r);
    };
    for (const roll of [20, -20]) {
      const p = computePose({ ...base, rollDeg: roll });
      const inside = roll > 0 ? -1 : 1;
      /* hips shifted toward the OUTSIDE rail in board-local space */
      expect(p.hipC.x * inside).toBeLessThan(-0.08);
      expect(p.shoulderC.x * inside).toBeLessThan(p.hipC.x * inside);
      /* but in the world the mass is still near the board centreline,
         leaning only a fraction of the board bank */
      expect(Math.abs(worldX(p, roll, p.hipC))).toBeLessThan(0.16);
      expect(Math.abs(worldX(p, roll, p.shoulderC))).toBeLessThan(0.24);
      expect(Math.abs(p.bodyLeanDeg)).toBeLessThan(Math.abs(roll) * 0.5);
      expect(p.carveCommit).toBe(0);
      /* head stabilises against the bank */
      expect(Math.sign(p.headRoll)).toBe(-Math.sign(roll));
      expect(Math.abs(p.headRoll)).toBeGreaterThan(0.1);
    }
    /* a hint of arm balance, not a windmill: inside hand a touch low */
    const right = computePose({ ...base, rollDeg: 20 });
    const flat = computePose(base);
    expect(right.wristTrail.y).toBeLessThan(flat.wristTrail.y - 0.01);
    expect(right.wristLead.y).toBeGreaterThan(flat.wristLead.y + 0.01);
    expect(Math.abs(right.wristTrail.y - flat.wristTrail.y)).toBeLessThan(0.07);
    /* head looks into the turn */
    expect(right.headYaw).toBeLessThan(0);
    expect(computePose({ ...base, rollDeg: -20 }).headYaw).toBeGreaterThan(0);
  });

  it('only big carves throw the weight into the turn', () => {
    expect(carveCommit(20)).toBe(0);
    expect(carveCommit(44)).toBe(1);
    expect(bodyLeanDeg(20)).toBeCloseTo(7.6, 1);
    expect(bodyLeanDeg(44)).toBeCloseTo(44, 1);
    expect(bodyLeanDeg(-44)).toBeCloseTo(-44, 1);
    /* lean fraction rises monotonically with bank */
    let prev = 0;
    for (let roll = 0; roll <= 50; roll += 2) {
      const frac = roll === 0 ? 0.38 : bodyLeanDeg(roll) / roll;
      expect(frac).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = frac;
    }
    const worldX = (rollDeg: number, v: Vec) => {
      const r = rollDeg * Math.PI / 180;
      return v.x * Math.cos(r) - v.y * Math.sin(r);
    };
    const big = computePose({ ...base, rollDeg: 44 });
    const bigLeft = computePose({ ...base, rollDeg: -44 });
    /* shoulders well inside the board centreline in the world */
    expect(worldX(44, big.shoulderC)).toBeLessThan(-0.6);
    expect(worldX(-44, bigLeft.shoulderC)).toBeGreaterThan(0.6);
    expect(big.carveCommit).toBe(1);
    /* inside hand drops clearly only now */
    const flat = computePose(base);
    expect(big.wristTrail.y).toBeLessThan(flat.wristTrail.y - 0.06);
    expect(big.wristLead.y).toBeGreaterThan(flat.wristLead.y + 0.06);
  });

  it('arms stay natural: soft elbows, no IK flips across sweeps', () => {
    const poses = [
      computePose(base),
      computePose({ ...base, air: 1 }),
      computePose({ ...base, mode: 'menu', t: 1 }),
      computePose({ ...base, mode: 'crashed', crashT: 0.9, t: 1 }),
      computePose({ ...base, rollDeg: 44 }),
      computePose({ ...base, rollDeg: -44 }),
    ];
    for (const p of poses) {
      /* wrist never at full lock-out nor jammed into the shoulder */
      for (const [sh, wr] of [[p.shoulderLead, p.wristLead], [p.shoulderTrail, p.wristTrail]] as const) {
        expect(d(sh, wr)).toBeLessThan(PROPORTIONS.upperArm + PROPORTIONS.forearm - 0.04);
        expect(d(sh, wr)).toBeGreaterThan(0.3);
      }
      /* elbows point down/back: below the shoulder-wrist midpoint */
      expect(p.elbowLead.y).toBeLessThan((p.shoulderLead.y + p.wristLead.y) / 2 + 0.05);
      expect(p.elbowTrail.y).toBeLessThan((p.shoulderTrail.y + p.wristTrail.y) / 2 + 0.05);
    }
    /* continuity: sweeping roll and pump swing in small steps must
       never snap an elbow/wrist to a new branch (the funny flip) */
    let prev = computePose({ ...base, rollDeg: -50 });
    for (let roll = -49; roll <= 50; roll += 1) {
      const p = computePose({ ...base, rollDeg: roll });
      expect(d(p.elbowLead, prev.elbowLead)).toBeLessThan(0.07);
      expect(d(p.elbowTrail, prev.elbowTrail)).toBeLessThan(0.07);
      expect(d(p.wristLead, prev.wristLead)).toBeLessThan(0.07);
      prev = p;
    }
    prev = computePose({ ...base, armSwing: -1, pumpPhase: 0 });
    for (let i = 1; i <= 20; i++) {
      const phase = i / 20;
      const p = computePose({ ...base, armSwing: pumpArmSwing(phase), pumpPhase: phase });
      expect(d(p.elbowLead, prev.elbowLead)).toBeLessThan(0.09);
      expect(d(p.elbowTrail, prev.elbowTrail)).toBeLessThan(0.09);
      prev = p;
    }
    /* no windmill outside a stall: hands are time-invariant riding */
    const a = computePose({ ...base, t: 0 });
    const b = computePose({ ...base, t: 0.24 });
    expect(d(a.wristLead, b.wristLead)).toBeCloseTo(0, 6);
    const s1 = computePose({ ...base, stallLevel: 2, t: 0 });
    const s2 = computePose({ ...base, stallLevel: 2, t: 0.24 });
    expect(d(s1.wristLead, s2.wristLead)).toBeGreaterThan(0.05);
  });

  it('pump counter-swing: arms oppose around the common drive', () => {
    const early = computePose({ ...base, armSwing: 0, pumpPhase: 0.25 });
    const late = computePose({ ...base, armSwing: 0, pumpPhase: 0.75 });
    /* lead-minus-trail hand height flips sign through the stroke */
    expect(early.wristLead.y - early.wristTrail.y)
      .toBeGreaterThan(late.wristLead.y - late.wristTrail.y + 0.08);
  });

  it('pump dip crouches low with arms down, drive extends up/forward', () => {
    const dip = computePose({ ...base, crouch: 0.85, armSwing: -1, pumpPhase: 0.15 });
    const drive = computePose({ ...base, crouch: 0.15, armSwing: 1, pumpPhase: 0.65 });
    expect(dip.hipC.y).toBeLessThan(drive.hipC.y - 0.15);
    expect(dip.wristLead.y).toBeLessThan(drive.wristLead.y - 0.2);
    expect(drive.wristLead.z).toBeGreaterThan(dip.wristLead.z + 0.15);
    /* knees bend deeper in the dip (knee further forward of hip-ankle line) */
    expect(dip.kneeLead.z).toBeGreaterThan(drive.kneeLead.z);
  });

  it('pump arm swing wiring: down in the dip, up in the drive', () => {
    /* main.ts feeds pumpArmSwing(phase) into the pose; the old
       +sin(2π·phase) wiring was inverted against crouch/board dip */
    expect(pumpArmSwing(0.15)).toBeLessThan(-0.7);  /* load-up dip */
    expect(pumpArmSwing(0.25)).toBeCloseTo(-1);
    expect(pumpArmSwing(0.65)).toBeGreaterThan(0.7); /* drive */
    expect(pumpArmSwing(0.75)).toBeCloseTo(1);
    expect(pumpArmSwing(0)).toBeCloseTo(0);
    expect(pumpArmSwing(1)).toBeCloseTo(0);
    const dip = computePose({ ...base, crouch: 0.85, armSwing: pumpArmSwing(0.15), pumpPhase: 0.15 });
    const drive = computePose({ ...base, crouch: 0.15, armSwing: pumpArmSwing(0.65), pumpPhase: 0.65 });
    expect(dip.wristLead.y).toBeLessThan(drive.wristLead.y - 0.2);
    expect(drive.wristLead.z).toBeGreaterThan(dip.wristLead.z + 0.15);
  });

  it('air raises both arms; stall crouches, drops head and shudders', () => {
    const air = computePose({ ...base, air: 1 });
    const flat = computePose(base);
    expect(air.wristLead.y).toBeGreaterThan(flat.wristLead.y + 0.3);
    expect(air.wristTrail.y).toBeGreaterThan(flat.wristTrail.y + 0.3);
    expect(air.headPitch).toBeLessThan(flat.headPitch);
    const stallA = computePose({ ...base, stallLevel: 2, t: 0 });
    const stallB = computePose({ ...base, stallLevel: 2, t: 0.033 });
    expect(stallA.hipC.y).toBeLessThan(flat.hipC.y);
    expect(stallA.headPitch).toBeGreaterThan(flat.headPitch);
    expect(Math.abs(stallA.hipC.x - stallB.hipC.x)).toBeGreaterThan(0.005);
    const calm = computePose({ ...base, stallLevel: 2, t: 0.033, reducedMotion: true });
    const calm0 = computePose({ ...base, stallLevel: 2, t: 0, reducedMotion: true });
    expect(calm.hipC.x).toBeCloseTo(calm0.hipC.x, 6);
  });

  it('crash throws arms up, body down/back, feet off, cap off', () => {
    const flat = computePose(base);
    const crash = computePose({ ...base, mode: 'crashed', crashT: 0.9, t: 1 });
    /* hands flail above the (falling) shoulders/head, even though the
       whole body is dropping toward the water */
    expect(crash.wristLead.y).toBeGreaterThan(crash.shoulderC.y + 0.25);
    expect(crash.wristLead.y).toBeGreaterThan(flat.wristLead.y - 0.15);
    expect(crash.hipC.y).toBeLessThan(flat.hipC.y - 0.3);
    expect(crash.hipC.z).toBeLessThan(flat.hipC.z - 0.2);
    expect(crash.ankleLead.y).toBeGreaterThan(flat.ankleLead.y + 0.15);
    expect(crash.capFly).toBe(1);
    const early = computePose({ ...base, mode: 'crashed', crashT: 0.1, t: 1 });
    expect(early.capFly).toBeGreaterThan(0);
    expect(early.capFly).toBeLessThan(0.5);
  });

  it('hands natural: hip height, close in, carve counterbalance (30 Dec)', () => {
    const flat = computePose(base);
    /* hands hover just above the hips, not chest-high and 1 m apart */
    for (const w of [flat.wristLead, flat.wristTrail]) {
      expect(w.y - flat.hipC.y).toBeGreaterThan(0);
      expect(w.y - flat.hipC.y).toBeLessThan(0.18);
    }
    expect(d(flat.wristLead, flat.wristTrail)).toBeLessThan(0.85);
    /* lead hand no longer reaches past the front foot */
    expect(flat.wristLead.z).toBeLessThan(flat.ankleLead.z + 0.1);
    /* normal carve: outside hand clearly lifts/opens, inside drops */
    const right = computePose({ ...base, rollDeg: 17 });
    expect(right.wristLead.y).toBeGreaterThan(flat.wristLead.y + 0.025);
    expect(right.wristTrail.y).toBeLessThan(flat.wristTrail.y - 0.025);
    const left = computePose({ ...base, rollDeg: -17 });
    expect(left.wristTrail.y).toBeGreaterThan(flat.wristTrail.y + 0.025);
    expect(left.wristLead.y).toBeLessThan(flat.wristLead.y - 0.025);
  });

  it('menu idle is relaxed and alive (breathing/sway, arms low)', () => {
    const a = computePose({ ...base, mode: 'menu', crouch: 0.22, t: 0 });
    const b = computePose({ ...base, mode: 'menu', crouch: 0.22, t: 1.4 });
    const ride = computePose(base);
    expect(a.wristLead.y).toBeLessThan(ride.wristLead.y);
    expect(Math.abs(a.hipC.x - b.hipC.x) + Math.abs(a.headYaw - b.headYaw))
      .toBeGreaterThan(0.01);
  });
});

describe('wetsuit colourways', () => {
  it('six distinct suits, index clamped', () => {
    expect(SUITS).toHaveLength(6);
    expect(new Set(SUITS.map(s => s.id)).size).toBe(6);
    expect(suitByIdx(-3).id).toBe(SUITS[0].id);
    expect(suitByIdx(99).id).toBe(SUITS[5].id);
    for (const s of SUITS) expect(s.suit).not.toBe(s.accent);
  });
});
