// Pure verdict selection for the Runs tab: which run/window the
// verdict line names, and which second window it offers. Extracted
// from Downwind.tsx (rendering stays there) so the selection rules
// can be unit-tested without rendering (verdict.test.ts).
import { HOUR_MS, dayKey, fmtDayLabel, fmtHour, tomorrowKey } from './nztime';
import { bestDayWindow, rankScore, type DayWindow, type RunBoard } from './daylogic';
import type { Run } from './runs';
import type { Hour } from './weather';

// Score pill wording, shared by cards, tooltip and map popup so the
// same score never reads differently on different surfaces.
export const verdictWord = (score: number) => (score >= 70 ? 'On' : score >= 40 ? 'Marginal' : 'Off');

// Verdict day windows, ranked like the default sort: today while
// daylight remains, tomorrow after sunset — not best upcoming
// overall, which could jump to Wednesday while the list below
// ranks tomorrow. One entry per shown run, best first; the verdict
// is the head, the second window the best other run's entry.
export function rankVerdictWindows(
  shown: RunBoard[], day: 'today' | 'tomorrow', now: number,
): DayWindow[] {
  const key = day === 'today' ? dayKey(new Date(now)) : tomorrowKey(now);
  return shown
    .map((b) => bestDayWindow(b, key, now))
    // Ranked by rankScore, so the verdict (and second window, picked
    // from this order) doesn't recommend an inconvenient-access run
    // unless it is 20+ points better than the convenient option.
    // The score the verdict reports stays the actual score.
    .filter((w): w is DayWindow => w !== null)
    .sort((a, b) => rankScore(b.run, b.scored.score) - rankScore(a.run, a.scored.score)
      || b.scored.score - a.scored.score);
}

export interface VerdictPick {
  label: string;
  run: Run;
  score: number;
  when: string;
  hour: Hour;
}

// The verdict itself plus its second window. `top` is the best
// upcoming run overall, used only as the fallback when the verdict
// day has no daylight window at all (data gap).
export function pickVerdict(
  windows: DayWindow[], top: RunBoard, day: 'today' | 'tomorrow',
): { verdict: VerdictPick; second: DayWindow | undefined } {
  const best = windows[0];
  const v: VerdictPick = best
    ? { label: `Best ${day}`, run: best.run, score: best.scored.score,
        when: `${fmtHour(best.start.hour.time)}–${fmtHour(new Date(best.end.hour.time.getTime() + HOUR_MS))}`,
        hour: best.scored.hour }
    // No daylight window on the verdict day (data gap): fall
    // back to the best upcoming peak rather than no verdict.
    : { label: `Best ${['today', 'tomorrow'].includes(fmtDayLabel(top.window.peak.hour.time).toLowerCase()) ? fmtDayLabel(top.window.peak.hour.time).toLowerCase() : fmtDayLabel(top.window.peak.hour.time)}`,
        run: top.run, score: top.window.peak.score,
        when: `${fmtHour(top.window.start.hour.time)}–${fmtHour(new Date(top.window.end.hour.time.getTime() + HOUR_MS))}`,
        hour: top.window.peak.hour };
  // Second window (mockup A): the best other run's window on
  // the same verdict day, so a missed first window still
  // leaves a plan. Only when it is a genuinely different
  // opportunity — different run, decent score, peak well
  // away from the verdict peak.
  const second = windows
    .find((w) => w.run.id !== v.run.id && w.scored.score >= 40
      && Math.abs(w.scored.hour.time.getTime() - v.hour.time.getTime()) > 2 * HOUR_MS);
  return { verdict: v, second };
}
