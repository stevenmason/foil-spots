// Best-options summary for the Tauranga discipline chooser: one pick
// per discipline, chosen exactly as each discipline page's verdict
// chooses it (best remaining daylight today, tomorrow after sunset,
// hard-access ranking for downwind) so the summary can never
// disagree with the page it links to. Pure selection + wording;
// BestSummary.tsx renders it.
import { RUNS } from './runs';
import { scoreRun } from './scoring';
import {
  accessNote, bestWindow, byRankPeak, sortDay, type RunBoard,
} from './daylogic';
import { pickVerdict, rankVerdictWindows } from './verdict';
import { SPOTS, scoreSpot, spotSlug } from './pump-scoring';
import { SURF_SPOTS } from './surf-spots';
import { scoreSurfSpot, type SurfScoredHour } from './surf-scoring';
import { compass, ft, periodText, tideKnown } from './conditions';
import { HOUR_MS, dayFmt, dayKey, fmtHour, tomorrowKey } from './nztime';
import type { Hour } from './weather';

export interface ForecastData { harbour: Hour[]; coast: Hour[] }

export interface BestEntry {
  discipline: string;
  name: string;
  score: number;
  // Best window on the summary day ("11am–1pm"); a fallback pick from
  // another day (data gap) carries its day label ("Tomorrow 11am–1pm")
  // so it never reads as today's under a "Best today" heading.
  when: string;
  conditions: string;
  // Hard-access marker when the downwind pick is an inconvenient run,
  // matching the verdict line's wording.
  note: string | null;
  href: string;
}

export interface BestSummaryData {
  day: 'today' | 'tomorrow';
  entries: BestEntry[];
}

interface Scored { hour: Hour; score: number }

// "Today" / "Tomorrow" / "Mon, 21 Dec" relative to the summary's
// `now`, not the wall clock (fmtDayLabel reads Date.now(), which
// would mislabel fallback picks in tests and near midnight).
function dayLabel(time: Date, now: number): string {
  const key = dayKey(time);
  if (key === dayKey(new Date(now))) return 'Today';
  if (key === tomorrowKey(now)) return 'Tomorrow';
  return dayFmt.format(time);
}

// Contiguous near-peak window around a peak hour, same threshold and
// daylight/same-day rules as daylogic's bestDayWindow, so pump/surf
// rows quote a window like downwind's instead of a bare peak hour.
function windowText<T extends Scored>(hours: T[], peak: T, now: number): string {
  const threshold = Math.max(40, peak.score - 15);
  const key = dayKey(peak.hour.time);
  const inWindow = (x: T) => x.score >= threshold && x.hour.isDay
    && dayKey(x.hour.time) === key && x.hour.time.getTime() + HOUR_MS > now;
  let i = hours.indexOf(peak), j = i;
  while (i > 0 && inWindow(hours[i - 1])) i--;
  while (j < hours.length - 1 && inWindow(hours[j + 1])) j++;
  return `${fmtHour(hours[i].hour.time)}–${fmtHour(new Date(hours[j].hour.time.getTime() + HOUR_MS))}`;
}

// A spot board's pick: best daylight hour on the summary day, else
// best upcoming daylight (the discipline verdicts' fallback chain).
// Ties must break the way the discipline pages break them, or the
// summary names one spot and the page it links to another: the
// pages sort their board by best upcoming daylight overall first,
// then stable-sort by the verdict day's peak, so a tie on the day
// goes to the spot with the better overall peak (then spot order).
// Calm pump days tie every spot at the same score, so this is the
// common case, not a corner case. Within a spot, ties keep the
// earliest hour, matching the pages' stable sorts.
function pickSpot<T extends Scored>(
  boards: { hours: T[] }[], dayKeyWanted: string, now: number,
): { boardIndex: number; peak: T; onDay: boolean } | null {
  const peakOf = (hours: T[], onDayOnly: boolean): T | null => {
    let best: T | null = null;
    for (const h of hours) {
      if (!h.hour.isDay || h.hour.time.getTime() + HOUR_MS <= now) continue;
      if (onDayOnly && dayKey(h.hour.time) !== dayKeyWanted) continue;
      if (!best || h.score > best.score) best = h;
    }
    return best;
  };
  const overall = boards.map((b) => peakOf(b.hours, false)?.score ?? -1);
  for (const onDay of [true, false]) {
    let pick: { boardIndex: number; peak: T; onDay: boolean } | null = null;
    boards.forEach((b, boardIndex) => {
      const peak = peakOf(b.hours, onDay);
      if (peak && (!pick || peak.score > pick.peak.score
        || (peak.score === pick.peak.score && overall[boardIndex] > overall[pick.boardIndex]))) {
        pick = { boardIndex, peak, onDay };
      }
    });
    if (pick) return pick;
  }
  return null;
}

export function bestSummary(data: ForecastData, now: number): BestSummaryData {
  // Downwind board built the same way Downwind.tsx builds it (72 h
  // window from an hour ago), so sortDay / verdict windows agree.
  const board: RunBoard[] = RUNS.flatMap((run) => {
    const src = run.area === 'coast' ? data.coast : data.harbour;
    const hours = src
      .filter((h) => h.time.getTime() >= now - HOUR_MS && h.time.getTime() < now + 72 * HOUR_MS)
      .map((h) => scoreRun(run, h));
    const nowHour = hours.reduce((a, b) =>
      Math.abs(b.hour.time.getTime() - now) < Math.abs(a.hour.time.getTime() - now) ? b : a, hours[0]);
    return hours.length ? [{ run, hours, window: bestWindow(hours, now), now: nowHour }] : [];
  }).sort(byRankPeak);

  // One day decision for the whole summary (today while daylight
  // remains, tomorrow after sunset), like the verdict/sort logic.
  const day = board.length ? sortDay(board, now) : 'today';
  const wantedKey = day === 'today' ? dayKey(new Date(now)) : tomorrowKey(now);
  const entries: BestEntry[] = [];

  // Downwind: the Runs verdict itself (rankVerdictWindows applies
  // the hard-access −20 ranking; the score shown stays actual).
  const top = board[0];
  if (top) {
    const windows = rankVerdictWindows(board, day, now);
    const { verdict: v } = pickVerdict(windows, top, day);
    // Data-gap fallback: pickVerdict falls back to the best upcoming
    // peak even when that peak is a night hour (bestWindow's pool
    // drops the daylight rule when no daylight remains in the
    // forecast). A green 100 at 11pm under a "Best tomorrow" heading
    // breaks the daylight-only rule every other row follows, so
    // only keep a fallback pick that is upcoming daylight on
    // another day (its row carries that day's label). With no such
    // pick the row is omitted, like surf/pump rows with no daylight.
    const honestPick = windows.length > 0
      || (v.hour.isDay && v.hour.time.getTime() + HOUR_MS > now);
    if (honestPick) entries.push({
      discipline: 'Downwind',
      name: v.run.name,
      score: v.score,
      when: windows.length ? v.when : `${dayLabel(v.hour.time, now)} ${v.when}`,
      conditions: `${Math.round(v.hour.windKn)} kn ${compass(v.hour.windDir)}`
        + (v.hour.gustKn - v.hour.windKn >= 8 ? ` · gusts ${Math.round(v.hour.gustKn)} kn` : '')
        + (tideKnown(v.hour) ? ` · ${v.hour.tide} tide` : ''),
      note: accessNote(v.run, true),
      href: `/tauranga/downwind?run=${v.run.id}`,
    });
  }

  // Surf: coast series, same scoring/verdict chain as Surf.tsx.
  const surfBoards = SURF_SPOTS.map((spot) => ({
    spot,
    hours: data.coast
      .filter((h) => h.time.getTime() + HOUR_MS > now)
      .map((h) => scoreSurfSpot(spot, h)),
  }));
  const surfPick = pickSpot<SurfScoredHour>(surfBoards, wantedKey, now);
  if (surfPick) {
    const { spot, hours } = surfBoards[surfPick.boardIndex];
    const s = surfPick.peak;
    entries.push({
      discipline: 'Surf foil (beta)',
      name: spot.name,
      score: s.score,
      when: (surfPick.onDay ? '' : `${dayLabel(s.hour.time, now)} `) + windowText(hours, s, now),
      conditions: `${ft(s.effectiveSwellM)} swell`
        + (s.dominant ? ` ${compass(s.dominant.dir)}${periodText(s.dominant.periodS)}` : '')
        + ` · ${Math.round(s.hour.windKn)} kn ${compass(s.hour.windDir)} (${s.windClass})`
        + (tideKnown(s.hour) ? ` · tide ${s.hour.tide}` : ''),
      note: null,
      href: `/tauranga/surf-foil?spot=${spot.id}`,
    });
  }

  // Pump: harbour series, same scoring/verdict chain as Pump.tsx.
  const pumpBoards = SPOTS.map((spot) => ({
    spot,
    hours: data.harbour
      .filter((h) => h.time.getTime() + HOUR_MS > now)
      .map((h) => ({ hour: h, score: scoreSpot(spot, h) })),
  }));
  const pumpPick = pickSpot(pumpBoards, wantedKey, now);
  if (pumpPick) {
    const { spot, hours } = pumpBoards[pumpPick.boardIndex];
    const p = pumpPick.peak;
    entries.push({
      discipline: 'Dock start / pump foil',
      name: spot.name,
      score: p.score,
      when: (pumpPick.onDay ? '' : `${dayLabel(p.hour.time, now)} `) + windowText(hours, p, now),
      conditions: `${Math.round(p.hour.windKn)} kn ${compass(p.hour.windDir)}`
        + (tideKnown(p.hour) ? ` · tide ${p.hour.tide}` : ''),
      note: null,
      href: `/tauranga/dock-start?spot=${spotSlug(spot.name)}`,
    });
  }

  return { day, entries };
}
