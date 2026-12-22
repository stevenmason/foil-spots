import { describe, expect, it } from 'vitest';
import { tideExtremaBetween, tideHeightM, tideStateAt } from './tide';

// Reference values are LINZ's published 2026 Tauranga predictions
// (static.charts.linz.govt.nz tide-tables CSV; heights metres above
// chart datum, printed to 0.1 m). The constituent set here is LINZ's
// newer 2006–2025 analysis, so agreement within ~5 min / ~0.1 m is
// the bar — in practice the full 2026 table agrees to mean 0.9 min,
// max 2.5 min (checked 21 Dec 2026).

// NZ local wall time → UTC instant, offset stated per case so DST
// transitions are explicit rather than assumed.
const nz = (y: number, mo: number, d: number, h: number, mi: number, offsetH: number) =>
  new Date(Date.UTC(y, mo - 1, d, h - offsetH, mi));
const nzdt = (y: number, mo: number, d: number, h: number, mi: number) => nz(y, mo, d, h, mi, 13);
const nzst = (y: number, mo: number, d: number, h: number, mi: number) => nz(y, mo, d, h, mi, 12);

function expectExtremaNear(
  start: Date, end: Date,
  expected: { time: Date; type: 'high' | 'low'; heightM: number }[],
) {
  const got = tideExtremaBetween(start, end, 'tauranga');
  expect(got).toHaveLength(expected.length);
  got.forEach((m, i) => {
    expect(m.type).toBe(expected[i].type);
    expect(Math.abs(m.time.getTime() - expected[i].time.getTime()) / 60_000).toBeLessThanOrEqual(5);
    expect(Math.abs(m.heightM - expected[i].heightM)).toBeLessThanOrEqual(0.1);
  });
}

describe('LINZ harmonic tide predictions', () => {
  it('matches LINZ for 21 Dec 2026 (the day the modelled tide was ~50 min early)', () => {
    expectExtremaNear(nzdt(2026, 12, 21, 0, 0), nzdt(2026, 12, 22, 0, 0), [
      { time: nzdt(2026, 12, 21, 4, 50), type: 'high', heightM: 1.7 },
      { time: nzdt(2026, 12, 21, 10, 52), type: 'low', heightM: 0.5 },
      { time: nzdt(2026, 12, 21, 17, 6), type: 'high', heightM: 1.8 },
      { time: nzdt(2026, 12, 21, 23, 26), type: 'low', heightM: 0.3 },
    ]);
  });

  it('matches LINZ across the week 21–27 Dec 2026', () => {
    const linz: [number, number, number, 'high' | 'low', number][] = [
      // day, hour, minute, type, height — LINZ 2026 CSV, NZDT
      [21, 4, 50, 'high', 1.7], [21, 10, 52, 'low', 0.5], [21, 17, 6, 'high', 1.8], [21, 23, 26, 'low', 0.3],
      [22, 5, 52, 'high', 1.8], [22, 11, 53, 'low', 0.5], [22, 18, 6, 'high', 1.8],
      [23, 0, 24, 'low', 0.3], [23, 6, 52, 'high', 1.9], [23, 12, 54, 'low', 0.4], [23, 19, 6, 'high', 1.9],
      [24, 1, 21, 'low', 0.2], [24, 7, 49, 'high', 1.9], [24, 13, 53, 'low', 0.3], [24, 20, 5, 'high', 1.9],
      [25, 2, 17, 'low', 0.1], [25, 8, 45, 'high', 2.0], [25, 14, 50, 'low', 0.3], [25, 21, 3, 'high', 2.0],
      [26, 3, 11, 'low', 0.1], [26, 9, 40, 'high', 2.1], [26, 15, 46, 'low', 0.2], [26, 21, 59, 'high', 2.0],
      [27, 4, 4, 'low', 0.1], [27, 10, 33, 'high', 2.1], [27, 16, 41, 'low', 0.2], [27, 22, 54, 'high', 2.0],
    ];
    expectExtremaNear(
      nzdt(2026, 12, 21, 0, 0), nzdt(2026, 12, 28, 0, 0),
      linz.map(([d, h, mi, type, heightM]) => ({ time: nzdt(2026, 12, d, h, mi), type, heightM })),
    );
  });

  it('matches LINZ at neap (17 Dec) and spring (26 Dec) ranges', () => {
    // Neap range ~1.1 m, spring range ~2.0 m in the LINZ table.
    expectExtremaNear(nzdt(2026, 12, 17, 0, 0), nzdt(2026, 12, 18, 0, 0), [
      { time: nzdt(2026, 12, 17, 1, 12), type: 'high', heightM: 1.6 },
      { time: nzdt(2026, 12, 17, 7, 14), type: 'low', heightM: 0.5 },
      { time: nzdt(2026, 12, 17, 13, 41), type: 'high', heightM: 1.8 },
      { time: nzdt(2026, 12, 17, 19, 52), type: 'low', heightM: 0.5 },
    ]);
    const spring = tideExtremaBetween(nzdt(2026, 12, 26, 0, 0), nzdt(2026, 12, 27, 0, 0), 'tauranga');
    const range = Math.max(...spring.map((m) => m.heightM)) - Math.min(...spring.map((m) => m.heightM));
    expect(range).toBeGreaterThan(1.9);
  });

  it('is DST-safe across both 2026 transitions', () => {
    // Clocks back 5 Apr 2026 (NZDT → NZST): LINZ local times that day
    // after the change are NZST.
    expectExtremaNear(nzst(2026, 4, 5, 0, 0), nzst(2026, 4, 6, 0, 0), [
      { time: nzst(2026, 4, 5, 3, 10), type: 'low', heightM: 0.5 },
      { time: nzst(2026, 4, 5, 9, 22), type: 'high', heightM: 1.9 },
      { time: nzst(2026, 4, 5, 15, 31), type: 'low', heightM: 0.4 },
      { time: nzst(2026, 4, 5, 21, 49), type: 'high', heightM: 1.9 },
    ]);
    // Clocks forward 27 Sep 2026 (NZST → NZDT at 2am): the 00:58 low
    // is NZST, the rest of the day NZDT.
    expectExtremaNear(nzst(2026, 9, 27, 0, 0), nzdt(2026, 9, 28, 0, 0), [
      { time: nzst(2026, 9, 27, 0, 58), type: 'low', heightM: 0.3 },
      { time: nzdt(2026, 9, 27, 8, 14), type: 'high', heightM: 1.8 },
      { time: nzdt(2026, 9, 27, 14, 14), type: 'low', heightM: 0.3 },
      { time: nzdt(2026, 9, 27, 20, 34), type: 'high', heightM: 1.9 },
    ]);
  });

  it('state: direction and fractional hours since turning points', () => {
    // 12:52 NZDT 21 Dec is ~2h after the 10:52 low — Sulphur Point's
    // ideal offset; the old modelled tide put this at ~12:07.
    const s = tideStateAt(nzdt(2026, 12, 21, 12, 52), undefined, 'tauranga');
    expect(s.tide).toBe('incoming');
    expect(s.hoursSinceLow).toBeGreaterThan(1.9);
    expect(s.hoursSinceLow).toBeLessThan(2.1);
    expect(s.hoursSinceHigh).toBeGreaterThan(7.9);
    expect(s.heightM).toBeGreaterThan(0.5);
    expect(s.heightM).toBeLessThan(1.8);

    const out = tideStateAt(nzdt(2026, 12, 21, 19, 6), undefined, 'tauranga'); // ~2h after 17:06 high
    expect(out.tide).toBe('outgoing');
    expect(out.hoursSinceHigh).toBeGreaterThan(1.9);
    expect(out.hoursSinceHigh).toBeLessThan(2.1);
  });

  it('height is continuous and bounded by chart-datum range', () => {
    let prev = tideHeightM(nzdt(2026, 12, 21, 0, 0), 'tauranga');
    for (let i = 1; i <= 24 * 12; i++) {
      const h = tideHeightM(new Date(nzdt(2026, 12, 21, 0, 0).getTime() + i * 5 * 60_000), 'tauranga');
      expect(h).toBeGreaterThan(-0.1); // LAT ≈ −0.03 m
      expect(h).toBeLessThan(2.25); // HAT ≈ 2.20 m
      expect(Math.abs(h - prev)).toBeLessThan(0.05); // no jumps in 5 min
      prev = h;
    }
  });

  it('empty or reversed windows yield no extrema', () => {
    const t = nzdt(2026, 12, 21, 12, 0);
    expect(tideExtremaBetween(t, t, 'tauranga')).toEqual([]);
    expect(tideExtremaBetween(new Date(t.getTime() + 3_600_000), t, 'tauranga')).toEqual([]);
  });
});

describe('Wellington station (LINZ 071)', () => {
  it('matches published 22 Dec 2026 predictions within minutes', () => {
    // LINZ daily prediction for Wellington, 22 Dec 2026 (NZDT):
    // high 03:16 1.7 m, low ~09:35 0.6 m, high 15:47 1.6 m,
    // low 21:51 0.6 m (heights to 0.1 m).
    const got = tideExtremaBetween(
      nzdt(2026, 12, 22, 0, 0), nzdt(2026, 12, 23, 0, 0), 'wellington');
    const expected = [
      { time: nzdt(2026, 12, 22, 3, 16), type: 'high', heightM: 1.7 },
      { time: nzdt(2026, 12, 22, 9, 35), type: 'low', heightM: 0.6 },
      { time: nzdt(2026, 12, 22, 15, 47), type: 'high', heightM: 1.6 },
      { time: nzdt(2026, 12, 22, 21, 51), type: 'low', heightM: 0.6 },
    ] as const;
    expect(got).toHaveLength(4);
    got.forEach((m, i) => {
      expect(m.type).toBe(expected[i].type);
      expect(Math.abs(m.time.getTime() - expected[i].time.getTime()) / 60_000)
        .toBeLessThanOrEqual(12);
      expect(Math.abs(m.heightM - expected[i].heightM)).toBeLessThanOrEqual(0.15);
    });
  });

  it('range is smaller than Tauranga', () => {
    const range = (station: 'tauranga' | 'wellington') => {
      const hs = Array.from({ length: 24 * 14 }, (_, i) =>
        tideHeightM(new Date(nzdt(2026, 12, 20, 0, 0).getTime() + i * 3_600_000), station));
      return Math.max(...hs) - Math.min(...hs);
    };
    expect(range('wellington')).toBeLessThan(range('tauranga'));
    expect(range('wellington')).toBeGreaterThan(0.8);
  });
});

describe('Auckland LINZ tide (station 070)', () => {
  it('matches LINZ Auckland standard-port predictions for 22–23 Dec 2026', () => {
    // LINZ daily predictions, Auckland (standard port), checked
    // 22 Dec 2026: 22 Dec low 12:11 0.9 m, high 18:26 3.1 m;
    // 23 Dec high 07:08 3.2 m. (An earlier version of this test
    // compared against Orewa secondary-port values with a loose
    // 25 min / 0.5 m tolerance, which would have hidden a real
    // constituent error; against the standard port the harmonic
    // model lands within ~1 min / 0.06 m.)
    const got = tideExtremaBetween(nzdt(2026, 12, 22, 9, 0), nzdt(2026, 12, 23, 9, 0), 'auckland');
    const expected = [
      { time: nzdt(2026, 12, 22, 12, 11), type: 'low' as const, heightM: 0.9 },
      { time: nzdt(2026, 12, 22, 18, 26), type: 'high' as const, heightM: 3.1 },
      { time: nzdt(2026, 12, 23, 7, 8), type: 'high' as const, heightM: 3.2 },
    ];
    // A low falls between the two highs; check the named extrema
    // in order rather than pinning the whole sequence.
    const named = [got[0], got[1], got[got.length - 1]];
    named.forEach((m, i) => {
      expect(m.type).toBe(expected[i].type);
      expect(Math.abs(m.time.getTime() - expected[i].time.getTime()) / 60_000).toBeLessThanOrEqual(5);
      expect(Math.abs(m.heightM - expected[i].heightM)).toBeLessThanOrEqual(0.15);
    });
  });

  it('spring range is ~2.9 m, far bigger than Wellington', () => {
    const week = tideExtremaBetween(nzdt(2026, 12, 21, 0, 0), nzdt(2026, 12, 28, 0, 0), 'auckland');
    const heights = week.map((m) => m.heightM);
    expect(Math.max(...heights)).toBeGreaterThan(3.0);
    expect(Math.min(...heights)).toBeLessThan(0.4);
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(2.7);
  });
});
