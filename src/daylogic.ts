// Pure board/day logic for the downwind list: best windows, the
// today/tomorrow sort day, contextual sort scores and the verdict's
// day window. Extracted verbatim from Downwind.tsx so the day-boundary
// rules can be unit-tested without rendering (daylogic.test.ts);
// Downwind.tsx keeps the rendering and state that consume these.
import { HOUR_MS, dayKey, tomorrowKey } from './nztime';
import type { Run } from './runs';
import type { ScoredHour } from './scoring';

export interface Window { start: ScoredHour; end: ScoredHour; peak: ScoredHour }

export function bestWindow(hours: ScoredHour[], nowMs: number): Window {
  // Daylight hours only: a 2am "best window" helps nobody. Night stays
  // visible (dimmed) in the strip for context. Hours that have already
  // ended are excluded too: the board keeps up to an hour of past for
  // the strip/now marker, and a peak (or window start) in that hour
  // would make "Best upcoming" point at a window that's already over.
  const upcoming = (h: ScoredHour) => h.hour.time.getTime() + HOUR_MS > nowMs;
  const day = hours.filter((h) => h.hour.isDay && upcoming(h));
  const pool = day.length ? day : hours.filter(upcoming).length ? hours.filter(upcoming) : hours;
  const peak = pool.reduce((a, b) => (b.score > a.score ? b : a), pool[0]);
  const threshold = Math.max(40, peak.score - 15);
  const idx = hours.indexOf(peak);
  let s = idx, e = idx;
  while (s > 0 && hours[s - 1].score >= threshold && hours[s - 1].hour.isDay && upcoming(hours[s - 1])) s--;
  while (e < hours.length - 1 && hours[e + 1].score >= threshold && hours[e + 1].hour.isDay) e++;
  return { start: hours[s], end: hours[e], peak };
}

export interface RunBoard { run: Run; hours: ScoredHour[]; window: Window; now: ScoredHour }

export type SortMode = 'overall' | 'today' | 'next2h' | 'distance-asc' | 'distance-desc' | 'soonest';

// Which day the today/tomorrow sort is ranking by right now: today
// while any daylight hour remains, tomorrow after that. One helper
// for the option label and the pill label so they always agree.
export function sortDay(board: RunBoard[], now: number): 'today' | 'tomorrow' {
  if (!board.length) return 'today'; // pre-load: don't flash "Best tomorrow"
  const today = dayKey(new Date(now));
  return board.some((b) => b.hours.some((h) =>
    h.hour.isDay && h.hour.time.getTime() + HOUR_MS > now && dayKey(h.hour.time) === today))
    ? 'today' : 'tomorrow';
}

// The score a card is ranked and pilled by under the contextual sorts,
// or null when that context has no daylight (a night hour must not
// rank as a green "next 2h"). 'today' follows the verdict logic: best
// remaining daylight today, falling back to tomorrow's best daylight
// once today is done — so after sunset the list plans tomorrow
// instead of collapsing to overall peaks. One helper for both sort
// and pill so the two can never drift apart. Callers fall back to
// the best-window peak, labelled "best".
export function contextScore(b: RunBoard, sort: SortMode, now: number, day: 'today' | 'tomorrow' = 'today'): number | null {
  if (sort !== 'today' && sort !== 'next2h') return null;
  const daylight = b.hours.filter((h) => h.hour.isDay && h.hour.time.getTime() + HOUR_MS > now);
  // The day is decided once for the whole board (sortDay) and passed
  // in, so every card ranks by the same day even if one source point
  // has a data gap at the daylight boundary.
  const key = day === 'today' ? dayKey(new Date(now)) : tomorrowKey(now);
  const scores = (sort === 'next2h'
    ? daylight.filter((h) => h.hour.time.getTime() < now + 2 * HOUR_MS)
    : daylight.filter((h) => dayKey(h.hour.time) === key)
  ).map((h) => h.score);
  return scores.length ? Math.max(...scores) : null;
}

// A run's best daylight window on one NZ calendar day: peak hour plus
// the contiguous near-peak run around it, so the verdict can say
// "11am–1pm" not just "11am". Hours already ended don't count (the
// current hour does, until it ends). The verdict and its second
// window both rank by this on the sort's day (today while daylight
// remains, tomorrow after sunset — Steven, 20 Dec 2026), so the
// verdict, the second window and the default-sorted list all answer
// the same question; later peaks stay reachable via Best overall.
export interface DayWindow { run: Run; scored: ScoredHour; start: ScoredHour; end: ScoredHour }
export function bestDayWindow(b: RunBoard, key: string, now: number): DayWindow | null {
  let best: DayWindow | null = null;
  for (const h of b.hours) {
    if (!h.hour.isDay || h.hour.time.getTime() + HOUR_MS <= now) continue;
    if (dayKey(h.hour.time) !== key) continue;
    if (best && h.score <= best.scored.score) continue;
    const threshold = Math.max(40, h.score - 15);
    let i = b.hours.indexOf(h), j = i;
    const inWindow = (x: ScoredHour) => x.score >= threshold && x.hour.isDay
      && dayKey(x.hour.time) === key && x.hour.time.getTime() + HOUR_MS > now;
    while (i > 0 && inWindow(b.hours[i - 1])) i--;
    while (j < b.hours.length - 1 && inWindow(b.hours[j + 1])) j++;
    best = { run: b.run, scored: h, start: b.hours[i], end: b.hours[j] };
  }
  return best;
}
