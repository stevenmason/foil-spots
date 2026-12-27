import { describe, expect, it } from 'vitest';
import { FOILS } from '../src/config';
import { WAVES, bombPulse, breakFactor, setEnvelope, waveHeight, waveSlope } from '../src/waves';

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
