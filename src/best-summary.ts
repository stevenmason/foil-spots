// Best-options summary for a location's discipline chooser: one pick
// per discipline, chosen exactly as each discipline page's verdict
// chooses it (best remaining daylight today, tomorrow after sunset,
// hard-access ranking for downwind) so the summary can never
// disagree with the page it links to. Pure selection + wording;
// BestSummary.tsx renders it.
import type { LocationConfig } from './locations';
import { UNCONFIRMED_LABEL } from './runs';
import { scoreRun } from './scoring';
import {
  accessNote, bestWindow, byRankPeak, sortDay, type RunBoard,
} from './daylogic';
import { pickVerdict, rankVerdictWindows } from './verdict';
import { scoreSpot, spotSlug } from './pump-scoring';
import { scoreSurfSpot } from './surf-scoring';
import { compass, ft, periodText, tideKnown } from './conditions';
import { orderSpotBoards, windowText } from './spot-board';
import { HOUR_MS, dayFmt, dayKey, tomorrowKey } from './nztime';
import { pumpSpotHours, runHours, surfSpotHours, type ForecastData, type Hour } from './weather';

export type { ForecastData };

export interface BestEntry {
  discipline: string;
  name: string;
  score: number;
  // Best window on the summary day ("11am–1pm"); a fallback pick from
  // another day (data gap) carries its day label ("Tomorrow 11am–1pm")
  // so it never reads as today's under a "Best today" heading.
  when: string;
  conditions: string;
  // Sustained-wind range across the pick day's daylight hours, from
  // the same series that scored the pick ("wind 8–16 kn daylight"),
  // so a per-arm/per-spot pick doesn't quote another area's wind.
  // Null only if that series has no daylight hour that day (the
  // pick itself is daylight, so this is a data-gap guard).
  daylightWind: string | null;
  // Hard-access and/or unconfirmed marker when the downwind pick
  // carries either, matching the verdict line's wording.
  note: string | null;
  href: string;
}

export interface BestSummaryData {
  day: 'today' | 'tomorrow';
  entries: BestEntry[];
}

// "Today" / "Tomorrow" / "Mon, 21 Dec" relative to the summary's
// `now`, not the wall clock (fmtDayLabel reads Date.now(), which
// would mislabel fallback picks in tests and near midnight).
function dayLabel(time: Date, now: number): string {
  const key = dayKey(time);
  if (key === dayKey(new Date(now))) return 'Today';
  if (key === tomorrowKey(now)) return 'Tomorrow';
  return dayFmt.format(time);
}

// Daylight sustained-wind range for the pick's own day: every
// isDay hour that NZ calendar day in the pick's series, past hours
// included (the forecast carries past_days=1, and "daylight" means
// the whole day — after sunset the pick is tomorrow's, so the range
// is tomorrow's too; a fallback pick from another day ranges that
// day, matching its `when` label). Floor/ceil so the quoted range
// always contains the actual hours rather than rounding inwards.
export function daylightWindRange(hours: Hour[], peak: Hour): string | null {
  const key = dayKey(peak.time);
  const winds = hours
    .filter((h) => h.isDay && dayKey(h.time) === key)
    .map((h) => h.windKn);
  if (!winds.length) return null;
  const lo = Math.floor(Math.min(...winds));
  const hi = Math.ceil(Math.max(...winds));
  return lo === hi ? `wind ${lo} kn daylight` : `wind ${lo}–${hi} kn daylight`;
}

// The one pick a home-page location row pills: the highest-scoring
// discipline entry (ties keep discipline order, downwind first).
// Null when the summary has no daylight pick to show.
export function homePick(summary: BestSummaryData): BestEntry | null {
  return summary.entries.reduce<BestEntry | null>(
    (best, e) => (!best || e.score > best.score ? e : best), null);
}

export function bestSummary(data: ForecastData, now: number, loc: LocationConfig): BestSummaryData {
  // Downwind board built the same way Downwind.tsx builds it (72 h
  // window from an hour ago), so sortDay / verdict windows agree.
  const board: RunBoard[] = loc.runs.flatMap((run) => {
    const src = runHours(data, run);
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
  const entries: BestEntry[] = [];

  // Downwind: the Runs verdict itself (rankVerdictWindows applies
  // the hard-access −20 ranking; the score shown stays actual).
  if (board.length) {
    const windows = rankVerdictWindows(board, day, now);
    // pickVerdict's fallback is daylight-only (null when only night
    // hours remain, e.g. a green 100 at 11pm as the forecast ends
    // tonight), so a null verdict omits the row, like surf/pump
    // rows with no daylight. A fallback pick from another day
    // carries that day's label in the row.
    const { verdict: v } = pickVerdict(windows, board, day, now);
    if (v) entries.push({
      discipline: 'Downwind',
      name: v.run.name,
      score: v.score,
      when: windows.length ? v.when : `${dayLabel(v.hour.time, now)} ${v.when}`,
      conditions: `At peak: ${Math.round(v.hour.windKn)} kn ${compass(v.hour.windDir)}`
        + (v.hour.gustKn - v.hour.windKn >= 8 ? ` · gusts ${Math.round(v.hour.gustKn)} kn` : '')
        // Coast runs ignore tide in scoring (swell is their second
        // input); naming the tide there implies it earned the score.
        + (v.run.area === 'lake' ? ''
          : v.run.area === 'coast'
          ? ` · swell ${ft(Math.sqrt(v.hour.swells.reduce((a, c) => a + c.heightM ** 2, 0)))}`
          : tideKnown(v.hour) ? ` · ${v.hour.tide} tide` : ''),
      daylightWind: daylightWindRange(runHours(data, v.run), v.hour),
      note: [accessNote(v.run, true, v.score), v.run.unconfirmed ? UNCONFIRMED_LABEL : null]
        .filter(Boolean).join(' · ') || null,
      href: `/${loc.slug}/downwind?run=${v.run.id}`,
    });
  }

  // Surf: each spot's own series (Titahi Bay has its own point),
  // same scoring/verdict chain as Surf.tsx.
  const surfBoards = loc.surfSpots.map((spot) => ({
    spot,
    hours: surfSpotHours(data, spot)
      .filter((h) => h.time.getTime() + HOUR_MS > now)
      .map((h) => scoreSurfSpot(spot, h, loc.tideHatM)),
  }));
  const surfEntry = orderSpotBoards(
    surfBoards.map((b) => ({ board: b, hours: b.hours })), now, day,
  ).entries[0];
  const surfPeak = surfEntry?.dayPeak ?? surfEntry?.best;
  if (surfEntry && surfPeak) {
    const { spot, hours } = surfEntry.board;
    const s = surfPeak;
    entries.push({
      discipline: 'Surf foil (beta)',
      name: spot.name,
      score: s.score,
      when: (surfEntry.dayPeak ? '' : `${dayLabel(s.hour.time, now)} `) + windowText(hours, s, now),
      conditions: `At peak: ${ft(s.effectiveSwellM)} swell`
        + (s.dominant ? ` ${compass(s.dominant.dir)}${periodText(s.dominant.periodS)}` : '')
        + ` · ${Math.round(s.hour.windKn)} kn ${compass(s.hour.windDir)} (${s.windClass})`
        + (tideKnown(s.hour) ? ` · tide ${s.hour.tide}` : ''),
      daylightWind: daylightWindRange(surfSpotHours(data, spot), s.hour),
      note: null,
      href: `/${loc.slug}/surf-foil?spot=${spot.id}`,
    });
  }

  // Pump: harbour series, same scoring/verdict chain as Pump.tsx.
  const pumpBoards = loc.pumpSpots.map((spot) => ({
    spot,
    hours: pumpSpotHours(data, spot)
      .filter((h) => h.time.getTime() + HOUR_MS > now)
      .map((h) => ({ hour: h, score: scoreSpot(spot, h) })),
  }));
  const pumpEntry = orderSpotBoards(
    pumpBoards.map((b) => ({ board: b, hours: b.hours })), now, day,
  ).entries[0];
  const pumpPeak = pumpEntry?.dayPeak ?? pumpEntry?.best;
  if (pumpEntry && pumpPeak) {
    const { spot, hours } = pumpEntry.board;
    const p = pumpPeak;
    entries.push({
      discipline: 'Dock start / pump foil',
      name: spot.name,
      score: p.score,
      when: (pumpEntry.dayPeak ? '' : `${dayLabel(p.hour.time, now)} `) + windowText(hours, p, now),
      conditions: `At peak: ${Math.round(p.hour.windKn)} kn ${compass(p.hour.windDir)}`
        // tideWeight 0 = tide not scored (Lake Pupuke, a lake) —
        // naming the harbour tide there would mislead.
        + (spot.tideWeight > 0 && tideKnown(p.hour) ? ` · tide ${p.hour.tide}` : ''),
      daylightWind: daylightWindRange(pumpSpotHours(data, spot), p.hour),
      note: null,
      href: `/${loc.slug}/dock-start?spot=${spotSlug(spot.name)}`,
    });
  }

  return { day, entries };
}
