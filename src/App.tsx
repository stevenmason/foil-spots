import { useEffect, useMemo, useState } from 'react';
import { RUNS, type Run } from './runs';
import { fetchForecast, type Hour } from './weather';
import { scoreRun, light, type ScoredHour } from './scoring';
import MapView from './MapView';

const compass = (deg: number) =>
  ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][
    Math.round((deg % 360) / 22.5) % 16
  ];

const fmtHour = (d: Date) =>
  d.toLocaleTimeString('en-NZ', { hour: 'numeric', hour12: true, timeZone: 'Pacific/Auckland' }).replace(' ', '');
const dayKey = (d: Date) => d.toLocaleDateString('en-NZ', { timeZone: 'Pacific/Auckland' });

function fmtDayLabel(d: Date): string {
  const today = dayKey(new Date());
  const tomorrow = dayKey(new Date(Date.now() + 86400_000));
  if (dayKey(d) === today) return 'Today';
  if (dayKey(d) === tomorrow) return 'Tomorrow';
  return d.toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Pacific/Auckland' });
}

const verdict = (score: number) => (score >= 70 ? 'On' : score >= 40 ? 'Marginal' : 'Off');

const nzHour = (d: Date) =>
  Number(d.toLocaleString('en-NZ', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Pacific/Auckland' })) % 24;
const nzMinutes = (d: Date) =>
  Number(d.toLocaleString('en-NZ', { minute: 'numeric', timeZone: 'Pacific/Auckland' }));

function groupByDay(hours: ScoredHour[]): [string, ScoredHour[]][] {
  const groups = new Map<string, ScoredHour[]>();
  for (const h of hours) {
    const label = fmtDayLabel(h.hour.time);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label)!.push(h);
  }
  return [...groups.entries()];
}

interface Window { start: ScoredHour; end: ScoredHour; peak: ScoredHour }

function bestWindow(hours: ScoredHour[]): Window {
  // Daylight hours only: a 2am "best window" helps nobody. Night stays
  // visible (dimmed) in the strip for context.
  const day = hours.filter((h) => h.hour.isDay);
  const pool = day.length ? day : hours;
  const peak = pool.reduce((a, b) => (b.score > a.score ? b : a), pool[0]);
  const threshold = Math.max(40, peak.score - 15);
  const idx = hours.indexOf(peak);
  let s = idx, e = idx;
  while (s > 0 && hours[s - 1].score >= threshold && hours[s - 1].hour.isDay) s--;
  while (e < hours.length - 1 && hours[e + 1].score >= threshold && hours[e + 1].hour.isDay) e++;
  return { start: hours[s], end: hours[e], peak };
}

function Segmented<T extends string>({ options, value, onChange, label }: {
  options: readonly T[]; value: T; onChange: (v: T) => void; label: string;
}) {
  return (
    <div className="segmented" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o} role="tab" aria-selected={value === o}
          className={value === o ? 'active' : ''} onClick={() => onChange(o)}>
          {o[0].toUpperCase() + o.slice(1)}
        </button>
      ))}
    </div>
  );
}

interface RunBoard { run: Run; hours: ScoredHour[]; window: Window; now: ScoredHour }

export default function App() {
  const [data, setData] = useState<{ harbour: Hour[]; coast: Hour[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const params = new URLSearchParams(window.location.search);
  const [filter, setFilter] = useState<'all' | 'harbour' | 'coast'>(
    params.get('filter') === 'harbour' || params.get('filter') === 'coast' ? (params.get('filter') as 'harbour' | 'coast') : 'all',
  );
  const [openId, setOpenId] = useState<string | null>(null);
  const [view, setView] = useState<'list' | 'map'>(params.get('view') === 'map' ? 'map' : 'list');

  useEffect(() => { fetchForecast().then(setData).catch((e) => setError(String(e))); }, []);

  const board = useMemo<RunBoard[]>(() => {
    if (!data) return [];
    const now = Date.now();
    return RUNS.map((run) => {
      const src = run.area === 'coast' ? data.coast : data.harbour;
      const hours = src
        .filter((h) => h.time.getTime() >= now - 3600_000 && h.time.getTime() < now + 72 * 3600_000)
        .map((h) => scoreRun(run, h));
      return { run, hours, window: bestWindow(hours), now: hours[0] };
    }).sort((a, b) => b.window.peak.score - a.window.peak.score);
  }, [data]);

  const current = data?.harbour.find((h) => Math.abs(h.time.getTime() - Date.now()) < 3600_000) ?? data?.harbour[24];
  const shown = board.filter((b) => filter === 'all' || b.run.area === filter);
  const top = shown[0];

  return (
    <main>
      <header>
        <h1>Tauranga Downwind Runs</h1>
        {current && (
          <p className="current">
            Now: {Math.round(current.windKn)} kn {compass(current.windDir)} ({Math.round(current.windDir)}°),
            gusting {Math.round(current.gustKn)} · swell {current.swellM.toFixed(1)} m {compass(current.swellDir)} @{' '}
            {Math.round(current.swellPeriodS)}s · tide {current.tide}
          </p>
        )}
        {top && (
          <p className="best-bet">
            Best bet: <strong>{top.run.name}</strong> — {fmtDayLabel(top.window.peak.hour.time)}{' '}
            {fmtHour(top.window.start.hour.time)}–{fmtHour(new Date(top.window.end.hour.time.getTime() + 3600_000))},
            score {top.window.peak.score}
          </p>
        )}
        <nav>
          <Segmented options={['all', 'harbour', 'coast'] as const} value={filter} onChange={setFilter} label="Area filter" />
          <Segmented options={['list', 'map'] as const} value={view} onChange={setView} label="View" />
        </nav>
      </header>

      {error && <p className="error">Couldn't load forecast: {error}</p>}
      {!data && !error && <p>Loading forecast…</p>}

      {view === 'map' && data && (
        <MapView
          runs={shown.map((b) => ({
            run: b.run,
            bestScore: b.window.peak.score,
            bestLabel: `${fmtDayLabel(b.window.peak.hour.time)} ${fmtHour(b.window.start.hour.time)}–${fmtHour(new Date(b.window.end.hour.time.getTime() + 3600_000))}`,
          }))}
          onSelect={(id) => { setOpenId(id); setView('list'); }}
        />
      )}

      {view === 'list' && shown.map(({ run, hours, window: w, now }) => {
        const peak = w.peak;
        const open = openId === run.id;
        return (
          <article key={run.id} className={`card ${light(peak.score)}`}>
            <button className="card-head" aria-expanded={open} onClick={() => setOpenId(open ? null : run.id)}>
              <span className="name">
                {run.name}
                {run.distanceKm && <small> {run.distanceKm} km</small>}
                <span className="meta">
                  {fmtDayLabel(peak.hour.time)} {fmtHour(w.start.hour.time)}–
                  {fmtHour(new Date(w.end.hour.time.getTime() + 3600_000))} ·{' '}
                  {Math.round(peak.hour.windKn)} kn {compass(peak.hour.windDir)} · tide {peak.hour.tide}
                  {peak.variantLabel && <> · {peak.variantLabel}</>}
                </span>
              </span>
              <span className={`pill ${light(peak.score)}`}>
                {peak.score}<small>{verdict(peak.score)}</small>
              </span>
              <span className="chevron" aria-hidden>{open ? '▾' : '▸'}</span>
            </button>
            <div className="day-strips">
              {groupByDay(hours).map(([label, dayHours]) => (
                <div className="day-row" key={label}>
                  <span className="day-label">{label}</span>
                  <div className="strip" aria-hidden>
                    {Array.from({ length: 24 }, (_, h) => {
                      const s = dayHours.find((x) => nzHour(x.hour.time) === h);
                      return s ? (
                        <span key={h} className={`cell ${light(s.score)}${s.hour.isDay ? '' : ' night'}`}
                          title={`${label} ${fmtHour(s.hour.time)} — ${s.score}${s.hour.isDay ? '' : ' (night)'} (${Math.round(s.hour.windKn)} kn ${compass(s.hour.windDir)}, tide ${s.hour.tide})`} />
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
              ))}
              <div className="strip-labels" aria-hidden>
                <span style={{ left: '0%' }}>12am</span>
                <span style={{ left: '25%' }}>6am</span>
                <span style={{ left: '50%' }}>12pm</span>
                <span style={{ left: '75%' }}>6pm</span>
                <span style={{ left: '100%' }}>12am</span>
              </div>
              <p className="now-note">White line = now · score {now.score}</p>
            </div>
            {open && (
              <div className="detail">
                <p>{run.notes}</p>
                <p>
                  Ideal: {run.variants.map((v) =>
                    `${v.label ? v.label + ': ' : ''}wind ${v.windMin % 360}–${v.windMax % 360}° (best ${v.windOptMin % 360}–${v.windOptMax % 360}°), ${v.minWindKn}+ kn, tide ${v.tide}${v.tideOffsetH ? ` ~${v.tideOffsetH}h after ${v.tide === 'incoming' ? 'low' : 'high'}` : ''}`,
                  ).join(' · ')}
                </p>
                <p>
                  At peak ({fmtDayLabel(peak.hour.time)} {fmtHour(peak.hour.time)}): direction{' '}
                  {Math.round(peak.parts.direction)}, strength {Math.round(peak.parts.strength)},
                  tide {Math.round(peak.parts.tide)} · gusts {Math.round(peak.hour.gustKn)} kn ·
                  swell {peak.hour.swellM.toFixed(1)} m {compass(peak.hour.swellDir)}
                </p>
              </div>
            )}
          </article>
        );
      })}

      <footer>
        Best windows use daylight hours only (sunrise–sunset); night hours are dimmed in the strip.
        Forecast data by <a href="https://open-meteo.com">Open-Meteo</a> (CC BY 4.0; free tier is
        non-commercial). Tide timing is modelled, not official LINZ predictions. Scores are
        estimates from the Tauranga DW Spot Guide — tune them against your sessions. Not for navigation.
      </footer>
    </main>
  );
}
