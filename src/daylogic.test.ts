import { describe, expect, it } from 'vitest';
import { accessNote, bestDayWindow, bestWindow, contextScore, isScoreSort, rankScore, sortBoards, sortDay, type RunBoard } from './daylogic';
import { RUNS } from './runs';
import { makeScored, nzTime } from './test-helpers';

// 20 Dec 2026 is a Sunday; nzTime(dayOffset, hourNZ) builds NZ times.
const board = (hours: ReturnType<typeof makeScored>[]): RunBoard => ({
  run: RUNS[0],
  hours,
  window: { start: hours[0], end: hours[0], peak: hours[0] },
  now: hours[0],
});

describe('sortDay', () => {
  it('defaults to today before the board loads', () => {
    expect(sortDay([], nzTime(0, 22).getTime())).toBe('today');
  });

  it('is today while any daylight hour remains today', () => {
    const b = board([
      makeScored(nzTime(0, 20), 80), // daylight, ends 9pm
      makeScored(nzTime(1, 11), 90),
    ]);
    expect(sortDay([b], nzTime(0, 13).getTime())).toBe('today');
    // The current hour counts until it ends.
    expect(sortDay([b], nzTime(0, 20).getTime() + 30 * 60_000)).toBe('today');
  });

  it('flips to tomorrow once today\'s daylight has ended', () => {
    const b = board([
      makeScored(nzTime(0, 20), 80),
      makeScored(nzTime(0, 22), 95, false), // night: never keeps it on today
      makeScored(nzTime(1, 11), 90),
    ]);
    expect(sortDay([b], nzTime(0, 21).getTime())).toBe('tomorrow'); // 8pm hour just ended
    expect(sortDay([b], nzTime(0, 23).getTime())).toBe('tomorrow');
  });

  it('one run with daylight left keeps the whole board on today', () => {
    const done = board([makeScored(nzTime(0, 18), 80), makeScored(nzTime(1, 11), 90)]);
    const late = board([makeScored(nzTime(0, 20), 70), makeScored(nzTime(1, 11), 60)]);
    expect(sortDay([done, late], nzTime(0, 19).getTime())).toBe('today');
  });
});

describe('contextScore', () => {
  const now = nzTime(0, 13).getTime(); // 1pm today
  const b = board([
    makeScored(nzTime(0, 11), 99), // already ended: excluded
    makeScored(nzTime(0, 13), 60), // current hour
    makeScored(nzTime(0, 14), 75),
    makeScored(nzTime(0, 16), 88),
    makeScored(nzTime(0, 22), 95, false), // night: excluded
    makeScored(nzTime(1, 11), 92), // tomorrow
  ]);

  it('today ranks by best remaining daylight today', () => {
    expect(contextScore(b, 'today', now, 'today')).toBe(88);
  });

  it('after sunset the today sort ranks by tomorrow', () => {
    expect(contextScore(b, 'today', now, 'tomorrow')).toBe(92);
  });

  it('explicit tomorrow ranks by tomorrow even while today remains', () => {
    expect(contextScore(b, 'tomorrow', now, 'today')).toBe(92);
    // After sunset it coincides with the dynamic today sort — the
    // dropdown then shows a single Best tomorrow option.
    expect(contextScore(b, 'tomorrow', now, 'tomorrow'))
      .toBe(contextScore(b, 'today', now, 'tomorrow'));
  });

  it('next2h only looks two hours ahead', () => {
    expect(contextScore(b, 'next2h', now)).toBe(75); // 1pm + 2pm hours, not 4pm
  });

  it('is null for non-contextual sorts and when no daylight qualifies', () => {
    expect(contextScore(b, 'overall', now)).toBeNull();
    expect(contextScore(b, 'distance-asc', now)).toBeNull();
    const night = board([makeScored(nzTime(0, 22), 95, false)]);
    expect(contextScore(night, 'today', now, 'today')).toBeNull();
    expect(contextScore(night, 'next2h', nzTime(0, 21).getTime())).toBeNull();
  });
});

describe('bestDayWindow', () => {
  const now = nzTime(0, 9).getTime(); // 9am today
  const b = board([
    makeScored(nzTime(0, 8), 99), // ended before now: excluded despite peak score
    makeScored(nzTime(0, 10), 50),
    makeScored(nzTime(0, 11), 80),
    makeScored(nzTime(0, 12), 88), // peak
    makeScored(nzTime(0, 13), 74), // within peak − 15
    makeScored(nzTime(0, 14), 60), // below threshold: window stops
    makeScored(nzTime(0, 15), 85), // separate later window, lower peak
    makeScored(nzTime(0, 22), 97, false), // night peak: excluded
    makeScored(nzTime(1, 11), 96), // tomorrow: not this day's window
  ]);

  it('finds the peak and its contiguous near-peak run on the given day', () => {
    const w = bestDayWindow(b, '2026-12-20', now)!;
    expect(w.scored.score).toBe(88);
    expect(w.start.hour.time).toEqual(nzTime(0, 11));
    expect(w.end.hour.time).toEqual(nzTime(0, 13));
    expect(w.run).toBe(RUNS[0]);
  });

  it('answers for tomorrow when given tomorrow\'s key', () => {
    const w = bestDayWindow(b, '2026-12-21', now)!;
    expect(w.scored.score).toBe(96);
    expect(w.start).toBe(w.scored);
    expect(w.end).toBe(w.scored);
  });

  it('returns null when the day has no remaining daylight', () => {
    expect(bestDayWindow(b, '2026-12-22', now)).toBeNull();
    expect(bestDayWindow(b, '2026-12-20', nzTime(0, 21).getTime())).toBeNull();
  });

  it('window does not expand into past, night or other-day hours', () => {
    const edge = board([
      makeScored(nzTime(0, 8), 90), // past, would extend left
      makeScored(nzTime(0, 10), 88), // peak (9am "now" is inside no hour here)
      makeScored(nzTime(0, 11), 90, false), // night, would extend right
    ]);
    const w = bestDayWindow(edge, '2026-12-20', now)!;
    expect(w.start).toBe(w.scored);
    expect(w.end).toBe(w.scored);
  });

  it('threshold floors at 40 for a weak peak', () => {
    const weak = board([
      makeScored(nzTime(0, 10), 38), // below 40: excluded from window
      makeScored(nzTime(0, 11), 45), // peak; peak − 15 = 30, floored to 40
      makeScored(nzTime(0, 12), 41),
    ]);
    const w = bestDayWindow(weak, '2026-12-20', now)!;
    expect(w.start.hour.time).toEqual(nzTime(0, 11));
    expect(w.end.hour.time).toEqual(nzTime(0, 12));
  });
});

describe('bestWindow', () => {
  it('peaks on upcoming daylight, ignoring past and night hours', () => {
    const hours = [
      makeScored(nzTime(0, 8), 99), // past
      makeScored(nzTime(0, 11), 70),
      makeScored(nzTime(0, 12), 85), // peak
      makeScored(nzTime(0, 13), 72),
      makeScored(nzTime(0, 22), 98, false), // night
    ];
    const w = bestWindow(hours, nzTime(0, 9).getTime());
    expect(w.peak.score).toBe(85);
    expect(w.start.hour.time).toEqual(nzTime(0, 11));
    expect(w.end.hour.time).toEqual(nzTime(0, 13));
  });

  it('falls back to upcoming hours when no daylight remains', () => {
    const hours = [
      makeScored(nzTime(0, 22), 60, false),
      makeScored(nzTime(0, 23), 75, false),
    ];
    const w = bestWindow(hours, nzTime(0, 21).getTime());
    expect(w.peak.score).toBe(75);
  });
});

describe('inconvenient-access ranking penalty', () => {
  // Steven, 21 Dec 2026: Matakana Island Jetty, Pink Buoy,
  // Te Puna → Pilot Bay and Entrance DW only rank above a
  // convenient run when 20+ points higher.
  const jetty = RUNS.find((r) => r.id === 'maketu-jetty')!;
  const boardFor = (run: typeof RUNS[number], score: number): RunBoard => {
    const hours = [makeScored(nzTime(0, 10), score)]; // inside next-2h from 9am
    return { run, hours, window: { start: hours[0], end: hours[0], peak: hours[0] }, now: hours[0] };
  };
  const now = nzTime(0, 9).getTime();
  const order = (boards: RunBoard[], sort: Parameters<typeof sortBoards>[1]) =>
    sortBoards(boards, sort, now, 'today').map((b) => b.run.id);

  it('flags exactly the four inconvenient runs', () => {
    expect(RUNS.filter((r) => r.inconvenient).map((r) => r.id).sort())
      .toEqual(['entrance', 'maketu-jetty', 'pink-buoy', 'te-puna']);
  });

  it('rankScore subtracts 20 only for inconvenient runs', () => {
    expect(rankScore(jetty, 90)).toBe(70);
    expect(rankScore(RUNS[0], 90)).toBe(90);
  });

  it('inconvenient 90 ranks below convenient 75, above convenient 69', () => {
    for (const sort of ['overall', 'today', 'tomorrow', 'next2h'] as const) {
      expect(order([boardFor(jetty, 90), boardFor(RUNS[0], 75)], sort))
        .toEqual([RUNS[0].id, jetty.id]);
      expect(order([boardFor(RUNS[0], 69), boardFor(jetty, 90)], sort))
        .toEqual([jetty.id, RUNS[0].id]);
    }
    // Exactly 20 higher still tops it ("20+ points higher").
    expect(order([boardFor(RUNS[0], 70), boardFor(jetty, 90)], 'overall'))
      .toEqual([jetty.id, RUNS[0].id]);
  });

  it('tomorrow sort orders by tomorrow, not today', () => {
    const mk = (run: typeof RUNS[number], today: number, tomorrow: number): RunBoard => {
      const hours = [makeScored(nzTime(0, 14), today), makeScored(nzTime(1, 11), tomorrow)];
      return { run, hours, window: { start: hours[0], end: hours[0], peak: hours[0] }, now: hours[0] };
    };
    const a = mk(RUNS[0], 95, 50); // best today, poor tomorrow
    const b = mk(RUNS[1], 50, 95); // poor today, best tomorrow
    expect(order([a, b], 'today')).toEqual([a.run.id, b.run.id]);
    expect(order([a, b], 'tomorrow')).toEqual([b.run.id, a.run.id]);
  });

  it('distance sorts stay by distance', () => {
    // Te Puna (10 km, inconvenient) vs Sulphur Point (1.2 km):
    // shortest-first is unchanged by the penalty even at 99 vs 50.
    const tePuna = RUNS.find((r) => r.id === 'te-puna')!;
    expect(order([boardFor(tePuna, 99), boardFor(RUNS[0], 50)], 'distance-asc'))
      .toEqual([RUNS[0].id, tePuna.id]);
    expect(order([boardFor(RUNS[0], 50), boardFor(tePuna, 99)], 'distance-desc'))
      .toEqual([tePuna.id, RUNS[0].id]);
  });

  it('accessNote only claims ranked −20 where the penalty orders the list', () => {
    // Score sorts are rankScore-ordered; distance keeps its
    // primary key, so the marker there must not claim the −20.
    for (const sort of ['today', 'tomorrow', 'overall', 'next2h'] as const) {
      expect(isScoreSort(sort)).toBe(true);
      expect(accessNote(jetty, isScoreSort(sort))).toBe('hard access · ranked −20');
    }
    for (const sort of ['distance-asc', 'distance-desc'] as const) {
      expect(isScoreSort(sort)).toBe(false);
      expect(accessNote(jetty, isScoreSort(sort))).toBe('hard access');
    }
    // Verdict/second window are always rankScore-ordered.
    expect(accessNote(jetty, true)).toBe('hard access · ranked −20');
    // With the score known, the ranked value itself is shown so a
    // pill sequence like 60, 80 explains itself (80 ranked 60).
    expect(accessNote(jetty, true, 80)).toBe('hard access · ranked 60');
    expect(accessNote(jetty, false, 80)).toBe('hard access');
    expect(accessNote(RUNS[0], true)).toBeNull();
    expect(accessNote(RUNS[0], false)).toBeNull();
  });
});
