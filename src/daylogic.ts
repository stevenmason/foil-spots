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

// 'today' is the dynamic default (Best today, flipping to Best
// tomorrow after sunset); 'tomorrow' is the explicit Best tomorrow
// offered alongside it while today still has daylight (Steven,
// 24 Dec 2026, replacing Soonest best window). After sunset the
// two are the same question, so the UI shows only one option.
export type SortMode = 'overall' | 'today' | 'tomorrow' | 'next2h' | 'distance-asc' | 'distance-desc';

// Inconvenient-access runs (Matakana Island Jetty, Pink Buoy,
// Te Puna → Pilot Bay, Entrance DW — Steven, 21 Dec 2026) rank as
// if 20 points lower: they only sit above a convenient run when
// their actual score is 20+ higher. Ranking only — pills, cards,
// strips and popups keep showing the actual score, so this is
// applied in comparators, never in contextScore (which also feeds
// the pill) or the scores themselves.
export const INCONVENIENT_PENALTY = 20;
export const rankScore = (run: Run, score: number) =>
  score - (run.inconvenient ? INCONVENIENT_PENALTY : 0);

// Sorts whose list order is the penalised score. The distance
// sorts keep their distance primary key (the
// penalty is only their tie-break), so UI wording must not claim
// "ranked −20" for the list order there.
export const isScoreSort = (sort: SortMode) =>
  sort === 'today' || sort === 'tomorrow' || sort === 'overall' || sort === 'next2h';

// The legible marker for the demotion, so a 99 pill sitting below a
// 96 (or a verdict naming the 96) explains itself instead of reading
// as a contradiction. `ranked` is true only where the penalty
// actually decides the order being looked at: the score sorts, and
// the verdict/second window (always rankScore-ordered). Elsewhere
// just "hard access" — true in every sort, claims nothing about
// this list's order.
export function accessNote(run: Run, ranked: boolean, score?: number): string | null {
  if (!run.inconvenient) return null;
  if (!ranked) return 'hard access';
  // Show the ranked value itself ("80 · hard access · ranked 60"),
  // not just the −20: a pill sequence 60, 80 otherwise still reads
  // as broken sorting to anyone who doesn't do the arithmetic.
  return score === undefined
    ? `hard access · ranked −${INCONVENIENT_PENALTY}`
    : `hard access · ranked ${rankScore(run, score)}`;
}

// Best-window-peak ranking with the access penalty. Exact rank ties
// (an inconvenient run precisely 20 higher) fall back to the actual
// peak, so "20+ higher" includes exactly 20.
export const byRankPeak = (a: RunBoard, b: RunBoard) =>
  rankScore(b.run, b.window.peak.score) - rankScore(a.run, a.window.peak.score)
  || b.window.peak.score - a.window.peak.score;

// Stated distances can be ranges ("12–13"); use the midpoint for both
// the distance sorts and the estimated completion time so they agree.
export function distanceKmValue(run: Run): number | null {
  const parts = run.distanceKm?.match(/[\d.]+/g)?.map(Number) ?? [];
  return parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : null;
}

// The Runs list order for a sort mode. Every score-based sort
// (Best today, Best tomorrow, Best overall, Best next 2 hours)
// ranks by rankScore so the access penalty is consistent wherever
// the list is answering "where should I go?"; distance sorts stay
// by distance, with the penalised peak
// only as their tie-break. `day` is sortDay's board-wide decision.
export function sortBoards(boards: RunBoard[], sort: SortMode, now: number, day: 'today' | 'tomorrow'): RunBoard[] {
  const byContext = (a: RunBoard, b: RunBoard) => {
    const sa = contextScore(a, sort, now, day);
    const sb = contextScore(b, sort, now, day);
    // Contexts with no daylight left sink, ties fall back to the
    // best-window peak, so the order stays meaningful after sunset
    // instead of collapsing to board order under a persisted sort.
    if (sa === null || sb === null) return sa === sb ? byRankPeak(a, b) : sa === null ? 1 : -1;
    return rankScore(b.run, sb) - rankScore(a.run, sa) || byRankPeak(a, b);
  };
  const sorted = [...boards];
  switch (sort) {
    case 'today':
    case 'tomorrow':
    case 'next2h': sorted.sort(byContext); break;
    case 'distance-asc':
    case 'distance-desc': sorted.sort((a, b) => {
      const da = distanceKmValue(a.run);
      const db = distanceKmValue(b.run);
      // No stated distance sorts last in both directions — unknown
      // shouldn't top either list. Equal distances rank by peak.
      if (da === null || db === null) return da === db ? byRankPeak(a, b) : da === null ? 1 : -1;
      return (sort === 'distance-asc' ? da - db : db - da) || byRankPeak(a, b);
    }); break;
    default: sorted.sort(byRankPeak);
  }
  return sorted;
}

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
  if (sort !== 'today' && sort !== 'tomorrow' && sort !== 'next2h') return null;
  const daylight = b.hours.filter((h) => h.hour.isDay && h.hour.time.getTime() + HOUR_MS > now);
  // The day is decided once for the whole board (sortDay) and passed
  // in, so every card ranks by the same day even if one source point
  // has a data gap at the daylight boundary. Explicit Best tomorrow
  // always means tomorrow, whatever the board day is; after sunset
  // it coincides with the dynamic 'today' sort, which is why the
  // dropdown then offers only one of them.
  const key = sort === 'tomorrow' || day === 'tomorrow'
    ? tomorrowKey(now) : dayKey(new Date(now));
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
