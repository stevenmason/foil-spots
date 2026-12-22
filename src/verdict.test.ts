import { afterEach, describe, expect, it, vi } from 'vitest';
import { pickVerdict, rankVerdictWindows, secondWindowLabel, secondWindowWhen, verdictWord } from './verdict';
import type { RunBoard } from './daylogic';
import { RUNS } from './runs';
import { makeScored, nzTime } from './test-helpers';

// nzTime(0, h) is h:00 NZ on 20 Dec 2026; "now" in these tests is
// 9am that day unless stated. fmtDayLabel reads the real clock, so
// pin it for the fallback-label cases.
const now = nzTime(0, 9).getTime();

const board = (runIdx: number, hours: ReturnType<typeof makeScored>[]): RunBoard => ({
  run: RUNS[runIdx],
  hours,
  window: { start: hours[0], end: hours[0], peak: hours[0] },
  now: hours[0],
});

afterEach(() => { vi.useRealTimers(); });

describe('verdictWord', () => {
  it('bands scores at 70/40', () => {
    expect(verdictWord(100)).toBe('On');
    expect(verdictWord(70)).toBe('On');
    expect(verdictWord(69)).toBe('Marginal');
    expect(verdictWord(40)).toBe('Marginal');
    expect(verdictWord(39)).toBe('Off');
    expect(verdictWord(0)).toBe('Off');
  });
});

describe('rankVerdictWindows', () => {
  it('ranks each shown run by its best remaining daylight window today', () => {
    const a = board(0, [makeScored(nzTime(0, 8), 99), makeScored(nzTime(0, 11), 80), makeScored(nzTime(1, 11), 95)]);
    const b = board(1, [makeScored(nzTime(0, 14), 85), makeScored(nzTime(0, 22), 99, false)]);
    const ranked = rankVerdictWindows([a, b], 'today', now);
    // Ended (8am) and night hours never count; tomorrow's 95 neither.
    expect(ranked.map((w) => [w.run.id, w.scored.score])).toEqual([
      [RUNS[1].id, 85],
      [RUNS[0].id, 80],
    ]);
  });

  it('ranks tomorrow after sunset, dropping runs with no window that day', () => {
    const a = board(0, [makeScored(nzTime(0, 11), 90), makeScored(nzTime(1, 11), 70)]);
    const b = board(1, [makeScored(nzTime(0, 11), 95)]); // nothing tomorrow
    const ranked = rankVerdictWindows([a, b], 'tomorrow', now);
    expect(ranked.map((w) => [w.run.id, w.scored.score])).toEqual([[RUNS[0].id, 70]]);
  });
});

describe('pickVerdict', () => {
  it('names the head window and a genuinely different second window', () => {
    const a = board(0, [makeScored(nzTime(0, 11), 90)]);
    const b = board(1, [makeScored(nzTime(0, 16), 75)]);
    const { verdict, second } = pickVerdict(rankVerdictWindows([a, b], 'today', now), [a, b], 'today', now);
    expect(verdict!.label).toBe('Best today');
    expect(verdict!.run.id).toBe(RUNS[0].id);
    expect(verdict!.score).toBe(90);
    expect(verdict!.when).toBe('11am–12pm');
    expect(second?.run.id).toBe(RUNS[1].id);
    expect(second?.scored.score).toBe(75);
  });

  it('second window must be another run, decent, and >2h from the verdict peak', () => {
    const a = board(0, [makeScored(nzTime(0, 11), 90)]);
    // 1pm is exactly 2h after the 11am peak: not well away, no second.
    const close = board(1, [makeScored(nzTime(0, 13), 80)]);
    expect(pickVerdict(rankVerdictWindows([a, close], 'today', now), [a, close], 'today', now).second).toBeUndefined();
    // Below 40 is not a plan worth offering.
    const weak = board(1, [makeScored(nzTime(0, 16), 39)]);
    expect(pickVerdict(rankVerdictWindows([a, weak], 'today', now), [a, weak], 'today', now).second).toBeUndefined();
    // The verdict run itself never doubles as its own second window.
    const solo = rankVerdictWindows([a], 'today', now);
    expect(pickVerdict(solo, [a], 'today', now).second).toBeUndefined();
  });

  it('second window is labelled "Also <day>" with a bare time range', () => {
    // Steven, 22 Dec 2026: "Second window" read as a window after
    // the verdict's, when it is the best alternative that same day
    // and can peak earlier — "Also tomorrow: … · 2pm–3pm".
    vi.useFakeTimers();
    vi.setSystemTime(nzTime(0, 9));
    const a = board(0, [makeScored(nzTime(1, 18), 76)]);
    const b = board(1, [makeScored(nzTime(1, 14), 42)]);
    const { verdict, second } = pickVerdict(
      rankVerdictWindows([a, b], 'tomorrow', now), [a, b], 'tomorrow', now);
    expect(verdict!.label).toBe('Best tomorrow');
    expect(secondWindowLabel(second!)).toBe('Also tomorrow');
    expect(secondWindowWhen(second!)).toBe('2pm–3pm');
    // Same-day verdict: "Also today".
    const todaySecond = pickVerdict(
      rankVerdictWindows(
        [board(0, [makeScored(nzTime(0, 11), 90)]), board(1, [makeScored(nzTime(0, 16), 75)])],
        'today', now),
      [a, b], 'today', now).second!;
    expect(secondWindowLabel(todaySecond)).toBe('Also today');
    expect(secondWindowWhen(todaySecond)).toBe('4pm–5pm');
    // A different-day second window labels its own day, full form
    // when further out than tomorrow.
    const later = rankVerdictWindows(
      [board(1, [makeScored(nzTime(3, 14), 42)])], 'tomorrow', nzTime(2, 9).getTime())[0];
    expect(secondWindowLabel(later)).toBe('Also Wed, 23 Dec');
    expect(secondWindowWhen(later)).toBe('2pm–3pm');
  });

  it('labels tomorrow after sunset', () => {
    const a = board(0, [makeScored(nzTime(1, 11), 88)]);
    const { verdict } = pickVerdict(rankVerdictWindows([a], 'tomorrow', now), [a], 'tomorrow', now);
    expect(verdict!.label).toBe('Best tomorrow');
    expect(verdict!.when).toBe('11am–12pm');
  });

  it('falls back to the best upcoming peak when the verdict day has no window', () => {
    vi.useFakeTimers();
    vi.setSystemTime(nzTime(0, 9));
    // Peak is tomorrow: label lowercases "Tomorrow" to match "Best today".
    const top = board(0, [makeScored(nzTime(1, 11), 88)]);
    const { verdict, second } = pickVerdict([], [top], 'today', now);
    expect(verdict!.label).toBe('Best tomorrow');
    expect(verdict!.run.id).toBe(RUNS[0].id);
    expect(verdict!.score).toBe(88);
    expect(verdict!.when).toBe('11am–12pm');
    expect(second).toBeUndefined();
    // Peak further out keeps its full day label.
    const later = board(0, [makeScored(nzTime(3, 11), 88)]);
    expect(pickVerdict([], [later], 'today', now).verdict!.label).toBe('Best Wed, 23 Dec');
  });

  it('never falls back to a night hour: no daylight left means no verdict', () => {
    // Data gap ending tonight: bestWindow's peak is 11pm at 100.
    // The verdict must be null (and no second window), not
    // "Best tomorrow: …, 100 · 11pm–12am".
    const night = board(0, [makeScored(nzTime(0, 23), 100, false)]);
    const at21 = nzTime(0, 21).getTime();
    const windows = rankVerdictWindows([night], 'tomorrow', at21);
    expect(windows).toEqual([]);
    const { verdict, second } = pickVerdict(windows, [night], 'tomorrow', at21);
    expect(verdict).toBeNull();
    expect(second).toBeUndefined();
    // A past daylight peak is not a fallback either.
    const past = board(0, [makeScored(nzTime(0, 8), 99)]);
    expect(pickVerdict([], [past], 'today', now).verdict).toBeNull();
  });

  it('fallback skips a night-peaked run for another run\'s daylight window', () => {
    vi.useFakeTimers();
    vi.setSystemTime(nzTime(0, 21));
    const at21 = nzTime(0, 21).getTime();
    // Harbour source ended tonight (night peak 100); a coast run
    // still has daylight on day +2 at 80. The fallback names the
    // daylight run, not the higher night peak.
    const night = board(0, [makeScored(nzTime(0, 23), 100, false)]);
    const daylight = board(1, [makeScored(nzTime(2, 11), 80)]);
    const { verdict, second } = pickVerdict([], [night, daylight], 'tomorrow', at21);
    expect(verdict!.run.id).toBe(RUNS[1].id);
    expect(verdict!.score).toBe(80);
    expect(verdict!.label).toBe('Best Tue, 22 Dec');
    expect(verdict!.when).toBe('11am–12pm');
    expect(second).toBeUndefined();
  });

  it('second window never comes from a night hour', () => {
    const a = board(0, [makeScored(nzTime(0, 11), 90)]);
    const night = board(1, [makeScored(nzTime(0, 23), 100, false)]);
    const { verdict, second } = pickVerdict(
      rankVerdictWindows([a, night], 'today', now), [a, night], 'today', now);
    expect(verdict!.score).toBe(90);
    expect(second).toBeUndefined();
  });
});

describe('inconvenient-access verdict penalty', () => {
  // Steven, 21 Dec 2026: the verdict shouldn't recommend an
  // inconvenient-access run unless it is 20+ points better.
  const jettyIdx = RUNS.findIndex((r) => r.id === 'maketu-jetty');

  it('verdict picks the convenient run unless the inconvenient one is 20+ higher', () => {
    const convenient = board(0, [makeScored(nzTime(0, 11), 75)]);
    const jetty90 = board(jettyIdx, [makeScored(nzTime(0, 11), 90)]);
    const pick = pickVerdict(rankVerdictWindows([jetty90, convenient], 'today', now), [jetty90, convenient], 'today', now);
    expect(pick.verdict!.run.id).toBe(RUNS[0].id);
    expect(pick.verdict!.score).toBe(75); // actual score, penalty is ranking-only

    const convenient69 = board(0, [makeScored(nzTime(0, 11), 69)]);
    const pick2 = pickVerdict(rankVerdictWindows([convenient69, jetty90], 'today', now), [convenient69, jetty90], 'today', now);
    expect(pick2.verdict!.run.id).toBe('maketu-jetty');
    expect(pick2.verdict!.score).toBe(90);
  });

  it('second window follows the penalised order too', () => {
    const convenient = board(0, [makeScored(nzTime(0, 11), 95)]);
    const jetty = board(jettyIdx, [makeScored(nzTime(0, 16), 90)]);
    const other = board(1, [makeScored(nzTime(0, 16), 75)]);
    const { verdict, second } = pickVerdict(
      rankVerdictWindows([jetty, other, convenient], 'today', now), [jetty, other, convenient], 'today', now);
    expect(verdict!.run.id).toBe(RUNS[0].id);
    // Jetty 90 ranks as 70, so the convenient 75 is the second window.
    expect(second?.run.id).toBe(RUNS[1].id);
  });

  it('daylight fallback follows the penalised order too', () => {
    const convenient = board(0, [makeScored(nzTime(2, 11), 75)]);
    const jetty = board(jettyIdx, [makeScored(nzTime(2, 11), 90)]);
    const { verdict } = pickVerdict([], [jetty, convenient], 'tomorrow', now);
    expect(verdict!.run.id).toBe(RUNS[0].id);
    expect(verdict!.score).toBe(75);
  });
});
