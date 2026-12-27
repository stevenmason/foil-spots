import { describe, expect, it } from 'vitest';
import { WEIGHT } from '../src/config';
import { capLift, heightAssistDeg, pitchInputDeg, pumpLiftBoost,
  pumpPitchOscDeg, speedTrimDeg, submersionFactor, sweetClearance } from '../src/height';

describe('anti-breach height control', () => {
  it('lift fades from 28 cm depth, full at sweet-spot depth', () => {
    expect(submersionFactor(0.33)).toBe(1); // clearance 0.72, mast 1.05
    expect(submersionFactor(0.23)).toBeCloseTo(0.83, 2); // top of ideal band
    expect(submersionFactor(0.05)).toBeCloseTo(0.23, 2);
    expect(submersionFactor(-0.02)).toBe(0);
  });
  it('assist stays on and pitches down hard when high/rising', () => {
    // clearance 0.95 rising 0.8 m/s at speed: old assist capped 5.6
    // and switched off below submersion 0.35; now strong pitch-down
    expect(heightAssistDeg(0.95, 0.8, 0.72, 0, 0, 9, 4)).toBeGreaterThan(2.5);
    expect(heightAssistDeg(1.15, 1.5, 0.72, 0, 0, 9, 4)).toBeGreaterThan(5);
    expect(heightAssistDeg(1.05, 0, 0.72, 0, 0, 9, 4)).toBeGreaterThan(1.5);
    // still gentle near sweet spot, off at low speed / big air
    expect(Math.abs(heightAssistDeg(0.72, 0, 0.72, 0, 0, 9, 4))).toBeLessThan(0.1);
    expect(heightAssistDeg(0.95, 0.8, 0.72, 0, 0, 2, 4)).toBe(0);
    expect(heightAssistDeg(2.0, 0, 0.72, 0, 0, 9, 4)).toBe(0);
  });
  it('speed trim goes negative at speed, helps near stall', () => {
    expect(speedTrimDeg(4)).toBeGreaterThan(1);
    expect(speedTrimDeg(6.5)).toBe(0);
    expect(speedTrimDeg(11)).toBeLessThan(-2);
    expect(speedTrimDeg(16)).toBe(-3.4);
  });
  it('holding pitch-up cannot target the foil out of the water', () => {
    expect(sweetClearance(0, 1)).toBeLessThanOrEqual(0.86);
    expect(pitchInputDeg(1, 0.72)).toBeGreaterThan(4);
    expect(pitchInputDeg(1, 1.0)).toBeLessThan(1.5);
  });
  it('pump lift/pitch-up fade when fast or high, full when slow/low', () => {
    expect(pumpLiftBoost(1, 1, 5, 0.5)).toBeCloseTo(0.26, 2);
    expect(pumpLiftBoost(1, 1, 11, 0.9)).toBeLessThan(0.05);
    expect(pumpPitchOscDeg(0.65, 1, 5, 0.5)).toBeGreaterThan(2);
    expect(pumpPitchOscDeg(0.65, 1, 11, 0.95)).toBeLessThan(0.6);
    // dip phase unchanged
    expect(pumpPitchOscDeg(0.1, 1, 11, 0.95)).toBeLessThan(0);
  });
  it('lift cap allows hard carve but not launch', () => {
    expect(capLift(WEIGHT * 1.39)).toBeCloseTo(WEIGHT * 1.39);
    expect(capLift(WEIGHT * 3)).toBeCloseTo(WEIGHT * 1.65);
  });
});
