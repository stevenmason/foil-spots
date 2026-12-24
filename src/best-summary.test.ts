import { describe, expect, it } from 'vitest';
import { bestSummary, daylightWindRange, homePick } from './best-summary';
import { QUEENSTOWN, TAURANGA, WELLINGTON } from './locations';
import { makeHour, nzTime } from './test-helpers';
import type { Hour } from './weather';

// nzTime(0, h) is h:00 NZ on 20 Dec 2026. Harbour defaults in
// makeHour are a perfect Sulphur Point hour (22 kn from 250°,
// incoming tide 2h after low); coast hours get surfable swell.
const coastHour = (time: Date, overrides: Partial<Hour> = {}): Hour => makeHour({
  time,
  windKn: 8, gustKn: 11, windDir: 245,
  swells: [{ kind: 'primary', heightM: 0.8, dir: 60, periodS: 10 }],
  seaLevelM: 0.6,
  ...overrides,
});

const dayData = () => ({
  harbour: [
    makeHour({ time: nzTime(0, 11) }),
    makeHour({ time: nzTime(0, 12) }),
    // Calm afternoon: pump foil's window, useless for downwind.
    makeHour({ time: nzTime(0, 14), windKn: 3, gustKn: 5 }),
    makeHour({ time: nzTime(1, 11) }),
  ],
  coast: [
    coastHour(nzTime(0, 11)),
    coastHour(nzTime(0, 12)),
    coastHour(nzTime(1, 11)),
  ],
});

describe('bestSummary', () => {
  it('picks one best option per discipline for today, deep-linked', () => {
    const s = bestSummary(dayData(), nzTime(0, 9).getTime(), TAURANGA);
    expect(s.day).toBe('today');
    expect(s.entries.map((e) => e.discipline)).toEqual([
      'Downwind', 'Surf foil (beta)', 'Dock start / pump foil',
    ]);
    const [downwind, surf, pump] = s.entries;
    expect(downwind.href).toMatch(/^\/tauranga\/downwind\?run=/);
    expect(downwind.when).toContain('–');
    expect(downwind.conditions).toContain('kn');
    expect(surf.href).toMatch(/^\/tauranga\/surf-foil\?spot=/);
    expect(surf.conditions).toContain('swell');
    expect(surf.score).toBeGreaterThan(40);
    expect(pump.href).toMatch(/^\/tauranga\/dock-start\?spot=/);
    // Pump picks the calm 2pm hour, not the 22 kn downwind window.
    expect(pump.when).toContain('2pm');
    expect(pump.conditions).toContain('3 kn');
    // Daylight wind range per row, from each pick's own series:
    // harbour 22 kn morning dropping to 3 kn (downwind + pump),
    // coast a steady 8 kn (surf).
    expect(downwind.daylightWind).toBe('wind 3–22 kn daylight');
    expect(surf.daylightWind).toBe('wind 8 kn daylight');
    expect(pump.daylightWind).toBe('wind 3–22 kn daylight');
    for (const e of s.entries) expect(e.when).not.toContain('Tomorrow');
    // Conditions are the peak hour's, not now — labelled so.
    for (const e of s.entries) expect(e.conditions).toMatch(/^At peak: /);
  });

  it('labels tomorrow after sunset instead of calling it today', () => {
    const s = bestSummary(dayData(), nzTime(0, 21).getTime(), TAURANGA);
    expect(s.day).toBe('tomorrow');
    expect(s.entries).toHaveLength(3);
    // Picks are tomorrow's windows, so no per-row day prefix needed.
    for (const e of s.entries) expect(e.when).toContain('11am');
    // The daylight range follows the pick day: tomorrow's single
    // harbour hour is 22 kn, not today's 3–22 kn spread.
    expect(s.entries[0].daylightWind).toBe('wind 22 kn daylight');
    expect(s.entries[2].daylightWind).toBe('wind 22 kn daylight');
  });

  it('keeps the hard-access marker when an inconvenient run wins anyway', () => {
    // NE wind on the outgoing tide is Pink Buoy reverse's window and
    // poor for every convenient run, so it wins despite ranking −20.
    const ne = { windKn: 22, gustKn: 26, windDir: 40, tide: 'outgoing' as const, hoursSinceHigh: 1, hoursSinceLow: 8 };
    const s = bestSummary({
      harbour: [makeHour({ time: nzTime(0, 11), ...ne })],
      coast: [coastHour(nzTime(0, 11), { windKn: 22, gustKn: 26, windDir: 40, swells: [] })],
    }, nzTime(0, 9).getTime(), TAURANGA);
    expect(s.entries[0].name).toBe('Pink Buoy');
    expect(s.entries[0].note).toMatch(/^hard access · ranked \d+$/);
    expect(s.entries[0].href).toBe('/tauranga/downwind?run=pink-buoy');
  });

  it('breaks a pump tie the way the dock-start verdict does', () => {
    // Today 3 kn northerly 2h after high ties Marina and Leisure
    // Island at 82; tomorrow 3 kn NE lifts Leisure Island (sheltered
    // non-northerly) to 85 while Marina stays 82. The dock-start
    // board sorts by best upcoming overall before its verdict picks,
    // so its "Best today" names Leisure Island; the summary must
    // name the same spot, not the first tied spot in list order.
    const tide = { tide: 'outgoing' as const, hoursSinceHigh: 2, hoursSinceLow: 8.2 };
    const s = bestSummary({
      harbour: [
        makeHour({ time: nzTime(0, 11), windKn: 3, gustKn: 6, windDir: 0, ...tide }),
        makeHour({ time: nzTime(1, 11), windKn: 3, gustKn: 6, windDir: 60, ...tide }),
      ],
      coast: [coastHour(nzTime(0, 11)), coastHour(nzTime(1, 11))],
    }, nzTime(0, 9).getTime(), TAURANGA);
    const pump = s.entries.find((e) => e.discipline.startsWith('Dock'));
    expect(pump?.name).toBe('Leisure Island Rock Start');
    expect(pump?.score).toBe(82);
    expect(pump?.href).toBe('/tauranga/dock-start?spot=leisure-island-rock-start');
  });

  it('omits the downwind row when only night hours remain', () => {
    // Data gap: the forecast ends tonight. The verdict fallback
    // peak is 11pm (score 100 for Sulphur Point); showing it under
    // "Best tomorrow" would break the daylight-only rule, so the
    // summary shows no rows and the empty-state wording instead.
    const s = bestSummary({
      harbour: [makeHour({ time: nzTime(0, 23), isDay: false })],
      coast: [coastHour(nzTime(0, 23), { isDay: false })],
    }, nzTime(0, 21).getTime(), TAURANGA);
    expect(s.day).toBe('tomorrow');
    expect(s.entries).toEqual([]);
  });

  it('returns no entries for an empty forecast', () => {
    const s = bestSummary({ harbour: [], coast: [] }, nzTime(0, 9).getTime(), TAURANGA);
    expect(s.entries).toEqual([]);
  });

  it('Wellington: downwind + surf rows only, Wellington deep links', () => {
    const harbour = [11, 12].map((h) => makeHour({
      time: nzTime(0, h), windKn: 25, gustKn: 32, windDir: 340,
      tide: 'incoming', hoursSinceLow: 1, hoursSinceHigh: 7,
    }));
    const coast = [11, 12].map((h) => coastHour(nzTime(0, h), {
      windKn: 12, windDir: 0,
      swells: [{ kind: 'primary', heightM: 1.0, dir: 180, periodS: 10 }],
    }));
    const s = bestSummary({ harbour, coast }, nzTime(0, 9).getTime(), WELLINGTON);
    expect(s.entries.map((e) => e.discipline)).toEqual(['Downwind', 'Surf foil (beta)']);
    expect(s.entries[0].href).toMatch(/^\/wellington\/downwind\?run=/);
    expect(s.entries[1].href).toMatch(/^\/wellington\/surf-foil\?spot=/);
  });

  it('Wellington surf pick reads Titahi Bay from its own series, not the south coast', () => {
    // South coast flat + onshore southerly (Lyall/Breaker poor),
    // while Titahi Bay's own west-coast series has its recipe:
    // NW swell, SE offshore. The summary must name Titahi Bay —
    // scored off the coast series it would read the flat southerly
    // swell as misaligned and never win.
    const harbour = [11, 12].map((h) => makeHour({
      time: nzTime(0, h), windKn: 25, gustKn: 32, windDir: 340,
      tide: 'incoming', hoursSinceLow: 1, hoursSinceHigh: 7,
    }));
    const coast = [11, 12].map((h) => coastHour(nzTime(0, h), {
      windKn: 18, gustKn: 24, windDir: 180,
      swells: [{ kind: 'primary', heightM: 0.3, dir: 180, periodS: 7 }],
    }));
    const titahi = [11, 12].map((h) => coastHour(nzTime(0, h), {
      windKn: 8, gustKn: 11, windDir: 135,
      swells: [{ kind: 'primary', heightM: 1.0, dir: 315, periodS: 10 }],
      seaLevelM: 1.0,
    }));
    const s = bestSummary(
      { harbour, coast, spotHours: { 'titahi-bay': titahi } },
      nzTime(0, 9).getTime(), WELLINGTON,
    );
    const surf = s.entries.find((e) => e.discipline.startsWith('Surf'));
    expect(surf?.name).toBe('Titahi Bay');
    expect(surf?.score).toBeGreaterThanOrEqual(80);
    expect(surf?.href).toBe('/wellington/surf-foil?spot=titahi-bay');
    expect(surf?.conditions).toContain('NW');
    // Range from Titahi's own 8 kn series, not the 18 kn south coast.
    expect(surf?.daylightWind).toBe('wind 8 kn daylight');
  });

  it('Queenstown downwind range reads the pick arm series, not the central series', () => {
    // Central (harbour/coast) calm 5 kn all day; north arm builds
    // 10 → 20 kn NNW, so Glenorchy wins and its range is the north
    // arm's 10–20, never the central 5.
    const central = [11, 14].map((h) => makeHour({
      time: nzTime(0, h), windKn: 5, gustKn: 8, windDir: 245,
      tide: 'incoming', hoursSinceLow: 99, hoursSinceHigh: 99,
    }));
    const north = [
      makeHour({ time: nzTime(0, 8), windKn: 10, gustKn: 14, windDir: 345, hoursSinceLow: 99, hoursSinceHigh: 99 }),
      makeHour({ time: nzTime(0, 14), windKn: 20, gustKn: 26, windDir: 345, hoursSinceLow: 99, hoursSinceHigh: 99 }),
    ];
    const runHours = Object.fromEntries(
      QUEENSTOWN.runs.map((r) => [r.id, r.id.startsWith('glenorchy') || r.id.startsWith('pigeon') ? north : central]),
    );
    const s = bestSummary(
      { harbour: central, coast: central, runHours },
      nzTime(0, 9).getTime(), QUEENSTOWN,
    );
    expect(s.entries[0].name).toContain('Glenorchy');
    expect(s.entries[0].daylightWind).toBe('wind 10–20 kn daylight');
  });
});

describe('homePick', () => {
  it('pills the highest-scoring discipline, ties keep order, empty is null', () => {
    const s = bestSummary(dayData(), nzTime(0, 9).getTime(), TAURANGA);
    const pick = homePick(s);
    expect(pick?.score).toBe(Math.max(...s.entries.map((e) => e.score)));
    expect(homePick({ day: 'today', entries: [] })).toBeNull();
  });
});

describe('daylightWindRange', () => {
  it('counts only daylight hours on the peak day, rounding outwards', () => {
    const peak = makeHour({ time: nzTime(0, 14), windKn: 15.4 });
    const hours = [
      makeHour({ time: nzTime(0, 6), windKn: 8.6 }),
      peak,
      // Night and next-day extremes must not widen today's range.
      makeHour({ time: nzTime(0, 23), windKn: 40, isDay: false }),
      makeHour({ time: nzTime(1, 11), windKn: 2 }),
    ];
    expect(daylightWindRange(hours, peak)).toBe('wind 8–16 kn daylight');
  });

  it('returns null when the series has no daylight hour that day', () => {
    const peak = makeHour({ time: nzTime(0, 23), isDay: false });
    expect(daylightWindRange([peak], peak)).toBeNull();
  });
});
