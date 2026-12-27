import { describe, expect, it } from 'vitest';
import { arrowRotationDeg, bearingTo } from '../src/navigation';

/* Heading convention: forward = (sin h, cos h), -Z north, +X east.
   south 0, east PI/2, north PI, west -PI/2. CSS rotate is
   clockwise-positive: +90 = arrow points screen-right. */
const S = 0, E = Math.PI / 2, N = Math.PI, W = -Math.PI / 2;

describe('navigation arrows', () => {
  it('bearingTo matches the heading convention', () => {
    expect(bearingTo(0, 1)).toBeCloseTo(S);    /* +Z south */
    expect(bearingTo(1, 0)).toBeCloseTo(E);    /* +X east */
    expect(bearingTo(0, -1)).toBeCloseTo(N);   /* -Z north */
    expect(bearingTo(-1, 0)).toBeCloseTo(W);   /* -X west */
    expect(bearingTo(1, -1)).toBeCloseTo(3 * Math.PI / 4); /* NE */
  });

  it('ahead is up and behind is down at every heading', () => {
    for (const h of [S, E, N, W, 0.7, -2.4, 3.0]) {
      expect(arrowRotationDeg(h, h)).toBeCloseTo(0);
      expect(Math.abs(arrowRotationDeg(h + Math.PI, h))).toBeCloseTo(180);
    }
  });

  it('right-hand targets point right, left-hand targets point left', () => {
    /* facing north: east is right, west is left (the old mirrored bug) */
    expect(arrowRotationDeg(E, N)).toBeCloseTo(90);
    expect(arrowRotationDeg(W, N)).toBeCloseTo(-90);
    /* facing south: west is right, east is left */
    expect(arrowRotationDeg(W, S)).toBeCloseTo(90);
    expect(arrowRotationDeg(E, S)).toBeCloseTo(-90);
    /* facing east: south is right, north is left */
    expect(arrowRotationDeg(S, E)).toBeCloseTo(90);
    expect(arrowRotationDeg(N, E)).toBeCloseTo(-90);
    /* facing west: north is right, south is left */
    expect(arrowRotationDeg(N, W)).toBeCloseTo(90);
    expect(arrowRotationDeg(S, W)).toBeCloseTo(-90);
  });

  it('diagonals land in the right quadrant', () => {
    const NE = 3 * Math.PI / 4, SE = Math.PI / 4;
    const NW = -3 * Math.PI / 4, SW = -Math.PI / 4;
    expect(arrowRotationDeg(NE, N)).toBeCloseTo(45);   /* ahead-right */
    expect(arrowRotationDeg(NW, N)).toBeCloseTo(-45);  /* ahead-left */
    expect(arrowRotationDeg(SE, N)).toBeCloseTo(135);  /* behind-right */
    expect(arrowRotationDeg(SW, N)).toBeCloseTo(-135); /* behind-left */
  });

  it('is continuous across the north wrap (no 360 flip)', () => {
    /* view just west of north, target just east of north: slightly right */
    const view = -Math.PI + 0.1, target = Math.PI - 0.1;
    expect(arrowRotationDeg(target, view)).toBeCloseTo(0.2 * 180 / Math.PI);
    expect(arrowRotationDeg(view, target)).toBeCloseTo(-0.2 * 180 / Math.PI);
    for (let deg = -720; deg <= 720; deg += 15) {
      const r = arrowRotationDeg(deg * Math.PI / 180, 0.3);
      expect(r).toBeGreaterThanOrEqual(-180);
      expect(r).toBeLessThanOrEqual(180);
    }
  });

  it('camera swivel moves the arrow with the view, not the rider', () => {
    /* rider heading north, target ahead of rider (north). Camera
       swivelled to look east (view E): target is screen-left. */
    expect(arrowRotationDeg(N, E)).toBeCloseTo(-90);
    /* camera looking west: target is screen-right */
    expect(arrowRotationDeg(N, W)).toBeCloseTo(90);
    /* camera looking back south: target behind camera, arrow down */
    expect(Math.abs(arrowRotationDeg(N, S))).toBeCloseTo(180);
    /* chase lag mid right-turn: camera still pointing north of the
       rider's new east heading, target ahead of rider reads right */
    expect(arrowRotationDeg(E, N)).toBeCloseTo(90);
  });

  it('home/compass geometry: known island offsets from home water', () => {
    /* Tui Cay (430,-380) from (0,60): north-east. Riding north
       (down-swell) it must read ahead-right, not ahead-left. */
    const tui = bearingTo(430 - 0, -380 - 60);
    const deg = arrowRotationDeg(tui, N);
    expect(deg).toBeGreaterThan(20);
    expect(deg).toBeLessThan(70);
    /* Koru Isle (-520,-260) from (0,60): north-west, ahead-left */
    const koru = bearingTo(-520, -260 - 60);
    expect(arrowRotationDeg(koru, N)).toBeLessThan(-20);
    /* home (0,0) from north of home at (0,-300), riding north:
       home is behind, arrow down; turn south and it is ahead */
    const home = bearingTo(0, 300);
    expect(Math.abs(arrowRotationDeg(home, N))).toBeCloseTo(180);
    expect(arrowRotationDeg(home, S)).toBeCloseTo(0);
    /* home from east (300,0) riding north: home is left (west) */
    expect(arrowRotationDeg(bearingTo(-300, 0), N)).toBeCloseTo(-90);
  });
});
