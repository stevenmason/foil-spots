import { describe, expect, it } from 'vitest';
import { LOCATIONS, TAURANGA, WELLINGTON, AUCKLAND, TAUPO, COROMANDEL, runAreaLabel } from './locations';
import { scoreSpot } from './pump-scoring';
import { scoreRun } from './scoring';
import { scoreSurfSpot } from './surf-scoring';
import { makeHour } from './test-helpers';

describe('locations', () => {
  it('has Tauranga, Wellington, Auckland and Taupō with distinct forecast/tide setup', () => {
    expect(LOCATIONS.map((l) => l.slug)).toEqual(['tauranga', 'wellington', 'auckland', 'taupo', 'queenstown', 'coromandel']);
    expect(AUCKLAND.tideStation).toBe('auckland');
    expect(AUCKLAND.liveHarbour).toBeUndefined();
    expect(AUCKLAND.pumpSpots).toHaveLength(8);
    expect(WELLINGTON.tideStation).toBe('wellington');
    // Link-out only: CentrePort readings cannot be fetched in-app
    // (no CORS, terms require approval), so guidance + href, and
    // every guidance row names a run and a station to trust.
    expect(WELLINGTON.liveHarbour?.kind).toBe('link');
    if (WELLINGTON.liveHarbour?.kind === 'link') {
      expect(WELLINGTON.liveHarbour.href).toBe('https://www.centreport.co.nz/home/weather');
      expect(WELLINGTON.liveHarbour.guidance.length).toBeGreaterThan(0);
      for (const g of WELLINGTON.liveHarbour.guidance) {
        expect(g.run.length).toBeGreaterThan(0);
        expect(g.station.length).toBeGreaterThan(0);
      }
    }
    expect(TAURANGA.liveHarbour?.kind).toBe('readings');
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

describe('wind-particle grids', () => {
  it('keep original spacing over every run/spot, trimmed only at the margin', () => {
    // 24 Dec 2026: a coarser 15-20 km particle grid saved weighted
    // API calls but Steven rejected losing local detail around
    // runs/spots — the map was working nicely. The saving kept is
    // dropping outer rows/columns beyond the runs/spots bounding
    // box (181 -> 116 grid points across all locations), while
    // spacing over the box stays at the original ~0.08-0.1 degrees
    // and every run path point / spot stays inside the grid, so
    // particles there interpolate between real grid points rather
    // than clamping to an edge.
    let total = 0;
    for (const loc of LOCATIONS) {
      total += loc.windGridLats.length * loc.windGridLons.length;
      for (const axis of [loc.windGridLats, loc.windGridLons]) {
        for (let i = 1; i < axis.length; i++) {
          expect(Math.abs(axis[i] - axis[i - 1]), loc.slug).toBeLessThanOrEqual(0.101);
          expect(Math.abs(axis[i] - axis[i - 1]), loc.slug).toBeGreaterThan(0.05);
        }
      }
      const latMin = Math.min(...loc.windGridLats);
      const latMax = Math.max(...loc.windGridLats);
      const lonMin = Math.min(...loc.windGridLons);
      const lonMax = Math.max(...loc.windGridLons);
      const points: [number, number][] = [
        ...loc.runs.flatMap((r) => r.path),
        ...loc.surfSpots.map((s): [number, number] => [s.lat, s.lng]),
        ...loc.pumpSpots.map((s): [number, number] => [s.lat, s.lng]),
      ];
      for (const [lat, lng] of points) {
        expect(lat, loc.slug).toBeGreaterThanOrEqual(latMin);
        expect(lat, loc.slug).toBeLessThanOrEqual(latMax);
        expect(lng, loc.slug).toBeGreaterThanOrEqual(lonMin);
        expect(lng, loc.slug).toBeLessThanOrEqual(lonMax);
      }
    }
    expect(total).toBe(151); // +15 Coromandel (25 Dec), Auckland grid 20→40 for North Auckland runs (26 Dec 2026)
  });
});

describe('Auckland (beta)', () => {
  it('runs/spots have unique ids and Auckland coords', () => {
    const ids = [...AUCKLAND.runs.map((r) => r.id), ...AUCKLAND.surfSpots.map((s) => s.id)];
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of AUCKLAND.runs) {
      expect(r.path.length).toBeGreaterThan(1);
      for (const [lat, lng] of r.path) {
        expect(lat).toBeLessThan(-36.2); // North Auckland runs reach Leigh
        expect(lat).toBeGreaterThan(-37);
        expect(lng).toBeGreaterThan(174.5);
        expect(lng).toBeLessThan(175);
      }
    }
    for (const s of AUCKLAND.surfSpots) {
      expect(s.lat).toBeLessThan(-36.5);
      expect(s.lat).toBeGreaterThan(-37);
      expect(s.lng).toBeGreaterThan(174.5);
      expect(s.lng).toBeLessThan(175);
    }
    // No Manukau run: expert/fast-tide, no sourced lines yet.
    expect(AUCKLAND.runs.some((r) => /manukau/i.test(r.name))).toBe(false);
  });

  it('Orewa → Army Bay wants a westerly, the reverse an easterly', () => {
    const west = AUCKLAND.runs.find((r) => r.id === 'orewa-army-bay')!;
    const east = AUCKLAND.runs.find((r) => r.id === 'army-bay-orewa')!;
    const westerly = makeHour({ windKn: 20, gustKn: 26, windDir: 270 });
    const easterly = makeHour({ windKn: 20, gustKn: 26, windDir: 90 });
    expect(scoreRun(west, westerly).score).toBeGreaterThanOrEqual(70);
    expect(scoreRun(west, easterly).score).toBeLessThan(40);
    expect(scoreRun(east, easterly).score).toBeGreaterThanOrEqual(70);
    expect(scoreRun(east, westerly).score).toBeLessThan(40);
  });

  it('Army Bay runs reach the beach; Hobsonville follows the channel (25 Dec 2026)', () => {
    const west = AUCKLAND.runs.find((r) => r.id === 'orewa-army-bay')!;
    const east = AUCKLAND.runs.find((r) => r.id === 'army-bay-orewa')!;
    // Army Bay Beach water edge, both directions.
    expect(west.path[west.path.length - 1]).toEqual([-36.601, 174.812]);
    expect(east.path[0]).toEqual([-36.601, 174.812]);
    // Reverse lane offsets north/offshore, not south over the peninsula.
    expect(east.mapOffsetPx).toBeLessThan(0);
    const hob = AUCKLAND.runs.find((r) => r.id === 'hobsonville-okahu')!;
    // Channel waypoints south of Kauri Point; no straight land cut.
    expect(hob.path.length).toBeGreaterThanOrEqual(7);
    expect(Math.min(...hob.path.map((p) => p[0]))).toBeLessThan(-36.84);
    expect(hob.path[0][1]).toBeGreaterThan(174.66);
  });

  it('Takapuna Reef has its own Gulf forecast point; Orewa scores its recipe green', () => {
    const taka = AUCKLAND.surfSpots.find((s) => s.id === 'takapuna-reef')!;
    expect(taka.forecastPoint).toBeDefined();
    expect(taka.forecastPoint!.lat).toBeLessThan(AUCKLAND.coastPoint.lat - 0.1);
    const orewa = AUCKLAND.surfSpots.find((s) => s.id === 'orewa')!;
    expect(orewa.forecastPoint).toBeUndefined();
    const good = scoreSurfSpot(orewa, makeHour({
      windKn: 8, gustKn: 11, windDir: 250,
      swells: [{ kind: 'primary', heightM: 1.0, dir: 45, periodS: 10 }],
      seaLevelM: 1.2,
    }), AUCKLAND.tideHatM);
    expect(good.score).toBeGreaterThanOrEqual(75);
    const flat = scoreSurfSpot(orewa, makeHour({
      windKn: 15, gustKn: 20, windDir: 60,
      swells: [{ kind: 'primary', heightM: 0.2, dir: 180, periodS: 6 }],
      seaLevelM: 1.2,
    }), AUCKLAND.tideHatM);
    expect(flat.score).toBeLessThan(45);
  });

  it('Lake Pupuke pump score ignores tide (a lake) and wants calm', () => {
    const pupuke = AUCKLAND.pumpSpots[0];
    const calmSlack = scoreSpot(pupuke, makeHour({
      windKn: 2, gustKn: 4, windDir: 270, tide: 'incoming', hoursSinceLow: 0, hoursSinceHigh: 6,
    }));
    const calmMidTide = scoreSpot(pupuke, makeHour({
      windKn: 2, gustKn: 4, windDir: 270, tide: 'incoming', hoursSinceLow: 3.1, hoursSinceHigh: 3.1,
    }));
    expect(calmSlack).toBe(calmMidTide);
    expect(calmSlack).toBeGreaterThanOrEqual(90);
    const windy = scoreSpot(pupuke, makeHour({ windKn: 15, gustKn: 20, windDir: 270 }));
    expect(windy).toBeLessThan(45);
  });
});

describe('Taupō (beta, lake)', () => {
  it('is a lake: no tide station, no surf/pump spots, lake runs only', () => {
    expect(TAUPO.tideStation).toBeNull();
    expect(TAUPO.surfSpots).toEqual([]);
    expect(TAUPO.pumpSpots).toEqual([]);
    expect(TAUPO.liveHarbour).toBeUndefined();
    expect(TAUPO.runs.length).toBeGreaterThanOrEqual(5);
    expect(TAUPO.runs.every((r) => r.area === 'lake')).toBe(true);
    const ids = TAUPO.runs.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of TAUPO.runs) {
      expect(r.path.length).toBeGreaterThan(1);
      for (const [lat, lng] of r.path) {
        expect(lat).toBeLessThan(-38.6);
        expect(lat).toBeGreaterThan(-39);
        expect(lng).toBeGreaterThan(175.7);
        expect(lng).toBeLessThan(176.15);
      }
      // No tide preference can sneak into a lake variant.
      for (const v of r.variants) expect(v.tide).toBe('any');
    }
  });

  it('stated distances match the drawn path lengths', () => {
    // Regression (23 Dec 2026): Kinloch was labelled 14 km for a
    // line drawn straight over land; the water route is 22.5 km.
    const hav = (a: [number, number], b: [number, number]) => {
      const la1 = (a[0] * Math.PI) / 180;
      const la2 = (b[0] * Math.PI) / 180;
      const dla = la2 - la1;
      const dlo = ((b[1] - a[1]) * Math.PI) / 180;
      const h = Math.sin(dla / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dlo / 2) ** 2;
      return 12742 * Math.asin(Math.sqrt(h));
    };
    for (const r of TAUPO.runs) {
      let len = 0;
      for (let i = 1; i < r.path.length; i++) len += hav(r.path[i - 1], r.path[i]);
      expect(Math.abs(len - Number(r.distanceKm))).toBeLessThan(1);
    }
  });

  it('lake scoring is wind-only: tide and swell inputs cannot move it', () => {
    const run = TAUPO.runs.find((r) => r.id === 'hatepe-four-mile')!;
    const base = scoreRun(run, makeHour({ windKn: 20, gustKn: 26, windDir: 215 }));
    const messed = scoreRun(run, makeHour({
      windKn: 20, gustKn: 26, windDir: 215,
      tide: 'outgoing', hoursSinceHigh: 3, hoursSinceLow: 9, seaLevelM: 0.1,
      swells: [{ kind: 'primary', heightM: 2, dir: 90, periodS: 12 }],
    }));
    expect(base.score).toBeGreaterThanOrEqual(85);
    expect(messed.score).toBe(base.score);
    // Wrong-way wind stays red; weak wind cannot be green.
    expect(scoreRun(run, makeHour({ windKn: 20, gustKn: 26, windDir: 35 })).score).toBeLessThan(40);
    expect(scoreRun(run, makeHour({ windKn: 8, gustKn: 11, windDir: 215 })).score).toBeLessThan(60);
    expect(scoreRun(run, makeHour({ windKn: 11, gustKn: 14, windDir: 215 })).score).toBeLessThanOrEqual(70);
  });

  it('Kinloch run wants a north-westerly, the east-shore reverse a north-easterly', () => {
    const kinloch = TAUPO.runs.find((r) => r.id === 'kinloch-four-mile')!;
    const reverse = TAUPO.runs.find((r) => r.id === 'four-mile-hatepe')!;
    const nw = makeHour({ windKn: 20, gustKn: 26, windDir: 305 });
    const ne = makeHour({ windKn: 20, gustKn: 26, windDir: 30 });
    expect(scoreRun(kinloch, nw).score).toBeGreaterThanOrEqual(70);
    expect(scoreRun(kinloch, ne).score).toBeLessThan(40);
    expect(scoreRun(reverse, ne).score).toBeGreaterThanOrEqual(70);
    expect(scoreRun(reverse, makeHour({ windKn: 20, gustKn: 26, windDir: 215 })).score).toBeLessThan(40);
  });

  it('ideal windows are centred on each run\'s tailwind bearing', () => {
    // Regression (23 Dec 2026): skewed windows read broken in a
    // correct direction — Hatepe perfect in a SW, 86 in a
    // near-tailwind S; Whakaipo shared Kinloch's window despite a
    // different bearing. Centre of ideal = start→finish bearing
    // + 180°, within the ±20° half-width rounding.
    const bearing = (a: [number, number], b: [number, number]) => {
      const y = Math.sin(((b[1] - a[1]) * Math.PI) / 180) * Math.cos((b[0] * Math.PI) / 180);
      const x = Math.cos((a[0] * Math.PI) / 180) * Math.sin((b[0] * Math.PI) / 180)
        - Math.sin((a[0] * Math.PI) / 180) * Math.cos((b[0] * Math.PI) / 180)
        * Math.cos(((b[1] - a[1]) * Math.PI) / 180);
      return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
    };
    for (const r of TAUPO.runs) {
      const tail = (bearing(r.path[0], r.path[r.path.length - 1]) + 180) % 360;
      const v = r.variants[0];
      const centre = ((v.windOptMin + v.windOptMax) / 2) % 360;
      const off = Math.abs(((centre - tail + 540) % 360) - 180);
      expect(off, r.id).toBeLessThan(6);
      expect(v.windOptMax - v.windOptMin, r.id).toBeLessThanOrEqual(40);
    }
  });

  it('northern runs go direct to Four Mile Bay, no NE hook', () => {
    // Regression (23 Dec 2026): Kinloch/Whakaipo lines hooked NE
    // up the bay past the finish latitude and back down. The
    // direct ENE leg south of Rangatira Point is open water.
    for (const id of ['kinloch-four-mile', 'whakaipo-four-mile']) {
      const r = TAUPO.runs.find((x) => x.id === id)!;
      const finish = r.path[r.path.length - 1];
      // After the southernmost waypoint (south of Rangatira
      // Point) no waypoint sits north of the finish — the old
      // hook ran ~1.5 km north of it and back down.
      const south = r.path.reduce((mi, p, i) => (p[0] < r.path[mi][0] ? i : mi), 0);
      for (const p of r.path.slice(south)) expect(p[0], id).toBeLessThanOrEqual(finish[0] + 0.001);
      expect(r.path.length, id).toBeLessThanOrEqual(6);
    }
  });

  it('only the inferred Taupō runs are labelled unconfirmed', () => {
    // Steven, 23 Dec 2026: a run that hasn't been logged is
    // labelled unconfirmed. The two race.downwind.app runs are
    // logged; Wellington/Auckland runs are named in guides / a
    // race course / logged uploads and Tauranga's are Spot Guide
    // runs, so none of those carry the label — their beta status
    // is in the page footer, not a per-run warning.
    expect(TAUPO.runs.filter((r) => r.unconfirmed).map((r) => r.id)).toEqual([
      'hatepe-four-mile', 'waitetoko-hatepe', 'waitetoko-four-mile',
      'kinloch-four-mile', 'whakaipo-four-mile', 'four-mile-hatepe',
    ]);
    for (const loc of [TAURANGA, WELLINGTON, AUCKLAND]) {
      expect(loc.runs.some((r) => r.unconfirmed), loc.slug).toBe(false);
    }
  });

  it('leaderboard runs: Motutere wants a southerly, Waihaha crossing an ESE–SE', () => {
    const motutere = TAUPO.runs.find((r) => r.id === 'motutere-taupo')!;
    const crossing = TAUPO.runs.find((r) => r.id === 'hatepe-waihaha')!;
    expect(scoreRun(motutere, makeHour({ windKn: 20, gustKn: 26, windDir: 205 })).score).toBeGreaterThanOrEqual(70);
    expect(scoreRun(motutere, makeHour({ windKn: 20, gustKn: 26, windDir: 25 })).score).toBeLessThan(40);
    // Crossing heads WNW: tailwind is ESE–SE; prevailing SW is wrong-way.
    expect(scoreRun(crossing, makeHour({ windKn: 20, gustKn: 26, windDir: 125 })).score).toBeGreaterThanOrEqual(70);
    expect(scoreRun(crossing, makeHour({ windKn: 20, gustKn: 26, windDir: 225 })).score).toBeLessThan(40);
    expect(crossing.variants[0].minWindKn).toBe(15);
  });
});

describe('Queenstown (beta, lake)', () => {
  it('is a lake: no tide station, no surf/pump spots, lake runs only, none unconfirmed', async () => {
    const { QUEENSTOWN } = await import('./locations');
    expect(QUEENSTOWN.tideStation).toBeNull();
    expect(QUEENSTOWN.surfSpots).toEqual([]);
    expect(QUEENSTOWN.pumpSpots).toEqual([]);
    expect(QUEENSTOWN.liveHarbour).toBeUndefined();
    expect(QUEENSTOWN.runs.length).toBeGreaterThanOrEqual(5);
    // Every run is logged, guide-named or a race course — none
    // inferred by joining shores, so none is unconfirmed.
    expect(QUEENSTOWN.runs.some((r) => r.unconfirmed)).toBe(false);
    const ids = QUEENSTOWN.runs.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of QUEENSTOWN.runs) {
      expect(r.area).toBe('lake');
      for (const v of r.variants) expect(v.tide).toBe('any');
      for (const [lat, lng] of r.path) {
        expect(lat).toBeLessThan(-44.8);
        expect(lat).toBeGreaterThan(-45.2);
        expect(lng).toBeGreaterThan(168.3);
        expect(lng).toBeLessThan(168.8);
      }
    }
  });

  it('north-arm runs want a northerly, Wye Creek a southerly, 12 Mile a westerly', async () => {
    const { QUEENSTOWN } = await import('./locations');
    const get = (id: string) => QUEENSTOWN.runs.find((r) => r.id === id)!;
    const north = makeHour({ windKn: 20, gustKn: 26, windDir: 345 });
    const south = makeHour({ windKn: 20, gustKn: 26, windDir: 160 });
    const west = makeHour({ windKn: 20, gustKn: 26, windDir: 245 });
    expect(scoreRun(get('25mile-rat-point'), north).score).toBeGreaterThanOrEqual(70);
    expect(scoreRun(get('25mile-rat-point'), south).score).toBeLessThan(40);
    expect(scoreRun(get('wye-creek-jardines'), south).score).toBeGreaterThanOrEqual(70);
    expect(scoreRun(get('wye-creek-jardines'), north).score).toBeLessThan(40);
    expect(scoreRun(get('12mile-frankton'), west).score).toBeGreaterThanOrEqual(70);
    expect(scoreRun(get('12mile-frankton'), north).score).toBeLessThan(40);
  });

  it('subset runs carry a lane clear of their longer sibling', async () => {
    const { QUEENSTOWN } = await import('./locations');
    const get = (id: string) => QUEENSTOWN.runs.find((r) => r.id === id)!;
    // Equirectangular metres around Lake Wakatipu; distance from a
    // point to a sibling path's segments.
    const KX = 78700, KY = 110540;
    const segDist = (p: number[], a: number[], b: number[]) => {
      const px = p[1] * KX, py = p[0] * KY;
      const ax = a[1] * KX, ay = a[0] * KY;
      const dx = b[1] * KX - ax, dy = b[0] * KY - ay;
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    };
    const pairs: [string, string][] = [
      ['pigeon-island-25mile', 'lake-face-rat-point'],
      ['25mile-rat-point', 'lake-face-rat-point'],
      ['12mile-onemile', '12mile-frankton'],
      ['wye-creek-jardines', 'wye-creek-kelvin-heights'],
    ];
    for (const [sub, sib] of pairs) {
      const sibling = get(sib).path;
      // Intermediate points only: the lane tapers to the shared
      // endpoints, which legitimately coincide.
      for (const p of get(sub).path.slice(1, -1)) {
        const d = Math.min(...sibling.slice(1).map((b, i) => segDist(p, sibling[i], b)));
        expect(d, `${sub} lane vs ${sib}`).toBeGreaterThan(150);
      }
    }
  });

  it('every location footer note is a full sentence', async () => {
    const { LOCATIONS } = await import('./locations');
    // The footer renders the note as-is; sea notes always carried
    // their own "Scores are", lake notes relied on a footer prefix
    // that duplicated it there and ran into the lake text
    // ("Scores areScores are…" / "Scores arebeta…").
    for (const loc of LOCATIONS) expect(loc.downwindNote).toMatch(/^Scores are /);
  });
});

describe('Coromandel (beta, coast)', () => {
  it('all-coast runs, surf spots, no pump yet, secondary-port tide caveat', () => {
    expect(COROMANDEL.surfSpots.length).toBe(9);
    expect(COROMANDEL.pumpSpots).toEqual([]);
    expect(COROMANDEL.liveHarbour).toBeUndefined();
    expect(COROMANDEL.runs).toHaveLength(8);
    expect(COROMANDEL.runs.every((r) => r.area === 'coast')).toBe(true);
    for (const r of COROMANDEL.runs) for (const v of r.variants) expect(v.tide).toBe('any');
    // One offshore point, harbour = coast so the fetch dedupes.
    expect(COROMANDEL.harbourPoint).toEqual(COROMANDEL.coastPoint);
    expect(COROMANDEL.weatherSeriesNote).toMatch(/secondary ports/);
    const ids = COROMANDEL.runs.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of COROMANDEL.runs) {
      for (const [lat, lng] of r.path) {
        expect(lat).toBeLessThan(-36.9);
        expect(lat).toBeGreaterThan(-37.35);
        expect(lng).toBeGreaterThan(175.8);
        expect(lng).toBeLessThan(176.0);
      }
    }
  });

  it('only inferred segment runs are unconfirmed; logged lines are not', () => {
    // race.downwind.app "Coro" (25 Dec 2026): Tairua → Whiritoa
    // (3 uploads), Onemana → Whangamatā (2), Tairua → Whangamatā
    // (1) are logged; the beach-length runs Steven asked for and
    // the beach-to-beach segments are inferred.
    expect(COROMANDEL.runs.filter((r) => r.unconfirmed).map((r) => r.id)).toEqual([
      'tairua-beach', 'pauanui-beach',
      'tairua-pauanui', 'pauanui-onemana', 'whangamata-whiritoa',
    ]);
    // Pāuanui endpoint is the south side of the beach (South End
    // water edge), shared by the beach run finish and both
    // segment runs — not offshore past the beach.
    const southEnd = [-37.0278, 175.8785];
    const byId = (id: string) => COROMANDEL.runs.find((r) => r.id === id)!;
    expect(byId('pauanui-beach').path.at(-1)).toEqual(southEnd);
    expect(byId('tairua-pauanui').path.at(-1)).toEqual(southEnd);
    expect(byId('pauanui-onemana').path[0]).toEqual(southEnd);
    // Variant labels name the actual tailwind compass point:
    // Tairua Beach (325°) is a NW run, not an "N run".
    expect(byId('tairua-beach').variants.map((v) => v.label)).toEqual(['NW run', 'Reverse (SE)']);
    expect(byId('onemana-whangamata').variants.map((v) => v.label)).toEqual(['N run', 'Reverse (S)']);
  });

  it('northerly scores the coast runs green, southerly scores the reverse', () => {
    const onemana = COROMANDEL.runs.find((r) => r.id === 'onemana-whangamata')!;
    const north = makeHour({ windKn: 20, gustKn: 26, windDir: 355 });
    const south = makeHour({ windKn: 20, gustKn: 26, windDir: 175 });
    const west = makeHour({ windKn: 20, gustKn: 26, windDir: 270 });
    expect(scoreRun(onemana, north).score).toBeGreaterThanOrEqual(70);
    expect(scoreRun(onemana, south).score).toBeGreaterThanOrEqual(70);
    expect(scoreRun(onemana, west).score).toBeLessThan(55);
    // Coast scoring ignores tide: same score either tide state.
    const messed = scoreRun(onemana, makeHour({
      windKn: 20, gustKn: 26, windDir: 355,
      tide: 'outgoing', hoursSinceHigh: 3, hoursSinceLow: 9,
    }));
    expect(messed.score).toBe(scoreRun(onemana, north).score);
  });

  it('ideal windows are centred on each run tailwind bearing', () => {
    const bearing = (a: [number, number], b: [number, number]) => {
      const y = Math.sin(((b[1] - a[1]) * Math.PI) / 180) * Math.cos((b[0] * Math.PI) / 180);
      const x = Math.cos((a[0] * Math.PI) / 180) * Math.sin((b[0] * Math.PI) / 180)
        - Math.sin((a[0] * Math.PI) / 180) * Math.cos((b[0] * Math.PI) / 180)
        * Math.cos(((b[1] - a[1]) * Math.PI) / 180);
      return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
    };
    for (const r of COROMANDEL.runs) {
      const tail = (bearing(r.path[0], r.path[r.path.length - 1]) + 180) % 360;
      const v = r.variants[0];
      const centre = ((v.windOptMin + v.windOptMax) / 2) % 360;
      const off = Math.abs(((centre - tail + 540) % 360) - 180);
      expect(off, r.id).toBeLessThan(6);
    }
  });
});

describe('runAreaLabel', () => {
  it('names the areas actually present at every location', () => {
    // Shared by the location page and NotFound: the NotFound copy
    // called all-coast Coromandel "Harbour & coast runs".
    expect(LOCATIONS.map((l) => [l.slug, runAreaLabel(l.runs)])).toEqual([
      ['tauranga', 'harbour & coast'],
      ['wellington', 'harbour'],
      ['auckland', 'harbour & coast'],
      ['taupo', 'lake'],
      ['queenstown', 'lake'],
      ['coromandel', 'coast'],
    ]);
  });
});

describe('wind grid cell selection', () => {
  it('sea only at Coromandel, never at a lake', () => {
    // Default land selection dragged Coromandel's near-coast grid
    // columns onto inland cells; 'sea' at a lake would snap the
    // grid to the actual ocean.
    for (const loc of LOCATIONS) {
      expect(loc.windGridCellSelection, loc.slug)
        .toBe(loc.slug === 'coromandel' ? 'sea' : undefined);
    }
  });
});

describe('map focus presets', () => {
  it('Auckland defaults to Hibiscus with All/North/Harbour one tap away', () => {
    const akl = LOCATIONS.find((l) => l.slug === 'auckland')!;
    expect(akl.defaultMapFocus).toBe('hibiscus');
    expect(akl.mapFocuses?.map((f) => f.id)).toEqual(['all', 'north', 'hibiscus', 'harbour']);
    // All fits everything shown; the rest carry real bounds.
    expect(akl.mapFocuses?.[0].bounds).toBeNull();
    for (const f of akl.mapFocuses!.slice(1)) {
      expect(f.bounds![0][0]).toBeLessThan(f.bounds![1][0]);
      expect(f.bounds![0][1]).toBeLessThan(f.bounds![1][1]);
    }
  });
  it('other locations have no focus control', () => {
    for (const l of LOCATIONS.filter((x) => x.slug !== 'auckland')) {
      expect(l.mapFocuses).toBeUndefined();
    }
  });
});
