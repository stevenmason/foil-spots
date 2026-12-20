// Factories for the unit tests. Defaults are a "perfect" harbour hour
// for Sulphur Point (250° at 22 kn, incoming tide 2h after low) so each
// test only states the one input it is probing.
import type { ScoredHour } from './scoring';
import type { Hour } from './weather';

export function makeHour(overrides: Partial<Hour> = {}): Hour {
  return {
    swells: [],
    time: new Date('2026-12-20T00:00:00Z'),
    windKn: 22,
    gustKn: 26,
    windDir: 250,
    swellM: 0,
    swellDir: 0,
    swellPeriodS: 0,
    seaLevelM: 0,
    tide: 'incoming',
    hoursSinceLow: 2,
    hoursSinceHigh: 8,
    isDay: true,
    ...overrides,
  };
}

export function makeScored(time: Date, score: number, isDay = true): ScoredHour {
  return {
    hour: makeHour({ time, isDay }),
    score,
    variant: { windMin: 230, windMax: 290, windOptMin: 240, windOptMax: 260, minWindKn: 12, tide: 'incoming', tideOffsetH: 2 },
    parts: { direction: score, strength: score, tide: score, swell: score },
  };
}

// A time on 20 Dec 2026 (NZDT, UTC+13) plus whole days: nzTime(0, 11)
// is 11am NZ on the 20th, nzTime(1, 11) 11am on the 21st. Date.UTC
// normalises the negative/overflowing hour for us.
export const nzTime = (dayOffset: number, hourNZ: number): Date =>
  new Date(Date.UTC(2026, 11, 20 + dayOffset, hourNZ - 13));
