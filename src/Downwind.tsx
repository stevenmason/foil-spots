import { Link, useSearchParams } from 'react-router-dom';
import { Component, Suspense, lazy, memo, startTransition, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RUNS, type Run } from './runs';
import { fetchForecast, type Hour } from './weather';
import { scoreRun, light, swellComponentPenalty, type ScoredHour } from './scoring';
// Leaflet is ~150 kB of the bundle and only the map view / an expanded
// card need it, so load both map components on demand instead of making
// every list-view visit (the common case, often on a phone) download it.
const MapView = lazy(() => import('./MapView'));
const MiniMap = lazy(() => import('./MiniMap'));

// A lazy chunk can fail to load (offline first map open, or a stale tab
// after a deploy renamed the chunk). Without a boundary that rejection
// unmounts the whole app; with one, the list and controls stay usable.
class MapBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
import { fetchWindGrid } from './windgrid';
import Tabs from './Tabs';
import { DirArrow, LiveHarbourLink, compass, ft, periodText, tideKnown, tideSince } from './conditions';
import { cssVar, scoreToken, type TokenName } from './theme';

// Cached formatters: constructing Intl options per call is slow, and the
// strips call these ~1,000 times per board render.
const hourFmt = new Intl.DateTimeFormat('en-NZ', { hour: 'numeric', hour12: true, timeZone: 'Pacific/Auckland' });
const nzDateFmt = new Intl.DateTimeFormat('en-NZ', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Pacific/Auckland' });
const dayLabelFmt = new Intl.DateTimeFormat('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Pacific/Auckland' });
const compactDayFmt = new Intl.DateTimeFormat('en-NZ', { weekday: 'short', day: 'numeric', timeZone: 'Pacific/Auckland' });
const clockFmt = new Intl.DateTimeFormat('en-NZ', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Pacific/Auckland' });

const fmtHour = (d: Date) => hourFmt.format(d).replace(' ', '');
// NZ calendar-day key (YYYY-MM-DD). "Tomorrow = now + 24h" lands on the
// wrong date late in the evening before a DST transition (a 23h day).
// Cached by timestamp: sort/verdict logic calls this per forecast hour
// per card, and Intl formatToParts is far too slow for that (~1,000
// calls a render). Forecast hours repeat across runs, so hit rate is high.
const dayKeyCache = new Map<number, string>();
const dayKey = (d: Date): string => {
  const t = d.getTime();
  let key = dayKeyCache.get(t);
  if (!key) {
    const parts = Object.fromEntries(nzDateFmt.formatToParts(d).map((x) => [x.type, x.value]));
    key = `${parts.year}-${parts.month}-${parts.day}`;
    if (dayKeyCache.size > 512) dayKeyCache.clear();
    dayKeyCache.set(t, key);
  }
  return key;
};

function fmtDayLabel(d: Date): string {
  const key = dayKey(d);
  const today = dayKey(new Date());
  if (key === today) return 'Today';
  const [y, m, dd] = today.split('-').map(Number);
  const tomorrow = new Date(Date.UTC(y, m - 1, dd + 1)).toISOString().slice(0, 10);
  if (key === tomorrow) return 'Tomorrow';
  return dayLabelFmt.format(d);
}

// Day-row label: "Sat 20 Dec" overflows the fixed label column on phones
// and spills into the strip; weekday + day number fits and the card meta
// already carries the full date.
function compactDayLabel(label: string, d: Date): string {
  return label === 'Today' || label === 'Tomorrow' ? label : compactDayFmt.format(d);
}

const verdict = (score: number) => (score >= 70 ? 'On' : score >= 40 ? 'Marginal' : 'Off');

const nzHourFmt = new Intl.DateTimeFormat('en-NZ', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Pacific/Auckland' });
const nzMinuteFmt = new Intl.DateTimeFormat('en-NZ', { minute: 'numeric', timeZone: 'Pacific/Auckland' });
const nzHour = (d: Date) => Number(nzHourFmt.format(d)) % 24;
const nzMinutes = (d: Date) => Number(nzMinuteFmt.format(d));

function groupByDay(hours: ScoredHour[]): [string, ScoredHour[]][] {
  // Group by calendar date, not display label, so distinct dates can
  // never merge into one row.
  const groups = new Map<string, [string, ScoredHour[]]>();
  for (const h of hours) {
    const key = dayKey(h.hour.time);
    if (!groups.has(key)) groups.set(key, [fmtDayLabel(h.hour.time), []]);
    groups.get(key)![1].push(h);
  }
  return [...groups.values()];
}

interface Window { start: ScoredHour; end: ScoredHour; peak: ScoredHour }

function bestWindow(hours: ScoredHour[], nowMs: number): Window {
  // Daylight hours only: a 2am "best window" helps nobody. Night stays
  // visible (dimmed) in the strip for context. Hours that have already
  // ended are excluded too: the board keeps up to an hour of past for
  // the strip/now marker, and a peak (or window start) in that hour
  // would make "Best upcoming" point at a window that's already over.
  const upcoming = (h: ScoredHour) => h.hour.time.getTime() + 3600_000 > nowMs;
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

function Segmented<T extends string>({ options, value, onChange, label }: {
  options: readonly T[]; value: T; onChange: (v: T) => void; label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o} type="button" aria-pressed={value === o}
          className={value === o ? 'active' : ''} onClick={() => onChange(o)}>
          {o[0].toUpperCase() + o.slice(1)}
        </button>
      ))}
    </div>
  );
}

interface RunBoard { run: Run; hours: ScoredHour[]; window: Window; now: ScoredHour }

type SortMode = 'overall' | 'today' | 'next2h' | 'distance-asc' | 'distance-desc' | 'soonest';

// Default sort (Steven, 20 Dec 2026): the verdict's today/tomorrow
// logic, not best overall — "what's best for the rest of today, or
// tomorrow once today's daylight is done" is the question the list
// opens with. The 'today' value is kept for URL/stored-pref
// compatibility (?sort=today still works; as the default it now
// canonicalises out of the URL, and ?sort=overall is written instead).
const DEFAULT_SORT: SortMode = 'today';

const tomorrowKey = (now: number): string => {
  const [y, m, dd] = dayKey(new Date(now)).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, dd + 1)).toISOString().slice(0, 10);
};

// Which day the today/tomorrow sort is ranking by right now: today
// while any daylight hour remains, tomorrow after that. One helper
// for the option label and the pill label so they always agree.
function sortDay(board: RunBoard[], now: number): 'today' | 'tomorrow' {
  if (!board.length) return 'today'; // pre-load: don't flash "Best tomorrow"
  const today = dayKey(new Date(now));
  return board.some((b) => b.hours.some((h) =>
    h.hour.isDay && h.hour.time.getTime() + 3600_000 > now && dayKey(h.hour.time) === today))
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
function contextScore(b: RunBoard, sort: SortMode, now: number, day: 'today' | 'tomorrow' = 'today'): number | null {
  if (sort !== 'today' && sort !== 'next2h') return null;
  const daylight = b.hours.filter((h) => h.hour.isDay && h.hour.time.getTime() + 3600_000 > now);
  // The day is decided once for the whole board (sortDay) and passed
  // in, so every card ranks by the same day even if one source point
  // has a data gap at the daylight boundary.
  const key = day === 'today' ? dayKey(new Date(now)) : tomorrowKey(now);
  const scores = (sort === 'next2h'
    ? daylight.filter((h) => h.hour.time.getTime() < now + 2 * 3600_000)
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
interface DayWindow { run: Run; scored: ScoredHour; start: ScoredHour; end: ScoredHour }
function bestDayWindow(b: RunBoard, key: string, now: number): DayWindow | null {
  let best: DayWindow | null = null;
  for (const h of b.hours) {
    if (!h.hour.isDay || h.hour.time.getTime() + 3600_000 <= now) continue;
    if (dayKey(h.hour.time) !== key) continue;
    if (best && h.score <= best.scored.score) continue;
    const threshold = Math.max(40, h.score - 15);
    let i = b.hours.indexOf(h), j = i;
    const inWindow = (x: ScoredHour) => x.score >= threshold && x.hour.isDay
      && dayKey(x.hour.time) === key && x.hour.time.getTime() + 3600_000 > now;
    while (i > 0 && inWindow(b.hours[i - 1])) i--;
    while (j < b.hours.length - 1 && inWindow(b.hours[j + 1])) j++;
    best = { run: b.run, scored: h, start: b.hours[i], end: b.hours[j] };
  }
  return best;
}

// Stated distances can be ranges ("12–13"); use the midpoint for both
// the distance sorts and the estimated completion time so they agree.
// The Ability slider's job is that time estimate on each card —
// distance ordering itself is explicit shortest/longest, not a
// blended "match" score (Steven's UX call, 19 Dec 2026).
function distanceKmValue(run: Run): number | null {
  const parts = run.distanceKm?.match(/[\d.]+/g)?.map(Number) ?? [];
  return parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : null;
}

// Estimated completion time, compact and scannable: "~45 min" under an
// hour, "~1h 25m" over it, "~2h" exactly on the hour (no trailing 0m).
// Round total minutes first, then split, so 59.6 min reads "~1h" and
// never "1h 60m".
function fmtDuration(totalMinutes: number): string {
  const m = Math.round(totalMinutes);
  if (m < 60) return `~${m} min`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem === 0 ? `~${h}h` : `~${h}h ${rem}m`;
}

const partWord = (v: number) => (v >= 80 ? 'ideal' : v >= 60 ? 'good' : v >= 40 ? 'okay' : v >= 20 ? 'poor' : 'wrong');

function whyText(run: Run, s: ScoredHour): string[] {
  const h = s.hour;
  const out: string[] = [];
  out.push(`Direction ${partWord(s.parts.direction)} — ${Math.round(h.windDir)}° ${compass(h.windDir)} vs ideal window`);
  out.push(`Strength ${partWord(s.parts.strength)} — ${Math.round(h.windKn)} kn (gusting ${Math.round(h.gustKn)})`);
  if (run.area === 'coast') {
    const comps = h.swells.filter((c) => c.kind !== 'wind');
    // Rank by scoring's own penalty, so the component named here is
    // the one that actually cost the points (d*height named a large
    // cross-swell over a small opposite swell penalised more).
    const worst = comps.reduce((a, c) => {
      const d = Math.abs(((c.dir - h.windDir + 540) % 360) - 180);
      const penalty = swellComponentPenalty(c.heightM, c.dir, h.windDir);
      return penalty > a.penalty ? { c, d, penalty } : a;
    }, { c: comps[0], d: 0, penalty: -1 });
    if (worst.c) {
      const diff = Math.round(worst.d);
      out.push(`Swell ${partWord(s.parts.swell)} — ${worst.c.kind} ${ft(worst.c.heightM)} ${compass(worst.c.dir)}, ${diff}° off the wind${diff > 60 ? ', bumps hard to read' : ', lining up with the run'}`);
    }
  } else if (!tideKnown(h)) {
    out.push('Tide unknown — no sea-level data for this hour, scored neutrally');
  } else {
    const sinceText = tideSince(h);
    out.push(`Tide ${partWord(s.parts.tide)} — ${h.tide}${sinceText ? `, ${sinceText}` : ''}${s.parts.tide >= 60 ? ' (wind against tide, bumps stack up)' : ''}`);
  }
  if (!h.isDay) out.push('Night — excluded from best windows');
  return out;
}

function popupHtml(run: Run, s: ScoredHour): string {
  const h = s.hour;
  const bar = (name: string, v: number) =>
    `<div class="tip-bar"><span>${name}</span><span class="bar"><span class="${light(v)}" style="width:${Math.round(v)}%"></span></span><span>${Math.round(v)}</span></div>`;
  return `<div class="map-popup">
    <div class="tip-head"><strong>${run.name}</strong>
      <span class="pill ${light(s.score)}">${s.score}<small>${verdict(s.score)}</small></span></div>
    <p class="tip-time">${fmtDayLabel(h.time)} ${fmtHour(h.time)}${s.variantLabel ? ` · ${s.variantLabel}` : ''}${run.distanceKm ? ` · ${run.distanceKm} km` : ''}</p>
    <ul>
      <li>Wind ${Math.round(h.windKn)} kn ${compass(h.windDir)} (${Math.round(h.windDir)}°), gusting ${Math.round(h.gustKn)} kn</li>
      ${run.area === 'coast' ? h.swells.map((c) => `<li>${c.kind === 'wind' ? 'Wind wave' : c.kind === 'primary' ? 'Swell' : 'Swell 2'} ${ft(c.heightM)} ${compass(c.dir)}${periodText(c.periodS)}</li>`).join('') : ''}
      <li>${tideKnown(h) ? `Tide ${h.tide}${tideSince(h) ? ` · ${tideSince(h)}` : ''}` : 'Tide unknown'}</li>
    </ul>
    <div class="tip-bars">${bar('Direction', s.parts.direction)}${bar('Strength', s.parts.strength)}${run.area === 'coast' ? bar('Swell', s.parts.swell) : bar('Tide', s.parts.tide)}</div>
    <ul class="tip-why">${whyText(run, s).map((w) => `<li>${w}</li>`).join('')}</ul>
    <p class="tip-notes">${run.notes}</p>
  </div>`;
}

// Persisted preference (localStorage) used as the fallback when the URL
// doesn't specify a value. The URL is the shareable source of truth for
// view/filter/sort/layer/open-card: a copied link must reproduce what
// the sender was looking at, which localStorage alone never could (the
// recipient got their own stored choices, and toggling after arriving
// on a ?view=map link was undone by reload because the stale param
// still won). Ability speed stays localStorage-only by design: it's a
// personal attribute, not content state a shared link should impose.
function useStoredState<T extends string>(key: string, initial: T, allowed: readonly T[]): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const stored = localStorage.getItem(key) as T | null;
      return stored && allowed.includes(stored) ? stored : initial;
    } catch { return initial; }
  });
  const set = (v: T) => {
    setValue(v);
    try { localStorage.setItem(key, v); } catch { /* private mode */ }
  };
  return [value, set];
}

// Desktop list layout breakpoint, matching the CSS in styles.css.
function useWideLayout(): boolean {
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setWide(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return wide;
}

// Memoised so expanding one card (or changing the filter) doesn't
// re-render all 14 cards and their ~1,000 hour cells — the board,
// day groups and callbacks are all stable identities between renders.
const RunCard = memo(function RunCard({ board, groups, open, onToggle, showTip, moveTip, hideTip, pillScore, pillLabel, speedKmh }: {
  board: RunBoard;
  groups: [string, ScoredHour[]][] | undefined;
  open: boolean;
  onToggle: (id: string) => void;
  showTip: (run: Run, s: ScoredHour, x: number, y: number) => void;
  moveTip: (x: number, y: number) => void;
  hideTip: () => void;
  pillScore: number;
  pillLabel: string;
  speedKmh: number;
}) {
  const { run, window: w, now } = board;
  const peak = w.peak;
  // Combined swell (by energy), matching the Right-now overview.
  const peakSwellM = Math.sqrt(peak.hour.swells.reduce((a, c) => a + c.heightM ** 2, 0));
  return (
    <article id={`run-${run.id}`} className={`card ${light(peak.score)}`}>
      <button className="card-head" aria-expanded={open} aria-controls={`run-detail-${run.id}`} onClick={() => onToggle(run.id)}>
        <span className="name">
          {run.name}
          <span className={`window-line ${light(peak.score)}`}>
            {fmtDayLabel(peak.hour.time)} {fmtHour(w.start.hour.time)}–
            {fmtHour(new Date(w.end.hour.time.getTime() + 3600_000))}
          </span>
          <span className="meta">
            {run.area === 'coast' ? 'Coast' : 'Harbour'}
            {run.distanceKm && <> · {run.distanceKm} km · {fmtDuration((distanceKmValue(run) ?? 0) / speedKmh * 60)}</>} ·{' '}
            <DirArrow fromDeg={peak.hour.windDir} strength={peak.hour.windKn} max={30} token="accent-2" /> {Math.round(peak.hour.windKn)} kn {compass(peak.hour.windDir)} · {run.area === 'coast'
              ? <>swell {ft(peakSwellM)}</>
              : tideKnown(peak.hour)
                ? <>tide {peak.hour.tide} {peak.hour.tide === 'incoming' ? '▲' : '▼'}</>
                : <>tide unknown</>}
            {peak.variantLabel && <> · {peak.variantLabel}</>}
          </span>
        </span>
        <span className={`pill ${light(pillScore)}`} title={`${pillLabel}: ${pillScore}`}>
          {pillScore}<small>{verdict(pillScore)}</small><small className="pill-context">{pillLabel}</small>
        </span>
        <span className="chevron" aria-hidden>{open ? '▾' : '▸'}</span>
      </button>
      <div className="day-strips">
        {(groups ?? []).map(([label, dayHours]) => {
          // One tab stop per day row (roving tabindex + arrow keys):
          // 14 runs × ~72 hour cells would otherwise be ~1,000 stops.
          const firstH = dayHours.length ? Math.min(...dayHours.map((x) => nzHour(x.hour.time))) : -1;
          return (
          <div className="day-row" key={label}>
            <span className="day-label">{dayHours[0] ? compactDayLabel(label, dayHours[0].hour.time) : label}</span>
            <div className="strip">
              {Array.from({ length: 24 }, (_, h) => {
                const s = dayHours[h]?.hour && nzHour(dayHours[h].hour.time) === h ? dayHours[h] : dayHours.find((x) => nzHour(x.hour.time) === h);
                return s ? (
                  <button key={h} type="button" tabIndex={h === firstH ? 0 : -1}
                    aria-label={`${run.name} ${label} ${fmtHour(s.hour.time)} score ${s.score}. Arrow keys move between hours.`}
                    className={`cell ${light(s.score)}${s.hour.isDay ? '' : ' night'}`}
                    onMouseEnter={(e) => showTip(run, s, e.clientX, e.clientY)}
                    onMouseMove={(e) => moveTip(e.clientX, e.clientY)}
                    onMouseLeave={hideTip}
                    onFocus={(e) => { const r = e.currentTarget.getBoundingClientRect(); showTip(run, s, r.left + r.width / 2, r.top); }}
                    onBlur={hideTip}
                    onKeyDown={(e) => {
                      if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
                      // Arrows cross midnight into the adjacent day row;
                      // Home/End stay within the row.
                      const rowCells = [...(e.currentTarget.closest('.strip')?.querySelectorAll<HTMLButtonElement>('button.cell') ?? [])];
                      const cardCells = [...(e.currentTarget.closest('.card')?.querySelectorAll<HTMLButtonElement>('button.cell') ?? rowCells)];
                      const i = cardCells.indexOf(e.currentTarget);
                      const next = e.key === 'Home' ? rowCells[0]
                        : e.key === 'End' ? rowCells[rowCells.length - 1]
                        : cardCells[i + (e.key === 'ArrowRight' ? 1 : -1)];
                      if (next) { e.preventDefault(); next.focus(); }
                    }}
                    onClick={(e) => showTip(run, s, e.clientX, e.clientY)} />
                ) : (
                  <span key={h} className="cell empty" />
                );
              })}
              {label === 'Today' && (
                <span className="now-marker" title={`Now — ${now.score}`}
                  style={{ left: `${((nzHour(new Date()) + nzMinutes(new Date()) / 60) / 24) * 100}%` }} />
              )}
            </div>
          </div>
          );
        })}
        <div className="strip-labels" aria-hidden>
          <span style={{ left: '0%' }}>12am</span>
          <span style={{ left: '25%' }}>6am</span>
          <span style={{ left: '50%' }}>12pm</span>
          <span style={{ left: '75%' }}>6pm</span>
          <span style={{ left: '100%' }}>12am</span>
        </div>
        <p className="now-note">Now score {now.score}</p>
      </div>
      {open && (
        <div className="detail" id={`run-detail-${run.id}`}>
          <MapBoundary fallback={<div className="mini-map-wrap"><div className="mini-map map-unavailable">Map unavailable — reload the page to retry.</div></div>}>
            <Suspense fallback={<div className="mini-map-wrap"><div className="mini-map" aria-hidden /></div>}>
              <MiniMap run={run} token={scoreToken(light(peak.score))} />
            </Suspense>
          </MapBoundary>
          <p>{run.notes}</p>
          <p>
            Ideal: {run.variants.map((v) => {
              // Windows may run past 360 (350–380 = 350–20), but an
              // exact 360 should stay 360, not collapse to 0.
              const deg = (d: number) => (d === 360 ? 360 : d % 360);
              return `${v.label ? v.label + ': ' : ''}wind ${deg(v.windMin)}–${deg(v.windMax)}° (best ${deg(v.windOptMin)}–${deg(v.windOptMax)}°), ${v.minWindKn}+ kn, tide ${v.tide}${v.tideOffsetH ? ` ~${v.tideOffsetH}h after ${v.tide === 'incoming' ? 'low' : 'high'}` : ''}`;
            }).join(' · ')}
          </p>
          <p>
            At peak ({fmtDayLabel(peak.hour.time)} {fmtHour(peak.hour.time)}): direction{' '}
            {Math.round(peak.parts.direction)}, strength {Math.round(peak.parts.strength)},
            {run.area === 'coast' ? `swell ${Math.round(peak.parts.swell)}` : `tide ${Math.round(peak.parts.tide)}`} · gusts {Math.round(peak.hour.gustKn)} kn
            {run.area === 'coast' && <> · swell {ft(peakSwellM)} combined</>}
          </p>
        </div>
      )}
    </article>
  );
});

export default function Downwind() {
  const forecast = useQuery({
    queryKey: ['forecast'],
    queryFn: fetchForecast,
    // A tab left open all day otherwise keeps showing the morning's
    // "Right now" until manually refreshed (staleTime is also 30 min).
    refetchInterval: 30 * 60_000,
    select: (d) => ({
      harbour: d.harbour.map((h) => ({ ...h, time: new Date(h.time) })),
      coast: d.coast.map((h) => ({ ...h, time: new Date(h.time) })),
    }),
  });
  const data = forecast.data ?? null;
  const error = forecast.error instanceof Error ? forecast.error.message : forecast.error ? String(forecast.error) : null;
  // Navigation state in the URL (hash search), persisted prefs as
  // fallback. History policy: view toggle PUSHES (Back from the map
  // returns to the list — the platform norm for a major view change);
  // filter/sort/layer/open-card REPLACE (faceted state; pushing each
  // tweak would bury the previous page under history entries).
  const [searchParams, setSearchParams] = useSearchParams();
  const [storedFilter, setStoredFilter] = useStoredState<'all' | 'harbour' | 'coast'>(
    'foil-spots:filter', 'all', ['all', 'harbour', 'coast']);
  const [speedKmh, setSpeedKmh] = useState(() => {
    const v = Number(localStorage.getItem('foil-spots:speed'));
    return v >= 5 && v <= 20 ? v : 12;
  });
  // Migrate the retired 'distance' (best match for ability) persisted
  // sort to shortest-first so existing users keep a distance sort
  // instead of silently falling back to overall.
  try {
    if (localStorage.getItem('foil-spots:sort') === 'distance') {
      localStorage.setItem('foil-spots:sort', 'distance-asc');
    }
    // One-time migration to the today/tomorrow default (Steven,
    // 20 Dec 2026): a stored 'overall' was the old default, written
    // whenever the dropdown was touched, so it can't be told apart
    // from a deliberate choice — switch it once, flag it, and anyone
    // who re-chooses Best overall afterwards keeps it. Other stored
    // sorts are untouched.
    if (!localStorage.getItem('foil-spots:sort-today-default-migrated')) {
      if (localStorage.getItem('foil-spots:sort') === 'overall') {
        localStorage.setItem('foil-spots:sort', DEFAULT_SORT);
      }
      localStorage.setItem('foil-spots:sort-today-default-migrated', '1');
    }
  } catch { /* private mode */ }
  // Initial value is only for new users (no stored pref); an existing
  // stored choice is respected (post-migration above).
  const [storedSort, setStoredSort] = useStoredState<SortMode>(
    'foil-spots:sort', DEFAULT_SORT, ['overall', 'today', 'next2h', 'distance-asc', 'distance-desc', 'soonest']);
  const wideLayout = useWideLayout();
  const [storedView, setStoredView] = useStoredState<'list' | 'map'>('foil-spots:view', 'list', ['list', 'map']);
  const [storedLayer, setStoredLayer] = useStoredState<'wind' | 'swell' | 'off'>('foil-spots:layer', 'wind', ['wind', 'swell', 'off']);

  const param = <T extends string>(name: string, allowed: readonly T[]): T | null => {
    const v = searchParams.get(name) as T | null;
    return v && allowed.includes(v) ? v : null;
  };
  // Stored prefs seed only a clean-URL first mount (a fresh visit or
  // plain bookmark), then canonicalisation writes them into the URL.
  // If the URL carries any state, an absent param means the default:
  // otherwise Back to the pre-toggle entry (no view param) would
  // resurrect the stored 'map' and trap the user there, reloading a
  // ?filter=coast list link would flip it to the stored map view, and
  // a shared link would leak the recipient's prefs into the gaps.
  const [booted, setBooted] = useState(false);
  const seed = !booted && searchParams.toString() === '';
  const view = param('view', ['list', 'map'] as const) ?? (seed ? storedView : 'list');
  const rawFilter = param('filter', ['all', 'harbour', 'coast'] as const) ?? (seed ? storedFilter : 'all');
  const sort = param('sort', ['overall', 'today', 'next2h', 'distance-asc', 'distance-desc', 'soonest'] as const) ?? (seed ? storedSort : DEFAULT_SORT);
  const layer = param('layer', ['wind', 'swell', 'off'] as const) ?? (seed ? storedLayer : 'wind');
  const openId = RUNS.some((r) => r.id === searchParams.get('run')) ? searchParams.get('run') : null;
  // A deep-linked run must be visible: if the effective filter would
  // hide it, show all areas for this link (stored pref untouched).
  const openRun = RUNS.find((r) => r.id === openId);
  const filter = openRun && rawFilter !== 'all' && openRun.area !== rawFilter ? 'all' : rawFilter;

  // Write state changes to the URL; null removes the param (defaults
  // stay out of the URL so the common link stays clean).
  const writeParams = useCallback((updates: Record<string, string | null>, replace: boolean) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(updates)) {
        if (v === null) next.delete(k); else next.set(k, v);
      }
      return next;
    }, { replace });
  }, [setSearchParams]);

  const setFilter = useCallback((v: 'all' | 'harbour' | 'coast') => {
    setStoredFilter(v);
    writeParams({ filter: v === 'all' ? null : v }, true);
  }, [setStoredFilter, writeParams]);
  const setSort = useCallback((v: SortMode) => {
    setStoredSort(v);
    writeParams({ sort: v === DEFAULT_SORT ? null : v }, true);
  }, [setStoredSort, writeParams]);
  const setLayer = useCallback((v: 'wind' | 'swell' | 'off') => {
    setStoredLayer(v);
    writeParams({ layer: v === 'wind' ? null : v }, true);
  }, [setStoredLayer, writeParams]);
  const toggleCard = useCallback((id: string) => {
    writeParams({ run: openId === id ? null : id }, true);
  }, [openId, writeParams]);
  // A jump waiting for its card to open. `from` is the card open when
  // the jump was requested, so the scroll effect below can tell "the
  // URL update hasn't rendered yet" (openId still `from`) from "the
  // user opened/closed something else meanwhile" (openId neither).
  const [pendingJump, setPendingJump] = useState<{ id: string; from: string | null } | null>(null);
  // "Best today/upcoming" jump: open the card and scroll to it. From
  // the map this is a view change, so it pushes like the toggle does.
  const jumpToRun = useCallback((id: string) => {
    setPendingJump({ id, from: openId });
    if (view !== 'list') { setStoredView('list'); writeParams({ run: id, view: 'list' }, false); }
    else writeParams({ run: id }, true);
  }, [view, openId, setStoredView, writeParams]);

  // Canonicalise the URL (replace, no history entry) so a copied link
  // always reproduces this screen: reflect non-default effective state
  // that came from stored prefs, and strip malformed/default params
  // instead of letting them linger and override later choices.
  useEffect(() => {
    const desired = new URLSearchParams(searchParams);
    const put = (k: string, v: string | null) => { if (v === null) desired.delete(k); else desired.set(k, v); };
    put('view', view === 'map' || searchParams.has('view') ? view : null);
    put('filter', filter === 'all' ? null : filter);
    put('sort', sort === DEFAULT_SORT ? null : sort);
    put('layer', layer === 'wind' ? null : layer);
    put('run', openId);
    if (desired.toString() !== searchParams.toString()) {
      setSearchParams(desired, { replace: true });
    }
    if (!booted) setBooted(true);
  }, [searchParams, view, filter, sort, layer, openId, setSearchParams, booted]);

  // Legacy pre-router links carry state in the real search string
  // (/?view=map#/tauranga/downwind). Merge into the hash params (hash
  // wins) and strip it, so it can't override later toggles on reload
  // or bounce a later visit home back here.
  useEffect(() => {
    if (!window.location.search) return;
    const legacy = new URLSearchParams(window.location.search);
    const merged: Record<string, string> = {};
    for (const k of ['view', 'filter', 'sort', 'layer', 'run']) {
      const v = legacy.get(k);
      if (v && !searchParams.has(k)) merged[k] = v;
    }
    window.history.replaceState(null, '', window.location.pathname + window.location.hash);
    if (Object.keys(merged).length) writeParams(merged, true);
    // Once on mount; searchParams identity changes would re-merge.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [hourIdx, setHourIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  // Deep link (?run=…): open is derived from the URL; scroll the card
  // into view once forecast data renders it. Once only — expanding a
  // card by hand must not yank the scroll position.
  const deepLinkRef = useRef(openId);
  useEffect(() => {
    if (deepLinkRef.current && data && view === 'list') {
      setPendingJump({ id: deepLinkRef.current, from: deepLinkRef.current });
      deepLinkRef.current = null;
    }
  }, [data, view]);
  useEffect(() => {
    if (!pendingJump || view !== 'list' || !data) return;
    // Scroll only once the jump's own expansion has rendered.
    // setPendingJump is an urgent update, but the ?run= change goes
    // through React Router's startTransition, so this effect first
    // runs against the pre-jump layout: scrolling then aimed the
    // smooth scroll at where the card sat while the previously open
    // card above it was still expanded, and the collapse landing
    // mid-scroll shifted the target ~380px up — the tapped verdict
    // card ended above the viewport. Waiting for openId to become
    // the target means the collapse/expand layout is settled before
    // the destination is computed. If openId moved somewhere else
    // entirely, the user intervened; drop the jump rather than
    // scrolling later when they happen to open that card by hand.
    if (openId !== pendingJump.id) {
      if (openId !== pendingJump.from) setPendingJump(null);
      return;
    }
    document.getElementById(`run-${pendingJump.id}`)?.scrollIntoView({
      // CSS reduced-motion rules can't override an explicit JS smooth scroll.
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start',
    });
    setPendingJump(null);
  }, [pendingJump, view, data, openId]);
  const windGrid = useQuery({
    queryKey: ['wind-grid'],
    queryFn: fetchWindGrid,
    enabled: view === 'map' && layer === 'wind',
    refetchInterval: 30 * 60_000,
  });
  useEffect(() => { if (view !== 'map') setPlaying(false); }, [view]);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(
      () => setHourIdx((i) => (i + 1) % (maxIdxRef.current + 1 || 72)),
      700,
    );
    return () => clearInterval(t);
  }, [playing]);
  // Tooltip is fully imperative (one DOM node, no React state) so hovering
  // across hour cells never re-renders the board.
  const tipRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<RunBoard[]>([]);
  const maxIdxRef = useRef(71);
  const moveTip = useCallback((x: number, y: number) => {
    const el = tipRef.current;
    if (el) {
      const cx = Math.min(Math.max(x, 140), Math.max(140, window.innerWidth - 140));
      // Prefer above the cell, then below; on a short (landscape phone)
      // viewport neither may fit, so clamp into view instead of letting
      // the fixed tooltip run off the bottom where it can't be scrolled.
      const h = el.offsetHeight;
      const above = y - h - 12;
      const below = y + 12;
      const top = above >= 8 ? above
        : below + h <= window.innerHeight - 8 ? below
        : Math.max(8, Math.min(above, window.innerHeight - h - 8));
      el.style.transform = `translate(${cx}px, ${top}px) translate(-50%, 0)`;
    }
  }, []);
  const hideTip = useCallback(() => { if (tipRef.current) tipRef.current.style.display = 'none'; }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') hideTip(); };
    // Tap/click anywhere except an hour cell dismisses a tap-opened tooltip
    // (cells re-show it on click, which fires after pointerdown).
    const onPointerDown = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.('button.cell')) hideTip();
    };
    window.addEventListener('touchmove', hideTip, { passive: true });
    // Wheel/trackpad scroll moves the cell but not the fixed tooltip.
    // (Not 'scroll': focus-triggered scrolling would hide a keyboard tooltip.)
    window.addEventListener('wheel', hideTip, { passive: true });
    window.addEventListener('resize', hideTip);
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('touchmove', hideTip);
      window.removeEventListener('wheel', hideTip);
      window.removeEventListener('resize', hideTip);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, []);
  const showTip = useCallback((run: Run, s: ScoredHour, x: number, y: number) => {
    const el = tipRef.current;
    if (!el) return;
    const h = s.hour;
    const arrow = (from: number, strength: number, max: number, token: TokenName) => {
      const scale = 0.6 + Math.min(1, strength / max) * 0.7;
      const op = 0.45 + Math.min(1, strength / max) * 0.55;
      return `<svg class="dir-arrow" width="22" height="22" viewBox="0 0 24 24" style="transform:rotate(${(from + 180) % 360}deg) scale(${scale});opacity:${op};color:${cssVar(token)}"><path d="M12 2 L17 14 L12 11 L7 14 Z" fill="currentColor"/><rect x="11" y="11" width="2" height="9" fill="currentColor"/></svg>`;
    };
    const tidePct = Math.max(4, Math.min(96, ((h.seaLevelM + 1.1) / 2.2) * 100));
    const bar = (name: string, v: number) =>
      `<div class="tip-bar"><span>${name}</span><span class="bar"><span class="${light(v)}" style="width:${Math.round(v)}%"></span></span><span>${Math.round(v)}</span></div>`;
    el.innerHTML = `
      <div class="tip-head"><strong>${run.name}</strong>
        <span class="pill ${light(s.score)}">${s.score}<small>${verdict(s.score)}</small></span></div>
      <p class="tip-time">${fmtDayLabel(h.time)} ${fmtHour(h.time)}${s.variantLabel ? ` · ${s.variantLabel}` : ''}</p>
      <ul>
        <li>${arrow(h.windDir, h.windKn, 30, 'accent-2')} Wind ${Math.round(h.windKn)} kn ${compass(h.windDir)} (${Math.round(h.windDir)}°), gusting ${Math.round(h.gustKn)} kn</li>
        ${run.area === 'coast' ? h.swells.map((c) => `<li>${arrow(c.dir, c.heightM, 2, c.kind === 'wind' ? 'muted-2' : 'green')} ${c.kind === 'wind' ? 'Wind wave' : c.kind === 'primary' ? 'Swell' : 'Swell 2'} ${ft(c.heightM)} ${compass(c.dir)}${periodText(c.periodS)}</li>`).join('') : ''}
        <li>${tideKnown(h)
          ? `<span class="tide-gauge"><span class="tide-fill" style="height:${tidePct}%"></span><span class="tide-arrow">${h.tide === 'incoming' ? '▲' : '▼'}</span></span>
          Tide ${h.tide}${tideSince(h) ? ` · ${tideSince(h)}` : ''}`
          : 'Tide unknown'}</li>
      </ul>
      <div class="tip-bars">${bar('Direction', s.parts.direction)}${bar('Strength', s.parts.strength)}${run.area === 'coast' ? bar('Swell', s.parts.swell) : bar('Tide', s.parts.tide)}</div>
      <ul class="tip-why">${whyText(run, s).map((w) => `<li>${w}</li>`).join('')}</ul>`;
    el.style.display = 'block';
    moveTip(x, y);
  }, [moveTip]);

  const fetchedAt = forecast.dataUpdatedAt ? new Date(forecast.dataUpdatedAt) : null;

  const board = useMemo<RunBoard[]>(() => {
    if (!data) return [];
    const now = Date.now();
    return RUNS.flatMap((run) => {
      const src = run.area === 'coast' ? data.coast : data.harbour;
      const hours = src
        .filter((h) => h.time.getTime() >= now - 3600_000 && h.time.getTime() < now + 72 * 3600_000)
        .map((h) => scoreRun(run, h));
      // "Now" is the nearest forecast hour, not hours[0]: the window
      // starts up to an hour in the past, so at 10:59 hours[0] is the
      // 10am score while 11am is a minute away.
      const nowHour = hours.reduce((a, b) =>
        Math.abs(b.hour.time.getTime() - now) < Math.abs(a.hour.time.getTime() - now) ? b : a, hours[0]);
      return hours.length ? [{ run, hours, window: bestWindow(hours, now), now: nowHour }] : [];
    }).sort((a, b) => b.window.peak.score - a.window.peak.score);
  }, [data]);

  // Nearest hour, not first-within-an-hour (which is the previous hour
  // for most of the clock hour). Overview only renders when the board
  // has in-window hours, so the nearest hour is always close to now.
  const nearestHour = (hs: Hour[] | undefined) => hs?.reduce((a, b) =>
    Math.abs(b.time.getTime() - Date.now()) < Math.abs(a.time.getTime() - Date.now()) ? b : a, hs[0]);
  const current = nearestHour(data?.harbour);
  boardRef.current = board;
  const shown = useMemo(() => {
    const now = Date.now();
    // Ties (and contexts with no daylight left) fall back to the
    // best-window peak, so the order stays meaningful after sunset
    // instead of collapsing to board order under a persisted sort.
    const byPeak = (a: RunBoard, b: RunBoard) => b.window.peak.score - a.window.peak.score;
    const day = sortDay(board, now);
    const byContext = (a: RunBoard, b: RunBoard) => {
      const sa = contextScore(a, sort, now, day);
      const sb = contextScore(b, sort, now, day);
      if (sa === null || sb === null) return sa === sb ? byPeak(a, b) : sa === null ? 1 : -1;
      return sb - sa || byPeak(a, b);
    };
    const sorted = board.filter((b) => filter === 'all' || b.run.area === filter);
    switch (sort) {
      case 'today':
      case 'next2h': sorted.sort(byContext); break;
      case 'distance-asc':
      case 'distance-desc': sorted.sort((a, b) => {
        const da = distanceKmValue(a.run);
        const db = distanceKmValue(b.run);
        // No stated distance sorts last in both directions — unknown
        // shouldn't top either list. Equal distances rank by peak.
        if (da === null || db === null) return da === db ? byPeak(a, b) : da === null ? 1 : -1;
        return (sort === 'distance-asc' ? da - db : db - da) || byPeak(a, b);
      }); break;
      case 'soonest': sorted.sort((a, b) =>
        a.window.peak.hour.time.getTime() - b.window.peak.hour.time.getTime() || byPeak(a, b)); break;
      default: sorted.sort(byPeak);
    }
    return sorted;
  }, [board, filter, sort]);
  const dayGroups = useMemo(
    () => new Map(board.map((b) => [b.run.id, groupByDay(b.hours)])),
    [board],
  );
  const top = [...shown].sort((a, b) => b.window.peak.score - a.window.peak.score)[0];
  // Verdict day windows, ranked like the default sort: today while
  // daylight remains, tomorrow after sunset — not best upcoming
  // overall, which could jump to Wednesday while the list below
  // ranks tomorrow. One entry per shown run, best first; the verdict
  // is the head, the second window the best other run's entry.
  const verdictDay = sortDay(board, Date.now());
  const verdictWindows = useMemo(() => {
    const now = Date.now();
    const key = verdictDay === 'today' ? dayKey(new Date(now)) : tomorrowKey(now);
    return shown
      .map((b) => bestDayWindow(b, key, now))
      .filter((w): w is DayWindow => w !== null)
      .sort((a, b) => b.scored.score - a.scored.score);
  }, [shown, verdictDay]);
  const mapIdx = shown.length ? Math.min(hourIdx, Math.min(...shown.map((b) => b.hours.length)) - 1) : 0;
  maxIdxRef.current = shown.length ? Math.min(...shown.map((b) => b.hours.length)) - 1 : 71;
  // Stable identity so MapView's effect doesn't re-run (restyle 14 lines,
  // rewrite popups, invalidateSize) on unrelated re-renders like toggling
  // the Options panel.
  const mapRuns = useMemo(
    () => shown.map((b) => ({ run: b.run, score: b.hours[mapIdx].score, popupHtml: popupHtml(b.run, b.hours[mapIdx]) })),
    [shown, mapIdx],
  );
  // First map open starts at the nearest forecast hour, like the
  // overview — index 0 is the current clock hour's start, up to 59
  // minutes stale late in the hour. Once only, so scrubbing back to
  // index 0 (or toggling list/map) keeps the user's chosen hour.
  const hourInitRef = useRef(false);
  useEffect(() => {
    if (hourInitRef.current || view !== 'map' || !shown.length) return;
    hourInitRef.current = true;
    const hs = shown[0].hours;
    const now = Date.now();
    let best = 0;
    hs.forEach((h, i) => {
      if (Math.abs(h.hour.time.getTime() - now) < Math.abs(hs[best].hour.time.getTime() - now)) best = i;
    });
    if (best) setHourIdx(best);
  }, [view, shown]);

  // Runs | Weather | Map: Runs/Map are this route's view param (legacy
  // ?view=map links keep working), Weather is its own route. Tab
  // switches push history so Back returns to the previous tab.
  const tabHref = (v: 'list' | 'map') => {
    const next = new URLSearchParams(searchParams);
    next.set('view', v);
    return `/tauranga/downwind?${next.toString()}`;
  };
  // Label for the default sort + its pills: Best today while daylight
  // remains, Best tomorrow after (same helper the ranking uses).
  const sortDayLabel = verdictDay;
  const tabItems = [
    { id: 'runs', label: 'Runs', to: tabHref('list'), active: view === 'list', onClick: () => setStoredView('list') },
    { id: 'weather', label: 'Weather', to: '/tauranga/weather', active: false },
    { id: 'map', label: 'Map', to: tabHref('map'), active: view === 'map', onClick: () => setStoredView('map') },
  ];

  return (
    <main>
      <header>
        <div className="view-toggle-top">
          <Tabs items={tabItems} label="Downwind views" />
        </div>
        <h1>Tauranga downwind</h1>
        <p className="crumbs"><Link to="/">Foil Spots</Link> / <Link to="/tauranga">Tauranga</Link> / Downwind{fetchedAt && <> · updated {dayKey(fetchedAt) === dayKey(new Date()) ? clockFmt.format(fetchedAt) : `${dayLabelFmt.format(fetchedAt)} ${clockFmt.format(fetchedAt)}`}</>}</p>
        {current && top && view === 'list' && (() => {
          // Verdict-led Runs (layout A): answer "is it on, where, when"
          // in one sentence, with the window's own conditions. Current
          // conditions live on the Weather tab, not as pills here.
          const best = verdictWindows[0];
          const v = best
            ? { label: `Best ${verdictDay}`, run: best.run, score: best.scored.score,
                when: `${fmtHour(best.start.hour.time)}–${fmtHour(new Date(best.end.hour.time.getTime() + 3600_000))}`,
                hour: best.scored.hour }
            // No daylight window on the verdict day (data gap): fall
            // back to the best upcoming peak rather than no verdict.
            : { label: `Best ${['today', 'tomorrow'].includes(fmtDayLabel(top.window.peak.hour.time).toLowerCase()) ? fmtDayLabel(top.window.peak.hour.time).toLowerCase() : fmtDayLabel(top.window.peak.hour.time)}`,
                run: top.run, score: top.window.peak.score,
                when: `${fmtHour(top.window.start.hour.time)}–${fmtHour(new Date(top.window.end.hour.time.getTime() + 3600_000))}`,
                hour: top.window.peak.hour };
          // Second window (mockup A): the best other run's window on
          // the same verdict day, so a missed first window still
          // leaves a plan. Only when it is a genuinely different
          // opportunity — different run, decent score, peak well
          // away from the verdict peak.
          const second = verdictWindows
            .find((w) => w.run.id !== v.run.id && w.scored.score >= 40
              && Math.abs(w.scored.hour.time.getTime() - v.hour.time.getTime()) > 2 * 3600_000);
          return (
            <section className="verdict" aria-label="Best run verdict">
              <button type="button" className="verdict-main" onClick={() => jumpToRun(v.run.id)}>
                <span className="verdict-line">{v.label}: <strong className={light(v.score)}>{v.run.name}, {v.score}</strong> · {v.when}</span>
                <span className="verdict-sub">
                  {Math.round(v.hour.windKn)} kn {compass(v.hour.windDir)}
                  {tideKnown(v.hour) ? ` on the ${v.hour.tide} tide` : ''}
                  {v.hour.gustKn - v.hour.windKn >= 8 ? ` · gusts ${Math.round(v.hour.gustKn)} kn (score uses sustained wind)` : ''}
                </span>
                {second && (
                  <span className="verdict-second">
                    Second window: {second.run.name}, {second.scored.score} ·{' '}
                    {fmtDayLabel(second.scored.hour.time)} {fmtHour(second.start.hour.time)}–{fmtHour(new Date(second.end.hour.time.getTime() + 3600_000))}
                  </span>
                )}
              </button>
              {/* No NOW condition pills here: they duplicated the
                  Weather tab and read as contradicting a future
                  verdict. One slim link row keeps the tap path. */}
              <p className="verdict-links">
                <Link to="/tauranga/weather">Forecast now →</Link>
                <span aria-hidden>·</span>
                <LiveHarbourLink className="verdict-live" />
              </p>
            </section>
          );
        })()}
        <nav className="list-nav">
          <Segmented options={['all', 'harbour', 'coast'] as const} value={filter} onChange={(v) => startTransition(() => setFilter(v))} label="Area filter" />
          <label className="sort-label"><span className="sort-word">Sort</span>
            <select className="sort-select" value={sort} aria-label="Sort runs"
              onChange={(e) => startTransition(() => setSort(e.target.value as typeof sort))}>
              <option value="today">Best {sortDayLabel}</option>
              <option value="overall">Best overall</option>
              <option value="next2h">Best next 2 hours</option>
              <option value="soonest">Soonest best window</option>
              <option value="distance-asc">Distance: shortest first</option>
              <option value="distance-desc">Distance: longest first</option>
            </select>
          </label>
          <label className="sort-label ability">Ability
            <span className="ability-end">Beginner</span>
            <input type="range" min={5} max={20} step={1} value={speedKmh} aria-label="Ability, average speed in kilometres per hour"
              onChange={(e) => { const v = Number(e.target.value); setSpeedKmh(v); localStorage.setItem('foil-spots:speed', String(v)); }} />
            <span className="ability-end">Advanced</span>
            <span className="ability-val">{speedKmh} km/h</span>
          </label>
        </nav>
      </header>

      {error && (
        <p className="error" role="alert">
          Couldn't load forecast: {error}
          {data ? ' Showing the last forecast received.' : ''}{' '}
          <button type="button" className="retry-btn" onClick={() => forecast.refetch()}
            disabled={forecast.isFetching}>
            {forecast.isFetching ? 'Retrying…' : 'Retry'}
          </button>
        </p>
      )}
      {!data && !error && <p aria-live="polite">Loading forecast…</p>}
      {data && board.length === 0 && (
        <p className="error" role="alert">
          This forecast no longer covers the next 72 hours.{' '}
          <button type="button" className="retry-btn" onClick={() => forecast.refetch()}
            disabled={forecast.isFetching}>
            {forecast.isFetching ? 'Refreshing…' : 'Refresh'}
          </button>
        </p>
      )}

      {view === 'map' && data && shown.length > 0 && (() => {
        const maxIdx = maxIdxRef.current;
        const idx = mapIdx;
        const sel = shown[0].hours[idx];
        return (
          <div className="map-mode">
            <MapBoundary fallback={<div className="map-full map-unavailable">Map unavailable — reload the page to retry, or switch back to List.</div>}>
            <Suspense fallback={<div className="map-full" aria-label="Loading map" />}>
            <MapView
              runs={mapRuns}
              grid={windGrid.data ?? null}
              gridHour={(() => {
                if (!windGrid.data) return 0;
                const i = windGrid.data.times.findIndex((t) => new Date(t).getTime() >= sel.hour.time.getTime());
                return i === -1 ? windGrid.data.times.length - 1 : i;
              })()}
              layer={layer}
              // Wavefronts are a coast phenomenon: always the coast
              // point's components at the selected time, not whichever
              // area the top-ranked/filtered run happens to use.
              swells={data.coast.find((h) => h.time.getTime() === sel.hour.time.getTime())?.swells ?? sel.hour.swells}
            />
            </Suspense>
            </MapBoundary>
            <div className="map-controls">
              <div className="map-controls-row">
                <Tabs items={tabItems} label="Downwind views" />
                <button type="button" className="options-btn" aria-expanded={optionsOpen}
                  aria-controls="map-options"
                  aria-label="Map options" onClick={() => setOptionsOpen(!optionsOpen)}>
                  Options {optionsOpen ? '▴' : '▾'}
                </button>
              </div>
              <div id="map-options" className={`map-options${optionsOpen ? ' open' : ''}`}>
                <Segmented options={['all', 'harbour', 'coast'] as const} value={filter} onChange={(v) => startTransition(() => setFilter(v))} label="Area filter" />
                <Segmented options={['wind', 'swell', 'off'] as const} value={layer} onChange={setLayer} label="Animation layer" />
              </div>
              {layer === 'wind' && windGrid.isError && (
                <button type="button" className="map-note" onClick={() => windGrid.refetch()}
                  disabled={windGrid.isFetching}>
                  Wind animation unavailable — {windGrid.isFetching ? 'retrying…' : 'tap to retry'}
                </button>
              )}
            </div>
            <div className="timeline">
              <button type="button" className="play-btn" aria-label={playing ? 'Pause' : 'Play'}
                onClick={() => setPlaying(!playing)}>{playing ? '❚❚' : '▶'}</button>
              <div className="timeline-main">
                <div className="timeline-label">
                  <strong>{fmtDayLabel(sel.hour.time)} {fmtHour(sel.hour.time)}</strong>
                  <span>{Math.round(sel.hour.windKn)} kn {compass(sel.hour.windDir)}{tideKnown(sel.hour) ? ` · tide ${sel.hour.tide}` : ''}{sel.hour.isDay ? '' : ' · night'}</span>
                </div>
                <input type="range" min={0} max={maxIdx} value={idx} aria-label="Forecast time"
                  aria-valuetext={`${fmtDayLabel(sel.hour.time)} ${fmtHour(sel.hour.time)}`}
                  onChange={(e) => { setHourIdx(Number(e.target.value)); setPlaying(false); }} />
                <div className="timeline-days" aria-hidden>
                  {(dayGroups.get(shown[0].run.id) ?? []).map(([label, hs]) => (
                    // Late in the day "Today" is only a few hours wide; a
                    // label there overflows its segment, so keep just the tick.
                    <span key={label} style={{ flex: hs.length }}>{hs.length >= 6 ? label : ''}</span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {view === 'list' && data && shown.length > 0 && (
        <p className="strip-legend">
          Hourly: <span className="legend-swatch green" /> go
          <span className="legend-swatch amber" /> maybe
          <span className="legend-swatch red" /> no
          <span className="legend-now" /> white = now
        </p>
      )}
      {view === 'list' && (
        // Desktop: two independent columns dealt alternately (1,3,5… /
        // 2,4,6…) so the sorted order still reads across the top row
        // while an expanded card only pushes its own column down.
        // CSS columns would pack too, but fill down-then-across,
        // scrambling the ranking. Mobile keeps one column in order.
        <div className="card-grid">
          {(wideLayout ? [0, 1] : [0]).map((col) => (
            <div className="card-col" key={col}>
              {shown.filter((_, i) => !wideLayout || i % 2 === col).map((b) => {
                const cs = contextScore(b, sort, Date.now(), sortDayLabel);
                return (
                  <RunCard key={b.run.id} board={b} groups={dayGroups.get(b.run.id)}
                    open={openId === b.run.id} onToggle={toggleCard}
                    showTip={showTip} moveTip={moveTip} hideTip={hideTip}
                    pillScore={cs ?? b.window.peak.score}
                    pillLabel={cs === null ? 'best' : sort === 'today' ? sortDayLabel : 'next 2h'} speedKmh={speedKmh} />
                );
              })}
            </div>
          ))}
        </div>
      )}

      <div className="tooltip" role="tooltip" ref={tipRef} style={{ display: 'none' }} />

      <footer>
        Best windows use daylight hours only (sunrise–sunset); night hours are dimmed in the strip.
        Forecast data by <a href="https://open-meteo.com">Open-Meteo</a> (CC BY 4.0; free tier is
        non-commercial). Tide timing is modelled, not official LINZ predictions. Scores are
        estimates from the Tauranga DW Spot Guide — tune them against your sessions. Not for navigation.
      </footer>
    </main>
  );
}
