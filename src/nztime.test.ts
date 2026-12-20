import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  compactDayFmt, dayFmt, dayKey, fmtClock, fmtDayLabel, fmtHour,
  nzDayFraction, nzHour, nzMinutes, tomorrowKey,
} from './nztime';

// All instants are UTC; NZ is UTC+13 (NZDT) in December and UTC+12
// (NZST) in winter. DST 2026: ends Sun 5 Apr 03:00→02:00, starts
// Sun 27 Sep 02:00→03:00.
describe('dayKey', () => {
  it('uses the NZ calendar day, not the UTC/device day', () => {
    expect(dayKey(new Date('2026-12-20T10:30:00Z'))).toBe('2026-12-20'); // 11:30pm NZDT
    expect(dayKey(new Date('2026-12-20T11:30:00Z'))).toBe('2026-12-21'); // 12:30am NZDT
    expect(dayKey(new Date('2026-06-15T11:30:00Z'))).toBe('2026-06-15'); // 11:30pm NZST
    expect(dayKey(new Date('2026-06-15T12:30:00Z'))).toBe('2026-06-16'); // 12:30am NZST
  });

  it('is stable across the repeated autumn DST hour', () => {
    // 2:30am happens twice on 5 Apr 2026 (NZDT then NZST).
    expect(dayKey(new Date('2026-04-04T13:30:00Z'))).toBe('2026-04-05');
    expect(dayKey(new Date('2026-04-04T14:30:00Z'))).toBe('2026-04-05');
  });
});

describe('tomorrowKey', () => {
  it('is calendar arithmetic, not now + 24h, before the spring DST jump', () => {
    // 11:30pm NZST on 26 Sep; +24h would land on 28 Sep (23h day),
    // skipping the 27th entirely.
    expect(tomorrowKey(Date.parse('2026-09-26T11:30:00Z'))).toBe('2026-09-27');
    // Late on the 23h day itself still rolls to the 28th.
    expect(tomorrowKey(Date.parse('2026-09-27T10:30:00Z'))).toBe('2026-09-28');
  });

  it('handles month, year and leap boundaries', () => {
    expect(tomorrowKey(Date.parse('2026-12-31T00:00:00Z'))).toBe('2027-01-01'); // 1pm NZDT 31 Dec
    expect(tomorrowKey(Date.parse('2028-02-28T00:00:00Z'))).toBe('2028-02-29'); // leap year
    expect(tomorrowKey(Date.parse('2026-02-28T00:00:00Z'))).toBe('2026-03-01');
  });
});

describe('hour formatting', () => {
  it('fmtHour is compact 12-hour NZ time', () => {
    expect(fmtHour(new Date('2026-12-19T20:00:00Z'))).toBe('9am'); // 9am NZDT
    expect(fmtHour(new Date('2026-12-19T23:00:00Z'))).toBe('12pm'); // noon NZDT
    expect(fmtHour(new Date('2026-12-20T11:00:00Z'))).toBe('12am'); // midnight NZDT
    expect(fmtHour(new Date('2026-12-20T08:00:00Z'))).toBe('9pm');
  });

  it('fmtClock keeps minutes', () => {
    expect(fmtClock(new Date('2026-12-19T20:30:00Z'))).toBe('9:30am');
    expect(fmtClock(new Date('2026-12-20T08:05:00Z'))).toBe('9:05pm');
  });

  it('nzHour/nzMinutes/nzDayFraction read the NZ clock', () => {
    const d = new Date('2026-12-19T20:30:00Z'); // 9:30am NZDT
    expect(nzHour(d)).toBe(9);
    expect(nzMinutes(d)).toBe(30);
    expect(nzDayFraction(d)).toBe(9.5);
    expect(nzHour(new Date('2026-12-20T11:00:00Z'))).toBe(0); // midnight, not 24
  });

  it('spring DST skips 2am; autumn DST repeats it', () => {
    expect(nzHour(new Date('2026-09-26T13:30:00Z'))).toBe(1); // 1:30am NZST
    expect(nzHour(new Date('2026-09-26T14:30:00Z'))).toBe(3); // 3:30am NZDT
    expect(nzHour(new Date('2026-04-04T13:30:00Z'))).toBe(2); // 2:30am NZDT
    expect(nzHour(new Date('2026-04-04T14:30:00Z'))).toBe(2); // 2:30am NZST again
    // The repeated hour maps to the same graph x twice, by design.
    expect(nzDayFraction(new Date('2026-04-04T13:30:00Z')))
      .toBe(nzDayFraction(new Date('2026-04-04T14:30:00Z')));
  });
});

describe('day labels', () => {
  afterEach(() => vi.useRealTimers());

  it('fmtDayLabel says Today/Tomorrow relative to NZ today', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T00:00:00Z')); // 1pm NZDT, Sun 20 Dec
    expect(fmtDayLabel(new Date('2026-12-19T20:00:00Z'))).toBe('Today'); // 9am NZ 20th
    expect(fmtDayLabel(new Date('2026-12-20T20:00:00Z'))).toBe('Tomorrow'); // 9am NZ 21st
    expect(fmtDayLabel(new Date('2026-12-21T20:00:00Z'))).toBe('Tue, 22 Dec');
    expect(fmtDayLabel(new Date('2026-12-18T20:00:00Z'))).toBe('Sat, 19 Dec');
  });

  it('full and compact formatters', () => {
    const d = new Date('2026-12-21T20:00:00Z'); // Tue 22 Dec NZDT
    expect(dayFmt.format(d)).toBe('Tue, 22 Dec');
    expect(compactDayFmt.format(d)).toBe('Tue 22');
  });
});
