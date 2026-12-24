// Pure verdict selection for the Runs tab: which run/window the
// verdict line names, and which second window it offers. Extracted
// from Downwind.tsx (rendering stays there) so the selection rules
// can be unit-tested without rendering (verdict.test.ts).
import { HOUR_MS, dayKey, fmtDayLabel, fmtWindowRange, tomorrowKey } from './nztime';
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

// Day wording inside a sentence: "today" / "tomorrow" lowercase to
// match "Best today", further-out days keep their full label
// ("Wed, 23 Dec").
const dayWord = (d: Date): string => {
  const label = fmtDayLabel(d);
  return label === 'Today' || label === 'Tomorrow' ? label.toLowerCase() : label;
};

// Second-window label ("Also tomorrow"). "Second window" read as
// sequential — a window after the verdict's — when it is really
// the best alternative run that same day and can peak earlier
// (Steven, 22 Dec 2026). Naming the day in the label keeps it
// obvious, and the time after it stays a bare range. The day is
// the second window's own, so a different-day fallback would
// still label honestly ("Also Wed, 23 Dec").
export function secondWindowLabel(second: DayWindow): string {
  return `Also ${dayWord(second.scored.hour.time)}`;
}

export function secondWindowWhen(second: DayWindow): string {
  return fmtWindowRange(second.start.hour.time,
    new Date(second.end.hour.time.getTime() + HOUR_MS), second.scored.hour.time);
}

export interface VerdictPick {
  label: string;
  run: Run;
  score: number;
  when: string;
  hour: Hour;
}

// The verdict itself plus its second window. `shown` is every run
// on the board, used only for the fallback when the verdict day has
// no daylight window at all (data gap). The verdict is null when no
// upcoming daylight window exists anywhere: bestWindow drops its
// daylight rule when a run has no daylight left (its peak can be a
// night hour, e.g. 100 at 11pm when the forecast ends tonight), and
// naming that as "Best tomorrow" would break the daylight-only rule
// every other surface follows. Callers render no verdict
// (the summary omits the row) rather than a night pick.
export function pickVerdict(
  windows: DayWindow[], shown: RunBoard[], day: 'today' | 'tomorrow', now: number,
): { verdict: VerdictPick | null; second: DayWindow | undefined } {
  const best = windows[0];
  // Fallback: best upcoming daylight peak on another day, ranked by
  // rankScore like the verdict windows (hard-access −20 included).
  // A board's window peak is its best upcoming daylight hour
  // whenever one exists, so filtering peaks to upcoming daylight
  // keeps exactly the honest candidates.
  const fallback = best ? undefined : shown
    .filter((b) => b.window.peak.hour.isDay
      && b.window.peak.hour.time.getTime() + HOUR_MS > now)
    .sort((a, b) => rankScore(b.run, b.window.peak.score) - rankScore(a.run, a.window.peak.score)
      || b.window.peak.score - a.window.peak.score)[0];
  const v: VerdictPick | null = best
    ? { label: `Best ${day}`, run: best.run, score: best.scored.score,
        when: fmtWindowRange(best.start.hour.time, new Date(best.end.hour.time.getTime() + HOUR_MS), best.scored.hour.time),
        hour: best.scored.hour }
    : fallback
      ? { label: `Best ${dayWord(fallback.window.peak.hour.time)}`,
          run: fallback.run, score: fallback.window.peak.score,
          when: fmtWindowRange(fallback.window.start.hour.time, new Date(fallback.window.end.hour.time.getTime() + HOUR_MS), fallback.window.peak.hour.time),
          hour: fallback.window.peak.hour }
      : null;
  // Second window (mockup A): the best other run's window on
  // the same verdict day, so a missed first window still
  // leaves a plan. Only when it is a genuinely different
  // opportunity — different run, decent score, peak well
  // away from the verdict peak. Windows are daylight-only by
  // construction (bestDayWindow), and there is no second window
  // without a verdict.
  const second = v ? windows
    .find((w) => w.run.id !== v.run.id && w.scored.score >= 40
      && Math.abs(w.scored.hour.time.getTime() - v.hour.time.getTime()) > 2 * HOUR_MS)
    : undefined;
  return { verdict: v, second };
}
