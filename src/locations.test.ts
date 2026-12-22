import { describe, expect, it } from 'vitest';
import { LOCATIONS, TAURANGA, WELLINGTON } from './locations';
import { scoreRun } from './scoring';
import { scoreSurfSpot } from './surf-scoring';
import { makeHour } from './test-helpers';

describe('locations', () => {
  it('has Tauranga and Wellington with distinct forecast/tide setup', () => {
    expect(LOCATIONS.map((l) => l.slug)).toEqual(['tauranga', 'wellington']);
    expect(WELLINGTON.tideStation).toBe('wellington');
    expect(WELLINGTON.liveHarbour).toBe(false);
    expect(WELLINGTON.pumpSpots).toEqual([]);
    expect(TAURANGA.pumpSpots.length).toBeGreaterThan(0);
  });

  it('Wellington runs/spots have unique ids and NZ coords', () => {
    const ids = [...WELLINGTON.runs.map((r) => r.id), ...WELLINGTON.surfSpots.map((s) => s.id)];
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of WELLINGTON.runs) {
      expect(r.path.length).toBeGreaterThan(1);
      for (const [lat, lng] of r.path) {
        expect(lat).toBeLessThan(-41);
        expect(lat).toBeGreaterThan(-41.5);
        expect(lng).toBeGreaterThan(174.7);
        expect(lng).toBeLessThan(175);
      }
    }
    for (const s of WELLINGTON.surfSpots) {
      // South-coast spots plus Titahi Bay up the Porirua west coast.
      expect(s.lat).toBeLessThan(-41.05);
      expect(s.lat).toBeGreaterThan(-41.5);
      expect(s.lng).toBeGreaterThan(174.7);
      expect(s.lng).toBeLessThan(175);
    }
  });

  it('Titahi Bay has its own west-coast forecast point and scores its recipe green', () => {
    const titahi = WELLINGTON.surfSpots.find((s) => s.id === 'titahi-bay')!;
    expect(titahi).toBeDefined();
    // Own point offshore of the bay, well west/north of the
    // south-coast series the other Wellington surf spots read.
    expect(titahi.forecastPoint).toBeDefined();
    expect(titahi.forecastPoint!.lat).toBeGreaterThan(WELLINGTON.coastPoint.lat + 0.2);
    expect(titahi.forecastPoint!.lon).toBeLessThan(titahi.lng);
    for (const s of WELLINGTON.surfSpots) {
      if (s.id !== 'titahi-bay') expect(s.forecastPoint).toBeUndefined();
    }
    // Guide recipe: NW swell, SE offshore, mid tide.
    const good = scoreSurfSpot(titahi, makeHour({
      windKn: 8, gustKn: 11, windDir: 135,
      swells: [{ kind: 'primary', heightM: 1.0, dir: 315, periodS: 10 }],
      seaLevelM: 1.0,
    }), WELLINGTON.tideHatM);
    expect(good.score).toBeGreaterThanOrEqual(80);
    expect(good.windClass).toBe('offshore');
    // South swell (Lyall Bay's recipe) + NW onshore is not Titahi's.
    const wrong = scoreSurfSpot(titahi, makeHour({
      windKn: 18, gustKn: 24, windDir: 315,
      swells: [{ kind: 'primary', heightM: 1.0, dir: 180, periodS: 10 }],
      seaLevelM: 1.0,
    }), WELLINGTON.tideHatM);
    expect(wrong.score).toBeLessThan(55);
    expect(wrong.score).toBeLessThan(good.score - 30);
    expect(wrong.windClass).toBe('onshore');
  });

  it('Wellington northerly scores Kau Bay green, wrong tide only dents it', () => {
    const kau = WELLINGTON.runs.find((r) => r.id === 'kau-bay-seatoun')!;
    const good = scoreRun(kau, makeHour({
      windKn: 22, gustKn: 28, windDir: 350,
      tide: 'incoming', hoursSinceLow: 1, hoursSinceHigh: 7,
    }));
    const wrongTide = scoreRun(kau, makeHour({
      windKn: 22, gustKn: 28, windDir: 350,
      tide: 'outgoing', hoursSinceHigh: 3, hoursSinceLow: 9,
    }));
    expect(good.score).toBeGreaterThanOrEqual(85);
    // Tide weight 0.2: established wrong tide costs, but a strong
    // northerly still rates — unlike Tauranga harbour (0.45 + scale).
    expect(wrongTide.score).toBeGreaterThanOrEqual(55);
    expect(wrongTide.score).toBeLessThan(good.score);
  });

  it('Eastbourne → Petone wants a southerly, not a northerly', () => {
    const run = WELLINGTON.runs.find((r) => r.id === 'eastbourne-petone')!;
    const southerly = scoreRun(run, makeHour({
      windKn: 25, gustKn: 32, windDir: 180,
      tide: 'outgoing', hoursSinceHigh: 1, hoursSinceLow: 7,
    }));
    const northerly = scoreRun(run, makeHour({
      windKn: 25, gustKn: 32, windDir: 0,
      tide: 'outgoing', hoursSinceHigh: 1, hoursSinceLow: 7,
    }));
    expect(southerly.score).toBeGreaterThanOrEqual(80);
    expect(northerly.score).toBeLessThan(40);
  });

  it('wrong-direction hours stay red but still rank by wind', () => {
    // Direction ceiling is a soft cap: a hard cap flattened every
    // wrong-direction hour to exactly 30, so red hours tied.
    const run = WELLINGTON.runs.find((r) => r.id === 'eastbourne-petone')!;
    const at = (windKn: number) => scoreRun(run, makeHour({
      windKn, gustKn: windKn + 6, windDir: 0,
      tide: 'outgoing', hoursSinceHigh: 1, hoursSinceLow: 7,
    })).score;
    expect(at(25)).toBeLessThan(40);
    expect(at(25)).toBeGreaterThan(at(15));
    expect(at(15)).toBeGreaterThan(at(8));
  });
});
