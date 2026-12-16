import { useEffect, useMemo, useState } from 'react';
import { RUNS, type Run } from './runs';
import { fetchForecast, type Hour } from './weather';
import { scoreRun, light, type ScoredHour } from './scoring';
import MapView from './MapView';

const compass = (deg: number) =>
  ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][
    Math.round(((deg % 360) / 22.5)) % 16
  ];

const fmtHour = (d: Date) =>
  d.toLocaleTimeString('en-NZ', { hour: 'numeric', hour12: true, timeZone: 'Pacific/Auckland' }).replace(' ', '');
const fmtDay = (d: Date) =>
  d.toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Pacific/Auckland' });

interface RunBoard {
  run: Run;
  hours: ScoredHour[]; // next 72h from now
  best: ScoredHour;
}

export default function App() {
  const [data, setData] = useState<{ harbour: Hour[]; coast: Hour[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const params = new URLSearchParams(window.location.search);
  const [filter, setFilter] = useState<'all' | 'harbour' | 'coast'>(
    params.get('filter') === 'harbour' || params.get('filter') === 'coast' ? params.get('filter') as 'harbour' | 'coast' : 'all',
  );
  const [openId, setOpenId] = useState<string | null>(null);
  const [view, setView] = useState<'list' | 'map'>(params.get('view') === 'map' ? 'map' : 'list');

  useEffect(() => {
    fetchForecast().then(setData).catch((e) => setError(String(e)));
  }, []);

  const board = useMemo<RunBoard[]>(() => {
    if (!data) return [];
    const now = Date.now();
    return RUNS.map((run) => {
      const src = run.area === 'coast' ? data.coast : data.harbour;
      const hours = src
        .filter((h) => h.time.getTime() >= now - 3600_000 && h.time.getTime() < now + 72 * 3600_000)
        .map((h) => scoreRun(run, h));
      const best = hours.reduce((a, b) => (b.score > a.score ? b : a), hours[0]);
      return { run, hours, best };
    }).sort((a, b) => b.best.score - a.best.score);
  }, [data]);

  const current = data?.harbour.find((h) => Math.abs(h.time.getTime() - Date.now()) < 3600_000) ?? data?.harbour[24];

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
        <nav>
          {(['all', 'harbour', 'coast'] as const).map((f) => (
            <button key={f} className={filter === f ? 'active' : ''} onClick={() => setFilter(f)}>
              {f[0].toUpperCase() + f.slice(1)}
            </button>
          ))}
          <span className="spacer" />
          {(['list', 'map'] as const).map((v) => (
            <button key={v} className={view === v ? 'active' : ''} onClick={() => setView(v)}>
              {v[0].toUpperCase() + v.slice(1)}
            </button>
          ))}
        </nav>
      </header>

      {error && <p className="error">Couldn't load forecast: {error}</p>}
      {!data && !error && <p>Loading forecast…</p>}

      {view === 'map' && data && (
        <MapView
          runs={board
            .filter((b) => filter === 'all' || b.run.area === filter)
            .map((b) => ({
              run: b.run,
              bestScore: b.best.score,
              bestLabel: `${fmtDay(b.best.hour.time)} ${fmtHour(b.best.hour.time)}`,
            }))}
          onSelect={(id) => { setOpenId(id); setView('list'); }}
        />
      )}

      {view === 'list' && board
        .filter((b) => filter === 'all' || b.run.area === filter)
        .map(({ run, hours, best }) => (
          <article key={run.id} className={`card ${light(best.score)}`}>
            <button className="card-head" onClick={() => setOpenId(openId === run.id ? null : run.id)}>
              <span className="dot" />
              <span className="name">
                {run.name}
                {run.distanceKm && <small> {run.distanceKm} km</small>}
              </span>
              <span className="best">
                Best {fmtDay(best.hour.time)} {fmtHour(best.hour.time)} · {best.score}
              </span>
            </button>
            <div className="strip" title="Hourly score, next 72 hours">
              {hours.map((s, i) => (
                <span
                  key={i}
                  className={`cell ${light(s.score)}`}
                  title={`${fmtDay(s.hour.time)} ${fmtHour(s.hour.time)} — ${s.score} (${Math.round(s.hour.windKn)} kn ${compass(s.hour.windDir)}, tide ${s.hour.tide})`}
                />
              ))}
            </div>
            {openId === run.id && (
              <div className="detail">
                <p>{run.notes}</p>
                <p>
                  Ideal: {run.variants.map((v) =>
                    `${v.label ? v.label + ': ' : ''}wind ${v.windMin % 360}–${v.windMax % 360}° (best ${v.windOptMin % 360}–${v.windOptMax % 360}°), ${v.minWindKn}+ kn, tide ${v.tide}${v.tideOffsetH ? ` ~${v.tideOffsetH}h after ${v.tide === 'incoming' ? 'low' : 'high'}` : ''}`
                  ).join(' · ')}
                </p>
                <p>
                  Best window score breakdown — direction {Math.round(best.parts.direction)},
                  strength {Math.round(best.parts.strength)}, tide {Math.round(best.parts.tide)}.
                </p>
              </div>
            )}
          </article>
        ))}

      <footer>
        Forecast data by <a href="https://open-meteo.com">Open-Meteo</a> (CC BY 4.0; free tier is
        non-commercial). Tide timing is modelled, not official LINZ predictions. Scores are
        estimates from the Tauranga DW Spot Guide — tune them against your sessions. Not for navigation.
      </footer>
    </main>
  );
}
