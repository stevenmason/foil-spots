import { describe, expect, it } from 'vitest';
import { MAST_AMBER_HIGH, MAST_GAUGE_MAX, MAST_LENGTH, MAST_RED_HIGH } from '../src/config';

describe('mast length', () => {
  it('keeps the foil submerged at the top of the ideal band', () => {
    // Ideal/green clearance topped out ~0.82 m; foil depth there:
    expect(MAST_LENGTH - 0.82).toBeGreaterThan(0.2);
    // Even banked 30° and pitched 10°, vertical foil depth at that
    // clearance stays below the surface.
    const depth = MAST_LENGTH * Math.cos(30 * Math.PI / 180) * Math.cos(10 * Math.PI / 180);
    expect(depth - 0.82).toBeGreaterThan(0.05);
  });
  it('gauge thresholds track the mast', () => {
    expect(MAST_AMBER_HIGH).toBeCloseTo(MAST_LENGTH - 0.08);
    expect(MAST_RED_HIGH).toBeGreaterThan(MAST_LENGTH);
    expect(MAST_GAUGE_MAX).toBeGreaterThan(MAST_RED_HIGH);
    // Sweet-spot clearance 0.72 m sits in the green band.
    expect(0.72).toBeLessThan(MAST_AMBER_HIGH);
    expect(0.72 / MAST_GAUGE_MAX).toBeGreaterThan(0.32);
    expect(0.72 / MAST_GAUGE_MAX).toBeLessThan(0.74);
  });
});
