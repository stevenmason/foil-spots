// Shared spot-board logic for surf + pump: which day the list ranks
// by, list order, pill score/label, and window ranges. One helper
// for the discipline pages and the Best today summary so the list,
// the verdict and the summary row can never name different spots or
// quote different scores for the same question (the tie case is the
// common one on calm pump days: every spot scores the same today).
import { HOUR_MS, dayKey, fmtWindowRange, tomorrowKey } from './nztime';
import type { Hour } from './weather';

export interface SpotScored { hour: Hour; score: number }

export interface SpotBoardEntry<B, T extends SpotScored> {
  board: B;
  // Best upcoming daylight hour overall (the card's "Best window").
  best: T | null;
  // Best daylight hour on the verdict day, null in a data gap.
  dayPeak: T | null;
  // What the card pill shows: the verdict day's score labelled
  // today/tomorrow, falling back to best overall labelled "best"
  // only when the verdict day has no daylight for this spot.
  pillScore: number | null;
  pillLabel: 'today' | 'tomorrow' | 'best';
}

// Contiguous near-peak window around a peak hour ("11am–1pm"), same
// threshold and daylight/same-day rules as daylogic's bestDayWindow,
// so surf/pump quote a window like downwind's instead of a bare peak
// hour. Extracted from best-summary.ts, where it first lived.
export function windowText<T extends SpotScored>(hours: T[], peak: T, now: number): string {
  const threshold = Math.max(40, peak.score - 15);
  const key = dayKey(peak.hour.time);
  const inWindow = (x: T) => x.score >= threshold && x.hour.isDay
    && dayKey(x.hour.time) === key && x.hour.time.getTime() + HOUR_MS > now;
  let i = hours.indexOf(peak), j = i;
  while (i > 0 && inWindow(hours[i - 1])) i--;
  while (j < hours.length - 1 && inWindow(hours[j + 1])) j++;
  return fmtWindowRange(hours[i].hour.time, new Date(hours[j].hour.time.getTime() + HOUR_MS), peak.hour.time);
}

// Earliest best daylight hour not yet ended, optionally on one NZ
// calendar day. Strict > keeps the earliest hour on ties, matching
// the pages' stable sorts.
function peakOf<T extends SpotScored>(hours: T[], now: number, key?: string): T | null {
  let best: T | null = null;
  for (const h of hours) {
    if (!h.hour.isDay || h.hour.time.getTime() + HOUR_MS <= now) continue;
    if (key && dayKey(h.hour.time) !== key) continue;
    if (!best || h.score > best.score) best = h;
  }
  return best;
}

// Which day the list/verdict ranks by: today while any daylight
// remains, tomorrow after sunset, null when neither day has
// daylight left (data gap — callers fall back to best overall).
export function spotVerdictDay<T extends SpotScored>(
  boards: { hours: T[] }[], now: number,
): 'today' | 'tomorrow' | null {
  const today = dayKey(new Date(now));
  const tomorrow = tomorrowKey(now);
  let hasTomorrow = false;
  for (const b of boards) {
    for (const h of b.hours) {
      if (!h.hour.isDay || h.hour.time.getTime() + HOUR_MS <= now) continue;
      const key = dayKey(h.hour.time);
      if (key === today) return 'today';
      if (key === tomorrow) hasTomorrow = true;
    }
  }
  return hasTomorrow ? 'tomorrow' : null;
}

// Order spot boards for the list: by the verdict day's peak, so the
// head of the list is the verdict pick and the pill (same score,
// labelled today/tomorrow) explains the order. Ties go to the spot
// with the better best-overall peak, then spot order — the same
// break the Best today summary uses (it orders through here too,
// with its board-wide day forced), so summary, verdict and list
// always agree. Spots with no daylight on the verdict day sink
// below those with, ordered by best overall among themselves.
export function orderSpotBoards<B, T extends SpotScored>(
  boards: { board: B; hours: T[] }[],
  now: number,
  forcedDay?: 'today' | 'tomorrow',
): { day: 'today' | 'tomorrow' | null; entries: SpotBoardEntry<B, T>[] } {
  const day = forcedDay ?? spotVerdictDay(boards, now);
  const key = day === 'today' ? dayKey(new Date(now))
    : day === 'tomorrow' ? tomorrowKey(now) : null;
  const entries = boards.map(({ board, hours }, index) => {
    const best = peakOf(hours, now);
    const dayPeak = key ? peakOf(hours, now, key) : null;
    const entry: SpotBoardEntry<B, T> = {
      board,
      best,
      dayPeak,
      pillScore: dayPeak?.score ?? best?.score ?? null,
      pillLabel: dayPeak && day ? day : 'best',
    };
    return { entry, index };
  });
  entries.sort((a, b) => {
    const da = a.entry.dayPeak?.score, db = b.entry.dayPeak?.score;
    if (da === undefined || db === undefined) {
      if (da !== db) return da === undefined ? 1 : -1;
    } else if (da !== db) return db - da;
    return (b.entry.best?.score ?? -1) - (a.entry.best?.score ?? -1)
      || a.index - b.index;
  });
  return { day, entries: entries.map(({ entry }) => entry) };
}
