import { describe, expect, it } from 'vitest';
import { displayPath, metersPerPixel, smoothPath, type LatLng } from './run-path';
import { LOCATIONS } from './locations';

const R = 6371000;
const rad = (d: number) => (d * Math.PI) / 180;
// Metres between two nearby lat/lngs (equirectangular, run scale).
const distM = (a: LatLng, b: LatLng): number => {
  const dx = rad(b[1] - a[1]) * R * Math.cos(rad(a[0]));
  const dy = rad(b[0] - a[0]) * R;
  return Math.hypot(dx, dy);
};
const distToSegM = (p: LatLng, a: LatLng, b: LatLng): number => {
  const kx = rad(1) * R * Math.cos(rad(p[0]));
  const ky = rad(1) * R;
  const px = p[1] * kx, py = p[0] * ky;
  const ax = a[1] * kx, ay = a[0] * ky;
  const bx = b[1] * kx, by = b[0] * ky;
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
};
const distToPathM = (p: LatLng, path: LatLng[]): number =>
  Math.min(...path.slice(1).map((b, i) => distToSegM(p, path[i], b)));

const allRuns = LOCATIONS.flatMap((l) => l.runs);
const byId = (id: string) => allRuns.find((r) => r.id === id)!;

describe('smoothPath', () => {
  it('preserves endpoints exactly and adds points for every run', () => {
    for (const run of allRuns) {
      const sm = smoothPath(run.path);
      expect(sm.length).toBeGreaterThan(run.path.length);
      expect(distM(sm[0], run.path[0])).toBeLessThan(0.01);
      expect(distM(sm[sm.length - 1], run.path[run.path.length - 1])).toBeLessThan(0.01);
    }
  });

  it('never strays far from the source polyline (no bulge onto land)', () => {
    for (const run of allRuns) {
      for (const p of smoothPath(run.path)) {
        expect(distToPathM(p, run.path)).toBeLessThan(60);
      }
    }
  });

  it('rounds corners: no sharp heading change remains', () => {
    const heading = (a: LatLng, b: LatLng) =>
      Math.atan2(rad(b[1] - a[1]) * Math.cos(rad(a[0])), rad(b[0] - a[0]));
    for (const run of allRuns) {
      const sm = smoothPath(run.path);
      for (let i = 1; i < sm.length - 1; i++) {
        let turn = Math.abs(heading(sm[i], sm[i + 1]) - heading(sm[i - 1], sm[i]));
        if (turn > Math.PI) turn = 2 * Math.PI - turn;
        expect(turn).toBeLessThan(rad(35));
      }
    }
  });
});

describe('displayPath offset', () => {
  const zoom = 12;
  const mpp = metersPerPixel(-41.3, zoom);

  it('runs without an offset draw the smoothed true line', () => {
    const run = byId('kau-bay-seatoun');
    expect(displayPath(run, mpp)).toEqual(smoothPath(run.path));
  });

  it('Petone → Seatoun sits east of the Kau Bay line on the shared approach', () => {
    const petone = byId('petone-seatoun');
    const kau = byId('kau-bay-seatoun');
    expect(petone.mapOffsetPx).toBe(9);
    const drawn = displayPath(petone, mpp);
    // Mid-approach (near the shared -41.305 point, before the end
    // taper): separated from Kau Bay's line by about the declared
    // pixels, on the harbour (east) side.
    const near = drawn.reduce((best, p) =>
      distM(p, [-41.305, 174.84]) < distM(best, [-41.305, 174.84]) ? p : best);
    const sepM = distToPathM(near, smoothPath(kau.path));
    expect(sepM / mpp).toBeGreaterThan(6);
    expect(sepM / mpp).toBeLessThan(12);
    expect(near[1]).toBeGreaterThan(174.84); // east of the shared point
  });

  it('Eastbourne → Petone sits west of its reverse, both visible', () => {
    const reverse = byId('eastbourne-petone');
    const forward = byId('petone-eastbourne');
    expect(reverse.mapOffsetPx).toBe(9);
    const drawn = displayPath(reverse, mpp);
    const mid = drawn[Math.floor(drawn.length / 2)];
    const sepM = distToPathM(mid, smoothPath(forward.path));
    expect(sepM / mpp).toBeGreaterThan(7);
    expect(sepM / mpp).toBeLessThan(11);
    // West of the shared geometry (harbour side, not into Eastbourne).
    expect(mid[1]).toBeLessThan(174.895);
  });

  it('tapers to the true endpoints', () => {
    for (const id of ['petone-seatoun', 'eastbourne-petone']) {
      const run = byId(id);
      const drawn = displayPath(run, mpp);
      expect(distM(drawn[0], run.path[0])).toBeLessThan(0.01);
      expect(distM(drawn[drawn.length - 1], run.path[run.path.length - 1])).toBeLessThan(0.01);
    }
  });

  it('separation in pixels is zoom-independent', () => {
    const reverse = byId('eastbourne-petone');
    const forward = smoothPath(byId('petone-eastbourne').path);
    for (const z of [10, 12, 15]) {
      const m = metersPerPixel(-41.26, z);
      const drawn = displayPath(reverse, m);
      const mid = drawn[Math.floor(drawn.length / 2)];
      expect(distToPathM(mid, forward) / m).toBeCloseTo(9, 0);
    }
  });
});
