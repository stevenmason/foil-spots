import { describe, expect, it } from 'vitest';
import { FOILS } from '../src/config';
import { BOMB, SET, WAVES, bombPulse, breakFactor, reefLocality, setEnvelope, setSwellTarget, swellDir, swellSign, updateSwellTransition, waveHeight, waveSlope, wrapPhase } from '../src/waves';

describe('foil config', () => {
  it('stall speeds match the tuned prototype (surf < mid < glide)', () => {
    const kn = FOILS.map((f) => f.stallSpeed * 1.944);
    expect(kn[0]).toBeCloseTo(6.7, 0);
    expect(kn[1]).toBeCloseTo(7.9, 0);
    expect(kn[2]).toBeCloseTo(9.4, 0);
  });
});

describe('wave field (CPU side of the CPU/GPU match)', () => {
  it('primary swell travels at 6.2 m/s, inside foil cruise range', () => {
    expect(WAVES[0].c).toBe(6.2);
    expect(WAVES[0].len).toBe(58);
  });

  it('height is finite and bounded across space and time', () => {
    for (let t = 0; t < 120; t += 7) {
      for (let x = -120; x <= 120; x += 17) {
        for (let z = -40; z <= 220; z += 19) {
          const h = waveHeight(x, z, t);
          expect(Number.isFinite(h)).toBe(true);
          expect(Math.abs(h)).toBeLessThan(3.5);
        }
      }
    }
  });

  it('set envelope never fully flattens the swell (lull floor)', () => {
    let min = Infinity, max = -Infinity;
    for (let t = 0; t < 600; t += 3) {
      const e = setEnvelope(0, 100, t);
      min = Math.min(min, e); max = Math.max(max, e);
    }
    expect(min).toBeGreaterThan(0.4);
    expect(max).toBeGreaterThan(1.0);
  });

  it('bomb sets pulse occasionally and never go negative', () => {
    let peak = 0;
    for (let t = 0; t < 900; t += 2) {
      const b = bombPulse(0, 100, t);
      expect(b).toBeGreaterThanOrEqual(0);
      peak = Math.max(peak, b);
    }
    expect(peak).toBeGreaterThan(0.2);
  });

  it('reef peaks shoal bigger than offshore, lagoon collapses', () => {
    const peak = breakFactor(-34, 100, {} as any);
    const offshore = breakFactor(-34, 260, {} as any);
    const lagoon = breakFactor(10, 30, {} as any);
    expect(peak.amp).toBeGreaterThan(offshore.amp);
    expect(lagoon.amp).toBeLessThan(peak.amp);
  });

  it('slope is finite', () => {
    const out = { x: 0, z: 0 };
    waveSlope(0, 120, 10, out);
    expect(Number.isFinite(out.x)).toBe(true);
    expect(Number.isFinite(out.z)).toBe(true);
  });
});

describe('swell reversal', () => {
  it('rotates 180° over ~6 s, height continuous at the rider', () => {
    const rx = 430, rz = -380; /* at Tui Cay, far from origin */
    const t = 37;
    setSwellTarget(false, rx, rz, true);
    expect(SET.dz).toBeLessThan(-0.9);
    const h0 = waveHeight(rx, rz, t);
    const env0 = setEnvelope(rx, rz, t);
    setSwellTarget(true, rx, rz);
    expect(swellSign()).toBe(-1);
    /* step the turn in physics-sized increments at fixed time: the
       surface at the rider must not jump while it rotates */
    let prev = h0, maxJump = 0, steps = 0;
    while (updateSwellTransition(1 / 120, rx, rz) && steps < 120 * 10) {
      const h = waveHeight(rx, rz, t);
      maxJump = Math.max(maxJump, Math.abs(h - prev));
      prev = h; steps++;
    }
    expect(steps).toBeGreaterThan(120 * 4); /* ~6 s turn, not a snap */
    expect(steps).toBeLessThan(120 * 8);
    expect(maxJump).toBeLessThan(0.05);
    expect(Math.abs(waveHeight(rx, rz, t) - h0)).toBeLessThan(0.05);
    expect(Math.abs(setEnvelope(rx, rz, t) - env0)).toBeLessThan(0.02);
    /* now travelling toward +Z (Storm Island side) */
    expect(SET.dz).toBeGreaterThan(0.9);
    expect(WAVES[0].dz).toBeGreaterThan(0.9);
    expect(WAVES[4].dz).toBeGreaterThan(0.9);  /* storm swell turns too */
    expect(WAVES[5].dz).toBeGreaterThan(0.7);  /* harbour chop unchanged (SE) */
    expect(WAVES[5].dx).toBeGreaterThan(0.6);
    /* reef mirrors to the north shore; south becomes the lee */
    const northPeak = breakFactor(-34, -100, {} as any);
    const southLee = breakFactor(-34, 100, {} as any);
    expect(northPeak.amp).toBeGreaterThan(southLee.amp);
    /* and back again, ending exactly at the default field */
    setSwellTarget(false, rx, rz, true);
    expect(swellDir.angle).toBe(0);
    expect(SET.dz).toBeLessThan(-0.9);
    expect(swellSign()).toBe(1);
    const peak = breakFactor(-34, 100, {} as any);
    expect(peak.amp).toBeGreaterThan(breakFactor(-34, -100, {} as any).amp);
  });
});

describe('lagoon locality is 2D', () => {
  it('full strength on the reef band, gone far north/south on the x~5 strip', () => {
    setSwellTarget(false, 0, 0, true);
    expect(reefLocality(5, 30)).toBeGreaterThan(0.99);   /* lagoon */
    expect(reefLocality(5, 205)).toBeGreaterThan(0.99);  /* reef edge */
    expect(reefLocality(5, -600)).toBeLessThan(0.01);    /* far north */
    expect(reefLocality(5, 900)).toBeLessThan(0.01);     /* far south */
    /* the collapse itself no longer flattens the northern strip */
    const lagoon = breakFactor(10, 30, {} as any);
    const north = breakFactor(5, -600, {} as any);
    expect(lagoon.fall).toBeGreaterThan(0.9);
    expect(north.fall).toBeLessThan(0.01);
    expect(north.amp).toBeGreaterThan(0.95);
    /* reversed swell mirrors the band; locality still bounds it */
    setSwellTarget(true, 0, 0, true);
    expect(breakFactor(10, -30, {} as any).fall).toBeGreaterThan(0.9);
    expect(breakFactor(5, 600, {} as any).fall).toBeLessThan(0.01);
    setSwellTarget(false, 0, 0, true);
  });

  it('phases stay wrapped through repeated reversals far from origin', () => {
    expect(wrapPhase(0.9, 140)).toBeCloseTo(0.9);
    expect(wrapPhase(140.9, 140)).toBeCloseTo(0.9);
    expect(wrapPhase(-200, 380)).toBeCloseTo(180);
    for (let i = 0; i < 12; i++) {
      setSwellTarget(i % 2 === 0, 1500, -1700, true);
      expect(Math.abs(SET.phase)).toBeLessThanOrEqual(SET.groupLen / 2);
      expect(Math.abs(BOMB.phase)).toBeLessThanOrEqual(BOMB.groupLen / 2);
      for (const w of WAVES)
        expect(Math.abs(w.phaseOff)).toBeLessThanOrEqual(Math.PI + 1e-9);
    }
    setSwellTarget(false, 0, 0, true);
  });
});
