import { describe, expect, it } from 'vitest';
import {
  AREAS, LAKE_GATES, areaById, areaScoreMult, areaTerrain, areaWeights,
  dominantArea, isAreaDiscoveredAt, nearestUndiscoveredArea, zoneWeight,
} from '../src/areas';
import { breakFactor, waveHeight } from '../src/waves';
import { awardStyle, accrue, createRunScore, POINTS } from '../src/scoring';
import { parseProgress } from '../src/progress';

function waveStats(x: number, z: number) {
  let mn = Infinity, mx = -Infinity, sum = 0, n = 0;
  for (let t = 0; t < 240; t += 2)
    for (let dx = -60; dx <= 60; dx += 20)
      for (let dz = -60; dz <= 60; dz += 20) {
        const h = waveHeight(x + dx, z + dz, t);
        mn = Math.min(mn, h); mx = Math.max(mx, h); sum += h * h; n++;
      }
  return { range: mx - mn, rms: Math.sqrt(sum / n) };
}

describe('areas', () => {
  it('five areas, clear of home and each other', () => {
    expect(AREAS).toHaveLength(5);
    for (const a of AREAS) expect(Math.hypot(a.x, a.z)).toBeGreaterThan(600);
    for (let i = 0; i < AREAS.length; i++)
      for (let j = i + 1; j < AREAS.length; j++) {
        const d = Math.hypot(AREAS[i].x - AREAS[j].x, AREAS[i].z - AREAS[j].z);
        expect(d).toBeGreaterThan(AREAS[i].r + AREAS[j].r - 250);
      }
  });

  it('weights are 1 at centres, 0 at home, smooth at edges', () => {
    const w = { storm: 0, sunset: 0, harbour: 0, lake: 0, paradise: 0 };
    areaWeights(0, 60, w);
    expect(w.storm + w.sunset + w.harbour + w.lake + w.paradise).toBeLessThan(0.01);
    for (const a of AREAS) expect(zoneWeight(a, a.x, a.z)).toBe(1);
    const sunset = areaById('sunset-reef')!;
    const edge = zoneWeight(sunset, sunset.x + sunset.r, sunset.z);
    const mid = zoneWeight(sunset, sunset.x + sunset.r * 0.78, sunset.z);
    expect(edge).toBe(0);
    expect(mid).toBeGreaterThan(0.2);
    expect(mid).toBeLessThan(0.8);
  });

  it('score multiplier matches the advertised area bonus', () => {
    expect(areaScoreMult(0, 60)).toBeCloseTo(1, 2);
    expect(areaScoreMult(1250, 1550)).toBeCloseTo(2.2, 2);
    expect(areaScoreMult(-720, 180)).toBeCloseTo(1.5, 2);
    expect(areaScoreMult(760, 720)).toBeCloseTo(1.3, 2);
    expect(areaScoreMult(-180, 980)).toBeCloseTo(1.0, 2);
    expect(areaScoreMult(-1450, 1750)).toBeCloseTo(1.65, 2); /* difficulty pass: paradise less farmable */
    expect(dominantArea(-1450, 1750)?.area.id).toBe('foil-paradise');
    expect(dominantArea(-720, 180)?.area.id).toBe('sunset-reef');
    expect(dominantArea(0, 60)).toBeNull();
  });

  it('discovery and compass skip known areas and storm', () => {
    const lake = areaById('lake')!;
    expect(isAreaDiscoveredAt(lake, 0, 60)).toBe(false);
    expect(isAreaDiscoveredAt(lake, lake.x, lake.z)).toBe(true);
    const near = nearestUndiscoveredArea([], 0, 60)!;
    expect(near.area.id).not.toBe('storm-island');
    expect(near.area.id).not.toBe('foil-paradise');
    const after = nearestUndiscoveredArea(
      ['sunset-reef', 'harbour', 'lake'], 0, 60);
    expect(after).toBeNull();
  });

  it('area terrain: islet/headlands/hills up, docks and course in water', () => {
    expect(areaTerrain(-790, 95)).toBeGreaterThan(2);      /* sunset islet */
    expect(areaTerrain(560, 880)).toBeGreaterThan(5);      /* harbour headland */
    expect(areaTerrain(980, 560)).toBeGreaterThan(5);
    expect(areaTerrain(-180, 980 + 265)).toBeGreaterThan(5); /* lake hill ring S */
    expect(areaTerrain(-180, 980 - 265)).toBeLessThan(1);  /* north gap open */
    expect(areaTerrain(-180, 855)).toBeLessThan(0.2);      /* lake dock */
    for (const g of LAKE_GATES) expect(areaTerrain(g.x, g.z)).toBeLessThan(0.2);
    expect(areaTerrain(585, 545)).toBeLessThan(0.4);       /* harbour start */
  });
});

describe('area wave field (CPU side of the CPU/GPU match)', () => {
  it('storm swell is massive, sunset bigger, harbour bumps, lake flat', () => {
    const home = waveStats(0, 320);          /* open ocean south of home */
    const storm = waveStats(1250, 1550);     /* storm island centre */
    const sunset = waveStats(-720, 190);
    const harbour = waveStats(760, 720);
    const lake = waveStats(-180, 980);
    const paradise = waveStats(-1450, 1750);
    console.log('wave stats', { home, storm, sunset, harbour, lake, paradise });
    expect(storm.range).toBeGreaterThan(home.range * 1.7);
    expect(storm.rms).toBeGreaterThan(home.rms * 1.6);
    expect(sunset.range).toBeGreaterThan(home.range * 1.25);
    expect(harbour.rms).toBeLessThan(home.rms);       /* knocked-down swell */
    expect(harbour.range).toBeGreaterThan(0.7);      /* but real bumps */
    expect(lake.range).toBeLessThan(0.45);            /* flat pump water */
    expect(lake.rms).toBeLessThan(home.rms * 0.25);
    /* paradise: big long clean waves — well above home, below storm */
    expect(paradise.range).toBeGreaterThan(home.range * 1.35);
    expect(paradise.rms).toBeGreaterThan(home.rms * 1.3);
    expect(paradise.rms).toBeLessThan(storm.rms);
  });

  it('home reef still shoals and lagoon still collapses; north ocean no longer flat', () => {
    const peak = breakFactor(-34, 100, {} as any);
    const offshore = breakFactor(-34, 260, {} as any);
    const lagoon = breakFactor(10, 30, {} as any);
    const north = breakFactor(-300, -400, {} as any);
    expect(peak.amp).toBeGreaterThan(offshore.amp);
    expect(lagoon.amp).toBeLessThan(peak.amp);
    expect(north.amp).toBeGreaterThan(0.85);
    const storm = breakFactor(1250, 1550, {} as any);
    expect(storm.storm).toBeGreaterThan(0.9);
    expect(storm.white).toBeGreaterThan(0.35);
    const paradise = breakFactor(-1450, 1750, {} as any);
    expect(paradise.paradise).toBeGreaterThan(0.9);
    expect(paradise.areaAmp).toBeGreaterThan(1.2);   /* big */
    expect(paradise.white).toBeLessThan(storm.white); /* but clean */
  });

  it('sunset reef shows whitewater (not scaled by the home peak)', () => {
    const sunset = breakFactor(-720, 180, {} as any);
    expect(sunset.sunset).toBeGreaterThan(0.9);
    expect(sunset.peak).toBeLessThan(0.01); /* home peak factor ~0 here */
    expect(sunset.white).toBeGreaterThan(0.18);
    const home = breakFactor(0, 320, {} as any);
    expect(home.white).toBeLessThan(0.05); /* open ocean stays clean */
  });

  it('menu preview stands on deck or water per area start', () => {
    expect(areaById('harbour')!.start.preview).toBe('deck');
    expect(areaById('lake')!.start.preview).toBe('water'); /* past dock end */
    expect(areaById('sunset-reef')!.start.preview).toBe('water');
    expect(areaById('storm-island')!.start.preview).toBe('water');
    expect(areaById('foil-paradise')!.start.preview).toBe('water');
    expect(areaById('foil-paradise')!.start.label).toBe('Rainbow drop-in');
  });

  it('continuous multiplier at a zone edge is below the advertised max', () => {
    /* HUD/feedback label areaScoreMult (continuous), so entering
       Storm Island must not claim x2.2 while paying ~x1.4 */
    const storm = areaById('storm-island')!;
    const edgeX = storm.x + storm.r * 0.82;
    const dom = dominantArea(edgeX, storm.z)!;
    expect(dom.area.id).toBe('storm-island');
    const mult = areaScoreMult(edgeX, storm.z);
    expect(mult).toBeGreaterThan(1.2);
    expect(mult).toBeLessThan(storm.scoreMult - 0.4);
  });

  it('heights stay finite across all areas', () => {
    for (const a of AREAS)
      for (let t = 0; t < 120; t += 11) {
        const h = waveHeight(a.x, a.z, t);
        expect(Number.isFinite(h)).toBe(true);
        expect(Math.abs(h)).toBeLessThan(4.5);
      }
  });
});

describe('area scoring + progress', () => {
  it('area multiplier scales style and accrual', () => {
    const rs = createRunScore();
    const homePts = awardStyle(rs, POINTS.link);
    const rs2 = createRunScore();
    rs2.areaMult = 2.2;
    expect(awardStyle(rs2, POINTS.link)).toBe(Math.round(homePts * 2.2));
    const a = createRunScore(); accrue(a, 10, 7, true);
    const b = createRunScore(); b.areaMult = 1.5; accrue(b, 10, 7, true);
    expect(b.score).toBeCloseTo(a.score * 1.5, 5);
  });

  it('progress parses area discoveries and rejects junk', () => {
    const p = parseProgress(JSON.stringify({
      areas: ['lake', 'lake', 'atlantis', 3],
    }));
    expect(p.areas).toEqual(['lake']);
    expect(parseProgress('junk').areas).toEqual([]);
    expect(parseProgress(null).areas).toEqual([]);
  });
});
