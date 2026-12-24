import { describe, expect, it } from 'vitest';
import { orderSpotBoards, windowText, type SpotScored } from './spot-board';
import { makeHour, nzTime } from './test-helpers';

// nzTime(0, h) is h:00 NZ on 20 Dec 2026.
const scored = (day: number, hour: number, score: number, isDay = true): SpotScored => ({
  hour: makeHour({ time: nzTime(day, hour), isDay }),
  score,
});
const board = (name: string, hours: SpotScored[]) => ({ board: name, hours });

describe('orderSpotBoards', () => {
  it('orders by best remaining today and pills that score as today', () => {
    // B has the better best-overall (tomorrow), A the better today:
    // the list must answer "today", with best overall kept for the
    // card window line/meta, not the order or pill.
    const { day, entries } = orderSpotBoards([
      board('A', [scored(0, 11, 80), scored(1, 11, 70)]),
      board('B', [scored(0, 11, 60), scored(1, 11, 95)]),
    ], nzTime(0, 9).getTime());
    expect(day).toBe('today');
    expect(entries.map((e) => e.board)).toEqual(['A', 'B']);
    expect(entries[0].pillScore).toBe(80);
    expect(entries[0].pillLabel).toBe('today');
    expect(entries[1].pillScore).toBe(60);
    expect(entries[1].best?.score).toBe(95);
  });

  it('switches to tomorrow after sunset', () => {
    const { day, entries } = orderSpotBoards([
      board('A', [scored(0, 11, 90), scored(1, 11, 70)]),
      board('B', [scored(0, 11, 60), scored(1, 11, 85)]),
    ], nzTime(0, 21).getTime());
    expect(day).toBe('tomorrow');
    expect(entries.map((e) => e.board)).toEqual(['B', 'A']);
    expect(entries[0].pillScore).toBe(85);
    expect(entries[0].pillLabel).toBe('tomorrow');
  });

  it('breaks a today tie by best overall, then spot order', () => {
    // The calm-pump-day case Best today must agree with: tied today,
    // the spot with the better overall peak heads the list (and is
    // therefore the verdict/summary pick).
    const { entries } = orderSpotBoards([
      board('A', [scored(0, 11, 82), scored(1, 11, 82)]),
      board('B', [scored(0, 11, 82), scored(1, 11, 85)]),
      board('C', [scored(0, 11, 82), scored(1, 11, 85)]),
    ], nzTime(0, 9).getTime());
    expect(entries.map((e) => e.board)).toEqual(['B', 'C', 'A']);
    expect(entries[0].dayPeak?.score).toBe(82);
  });

  it('falls back to best overall, labelled best, with no daylight today/tomorrow', () => {
    const { day, entries } = orderSpotBoards([
      board('A', [scored(2, 11, 70)]),
      board('B', [scored(0, 23, 100, false), scored(2, 11, 90)]),
    ], nzTime(0, 21).getTime());
    expect(day).toBeNull();
    expect(entries.map((e) => e.board)).toEqual(['B', 'A']);
    expect(entries[0].pillScore).toBe(90);
    expect(entries[0].pillLabel).toBe('best');
    expect(entries[0].dayPeak).toBeNull();
  });

  it('sinks a spot with no verdict-day daylight below those with', () => {
    const { entries } = orderSpotBoards([
      board('A', [scored(1, 11, 99)]),
      board('B', [scored(0, 11, 40)]),
    ], nzTime(0, 9).getTime());
    expect(entries.map((e) => e.board)).toEqual(['B', 'A']);
    expect(entries[1].pillLabel).toBe('best');
  });
});

describe('windowText', () => {
  it('quotes the contiguous near-peak range, not the bare peak hour', () => {
    const hours = [scored(0, 10, 60), scored(0, 11, 80), scored(0, 12, 78), scored(0, 13, 50)];
    expect(windowText(hours, hours[1], nzTime(0, 9).getTime())).toBe('11am–1pm');
  });

  it('stops at night, ended hours and the day boundary', () => {
    const hours = [
      scored(0, 8, 90), // ended by 9am
      scored(0, 11, 80),
      scored(0, 12, 79),
      scored(0, 13, 79, false), // night
      scored(1, 11, 79),
    ];
    expect(windowText(hours, hours[1], nzTime(0, 9).getTime())).toBe('11am–1pm');
    // A long plateau window is peak-anchored so it still times a
    // session; short windows stay bare.
    const plateau = [10, 11, 12, 13, 14, 15, 16].map((h) => scored(0, h, h === 14 ? 97 : 93));
    expect(windowText(plateau, plateau[4], nzTime(0, 9).getTime())).toBe('10am–5pm · peak 2pm');
    // A lone peak still reads as its hour range.
    expect(windowText(hours, hours[4], nzTime(0, 9).getTime())).toBe('11am–12pm');
  });
});
