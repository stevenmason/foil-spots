import { describe, expect, it } from 'vitest';
import { makeHour, nzTime } from './test-helpers';
import type { Hour } from './weather';
import {
  areaPath, axisMaxFt, axisMaxKn, bandPath, combinedSwellFt, dominantSwell,
  groupWindDays, linePath, swellComponent, swellFt, swellStackFt, tideExtrema,
  type WindDay,
} from './windgraph';

const day = (hours: Hour[]): WindDay => ({ key: '2026-12-20', label: 'Today', hours });

describe('groupWindDays', () => {
  const now = nzTime(0, 13); // 1pm NZ, Sun 20 Dec 2026
  const hours = [
    nzTime(-1, 23), // past day: forecast context, must not become a panel
    nzTime(0, 0), nzTime(0, 12), nzTime(0, 23),
    nzTime(1, 6), nzTime(2, 6), nzTime(3, 6), nzTime(4, 6),
  ].map((time) => makeHour({ time }));

  it('groups today onward, in time order, capped at maxDays', () => {
    const days = groupWindDays([...hours].reverse(), now);
    expect(days.map((d) => d.key)).toEqual([
      '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23',
    ]);
    expect(days.map((d) => d.label)).toEqual(['Today', 'Tomorrow', 'Tue 22', 'Wed 23']);
    // Full today is kept, past hours included, for the curve/now marker.
    expect(days[0].hours).toHaveLength(3);
    expect(days[0].hours[0].time.getTime()).toBeLessThan(now.getTime());
  });

  it('respects a smaller maxDays and handles no hours', () => {
    expect(groupWindDays(hours, now, 2)).toHaveLength(2);
    expect(groupWindDays([], now)).toEqual([]);
  });
});

describe('axis scales', () => {
  it('wind axis is a fixed 0–30 kn, stepping up in 10s only to avoid clipping gusts', () => {
    expect(axisMaxKn([])).toBe(30);
    expect(axisMaxKn([day([makeHour({ windKn: 12, gustKn: 18 })])])).toBe(30);
    expect(axisMaxKn([day([makeHour({ windKn: 30, gustKn: 30 })])])).toBe(30);
    expect(axisMaxKn([day([makeHour({ windKn: 20, gustKn: 31 })])])).toBe(40);
    expect(axisMaxKn([day([makeHour({ windKn: 41, gustKn: 41 })])])).toBe(50);
    // The scale is shared across panels: one windy day lifts them all.
    expect(axisMaxKn([
      day([makeHour({ windKn: 5, gustKn: 5 })]),
      day([makeHour({ windKn: 35, gustKn: 35 })]),
    ])).toBe(40);
  });

  it('swell axis is a fixed 0–6 ft, stepping up in 2s on the stacked total', () => {
    const swell = (heightM: number) => makeHour({
      swells: [{ kind: 'primary', heightM, dir: 90, periodS: 10 }],
    });
    expect(axisMaxFt([])).toBe(6);
    expect(axisMaxFt([day([swell(1)])])).toBe(6); // 3.3 ft stacked
    expect(axisMaxFt([day([swell(2)])])).toBe(8); // 6.6 ft stacked
    expect(axisMaxFt([day([swell(3)])])).toBe(10); // 9.8 ft stacked
  });
});

describe('SVG paths', () => {
  const pts = [{ x: 0, y: 10 }, { x: 5.25, y: 4 }, { x: 10, y: 8 }];

  it('linePath joins straight segments at 1dp', () => {
    expect(linePath(pts)).toBe('M0.0,10.0 L5.3,4.0 L10.0,8.0');
    expect(linePath([])).toBe('');
    expect(linePath([{ x: 1, y: 2 }])).toBe('M1.0,2.0');
  });

  it('areaPath closes along the baseline', () => {
    expect(areaPath(pts, 20)).toBe('M0.0,10.0 L5.3,4.0 L10.0,8.0 L10.0,20.0 L0.0,20.0 Z');
    expect(areaPath([], 20)).toBe('');
  });

  it('bandPath goes along the top and back along the bottom', () => {
    const bottom = [{ x: 0, y: 15 }, { x: 5.25, y: 12 }, { x: 10, y: 14 }];
    expect(bandPath(pts, bottom)).toBe(
      'M0.0,10.0 L5.3,4.0 L10.0,8.0 L10.0,14.0 L5.3,12.0 L0.0,15.0 Z',
    );
    expect(bandPath([], bottom)).toBe('');
    expect(bandPath(pts, [])).toBe('');
  });
});

describe('swell stack / combined / dominant', () => {
  const hour = makeHour({
    swells: [
      { kind: 'wind', heightM: 0.3, dir: 250, periodS: 4 },
      { kind: 'primary', heightM: 1, dir: 90, periodS: 12 },
      { kind: 'secondary', heightM: 0.5, dir: 140, periodS: 8 },
    ],
  });

  it('stacks primary → secondary → wind cumulatively, in feet', () => {
    const [primary, withSecondary, total] = swellStackFt(hour);
    expect(primary).toBeCloseTo(swellFt(1));
    expect(withSecondary).toBeCloseTo(swellFt(1.5));
    expect(total).toBeCloseTo(swellFt(1.8));
  });

  it('absent components count as zero, keeping layer boundaries aligned', () => {
    const onlyWind = makeHour({ swells: [{ kind: 'wind', heightM: 0.3, dir: 250, periodS: 4 }] });
    expect(swellStackFt(onlyWind)).toEqual([0, 0, swellFt(0.3)]);
    expect(swellStackFt(makeHour())).toEqual([0, 0, 0]);
    expect(swellComponent(hour, 'primary')?.heightM).toBe(1);
    expect(swellComponent(onlyWind, 'primary')).toBeUndefined();
  });

  it('combined height is by energy, not the stacked sum', () => {
    const h = makeHour({
      swells: [
        { kind: 'primary', heightM: 0.3, dir: 90, periodS: 12 },
        { kind: 'secondary', heightM: 0.4, dir: 140, periodS: 8 },
      ],
    });
    expect(combinedSwellFt(h)).toBeCloseTo(swellFt(0.5)); // 3-4-5 triangle
    expect(combinedSwellFt(h)).toBeLessThan(swellStackFt(h)[2]);
    expect(combinedSwellFt(makeHour())).toBe(0);
  });

  it('dominant component is the largest height × period', () => {
    expect(dominantSwell(hour)?.kind).toBe('primary'); // 1×12 beats 0.5×8, 0.3×4
    const longPeriod = makeHour({
      swells: [
        { kind: 'primary', heightM: 0.8, dir: 90, periodS: 6 },
        { kind: 'secondary', heightM: 0.5, dir: 140, periodS: 14 },
      ],
    });
    expect(dominantSwell(longPeriod)?.kind).toBe('secondary'); // 7 > 4.8
    expect(dominantSwell(makeHour())).toBeNull();
  });
});

describe('tideExtrema', () => {
  const series = (seaLevels: number[]): Hour[] => seaLevels.map((seaLevelM, i) =>
    makeHour({ seaLevelM, time: new Date(Date.UTC(2026, 11, 20, i)) }));

  it('finds high and low turning points', () => {
    const marks = tideExtrema(series([0, 0.5, 1, 0.5, 0, -0.5, -1, -0.5, 0]));
    expect(marks.map((m) => m.type)).toEqual(['high', 'low']);
    expect(marks[0].time.getUTCHours()).toBe(2);
    expect(marks[1].time.getUTCHours()).toBe(6);
  });

  it('plateau marks the last flat hour; endpoints never mark', () => {
    const marks = tideExtrema(series([0, 1, 1, 0]));
    expect(marks).toHaveLength(1);
    expect(marks[0]).toMatchObject({ type: 'high' });
    expect(marks[0].time.getUTCHours()).toBe(2);
    expect(tideExtrema(series([1, 0, -1]))).toEqual([]); // monotonic
  });

  it('flat or absent sea level yields no fake tides', () => {
    expect(tideExtrema(series([0, 0, 0, 0]))).toEqual([]);
    expect(tideExtrema(series([0.5, 0.5, 0.5]))).toEqual([]);
    expect(tideExtrema([])).toEqual([]);
  });
});
