import { describe, expect, it } from 'vitest';
import { PROPORTIONS, computePose, pumpArmSwing, twoBoneIK, vec, type PoseInput, type Vec } from '../src/pose';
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

  it('body leans INTO the carve, both ways', () => {
    /* roll>0 = turning right, inside is -X: shoulders shift -X,
       inside (trail) hand drops, outside (lead) hand lifts */
    const right = computePose({ ...base, rollDeg: 38 });
    const left = computePose({ ...base, rollDeg: -38 });
    const flat = computePose(base);
    expect(right.shoulderC.x).toBeLessThan(flat.shoulderC.x - 0.1);
    expect(left.shoulderC.x).toBeGreaterThan(flat.shoulderC.x + 0.1);
    expect(right.wristTrail.y).toBeLessThan(flat.wristTrail.y - 0.08);
    expect(right.wristLead.y).toBeGreaterThan(flat.wristLead.y + 0.08);
    expect(left.wristLead.y).toBeLessThan(flat.wristLead.y - 0.08);
    expect(left.wristTrail.y).toBeGreaterThan(flat.wristTrail.y + 0.08);
    /* head looks into the turn */
    expect(right.headYaw).toBeLessThan(0);
    expect(left.headYaw).toBeGreaterThan(0);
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
