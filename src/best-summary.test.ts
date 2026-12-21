import { describe, expect, it } from 'vitest';
import { bestSummary } from './best-summary';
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
    const s = bestSummary(dayData(), nzTime(0, 9).getTime());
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
    for (const e of s.entries) expect(e.when).not.toContain('Tomorrow');
  });

  it('labels tomorrow after sunset instead of calling it today', () => {
    const s = bestSummary(dayData(), nzTime(0, 21).getTime());
    expect(s.day).toBe('tomorrow');
    expect(s.entries).toHaveLength(3);
    // Picks are tomorrow's windows, so no per-row day prefix needed.
    for (const e of s.entries) expect(e.when).toContain('11am');
  });

  it('keeps the hard-access marker when an inconvenient run wins anyway', () => {
    // NE wind on the outgoing tide is Pink Buoy reverse's window and
    // poor for every convenient run, so it wins despite ranking −20.
    const ne = { windKn: 22, gustKn: 26, windDir: 40, tide: 'outgoing' as const, hoursSinceHigh: 1, hoursSinceLow: 8 };
    const s = bestSummary({
      harbour: [makeHour({ time: nzTime(0, 11), ...ne })],
      coast: [coastHour(nzTime(0, 11), { windKn: 22, gustKn: 26, windDir: 40, swells: [] })],
    }, nzTime(0, 9).getTime());
    expect(s.entries[0].name).toBe('Pink Buoy');
    expect(s.entries[0].note).toBe('hard access · ranked −20');
    expect(s.entries[0].href).toBe('/tauranga/downwind?run=pink-buoy');
  });

  it('breaks a pump tie the way the dock-start verdict does', () => {
    // Today 12 kn southerly ties every pump spot at 72; tomorrow
    // 12 kn easterly lifts Salisbury Wharf (good-wind range) to 84
    // while the rest stay 72. The dock-start board sorts by best
    // upcoming overall before its verdict picks, so its "Best
    // today" names Salisbury; the summary must name the same spot,
    // not the first spot in list order (Tauranga Marina).
    const mid = { hoursSinceLow: 3, hoursSinceHigh: 9 };
    const s = bestSummary({
      harbour: [
        makeHour({ time: nzTime(0, 11), windKn: 12, gustKn: 15, windDir: 180, ...mid }),
        makeHour({ time: nzTime(1, 11), windKn: 12, gustKn: 15, windDir: 90, ...mid }),
      ],
      coast: [coastHour(nzTime(0, 11)), coastHour(nzTime(1, 11))],
    }, nzTime(0, 9).getTime());
    const pump = s.entries.find((e) => e.discipline.startsWith('Dock'));
    expect(pump?.name).toBe('Salisbury Wharf');
    expect(pump?.score).toBe(72);
    expect(pump?.href).toBe('/tauranga/dock-start?spot=salisbury-wharf');
  });

  it('omits the downwind row when only night hours remain', () => {
    // Data gap: the forecast ends tonight. The verdict fallback
    // peak is 11pm (score 100 for Sulphur Point); showing it under
    // "Best tomorrow" would break the daylight-only rule, so the
    // summary shows no rows and the empty-state wording instead.
    const s = bestSummary({
      harbour: [makeHour({ time: nzTime(0, 23), isDay: false })],
      coast: [coastHour(nzTime(0, 23), { isDay: false })],
    }, nzTime(0, 21).getTime());
    expect(s.day).toBe('tomorrow');
    expect(s.entries).toEqual([]);
  });

  it('returns no entries for an empty forecast', () => {
    const s = bestSummary({ harbour: [], coast: [] }, nzTime(0, 9).getTime());
    expect(s.entries).toEqual([]);
  });
});
