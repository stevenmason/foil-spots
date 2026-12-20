import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { fetchForecast, type Hour } from './weather';
import WindGraph from './WindGraph';
import Tabs from './Tabs';
import { DirArrow, LiveHarbourLink, TideCircle, compass, ft, periodText, tideKnown, tideSince } from './conditions';
import { tideExtrema } from './windgraph';

// Weather tab: the "what's it doing?" job, split out of the runs list
// (20 Dec 2026) so Runs can lead with the verdict. Right-now circles
// with direction arrows, wind-by-hour graph expanded by default, tide
// high/low times, swell detail, live harbour link. Shared by downwind
// and dock start; ?from=dock-start keeps the tab bar pointing back at
// the spots list instead of the runs.

const clockFmt = new Intl.DateTimeFormat('en-NZ', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Pacific/Auckland' });
const dayFmt = new Intl.DateTimeFormat('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Pacific/Auckland' });
const nzDateFmt = new Intl.DateTimeFormat('en-NZ', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Pacific/Auckland' });
const dayKey = (d: Date): string => {
  const parts = Object.fromEntries(nzDateFmt.formatToParts(d).map((x) => [x.type, x.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};
const fmtClock = (d: Date) => clockFmt.format(d).replace(' ', '').toLowerCase();
const dayLabel = (d: Date) => (dayKey(d) === dayKey(new Date()) ? 'Today' : dayFmt.format(d));

export default function Weather() {
  const [searchParams] = useSearchParams();
  const fromDock = searchParams.get('from') === 'dock-start';
  const forecast = useQuery({
    queryKey: ['forecast'],
    queryFn: fetchForecast,
    refetchInterval: 30 * 60_000,
    select: (d) => ({
      harbour: d.harbour.map((h) => ({ ...h, time: new Date(h.time) })),
      coast: d.coast.map((h) => ({ ...h, time: new Date(h.time) })),
    }),
  });
  const data = forecast.data ?? null;
  const error = forecast.error instanceof Error ? forecast.error.message : forecast.error ? String(forecast.error) : null;
  // Nearest forecast hour, matching the old Right-now overview.
  const nearest = (hs: Hour[] | undefined) => hs?.reduce((a, b) =>
    Math.abs(b.time.getTime() - Date.now()) < Math.abs(a.time.getTime() - Date.now()) ? b : a, hs[0]);
  const current = nearest(data?.harbour);
  const currentCoast = nearest(data?.coast);
  const fetchedAt = forecast.dataUpdatedAt ? new Date(forecast.dataUpdatedAt) : null;
  const comps = currentCoast?.swells ?? [];
  const swellTotal = Math.sqrt(comps.reduce((a, c) => a + c.heightM ** 2, 0));
  const dom = comps.length
    ? comps.reduce((a, c) => (c.heightM * c.periodS > a.heightM * a.periodS ? c : a), comps[0])
    : null;
  // Upcoming modelled tide extrema (next ~2 days), grouped by day.
  const extrema = data
    ? tideExtrema(data.harbour).filter((m) => m.time.getTime() > Date.now() - 3600_000).slice(0, 8)
    : [];

  return (
    <main>
      <header>
        <div className="view-toggle-top">
          {fromDock ? (
            <Tabs label="Dock start views" items={[
              { id: 'spots', label: 'Spots', to: '/tauranga/dock-start', active: false },
              { id: 'weather', label: 'Weather', to: '/tauranga/weather?from=dock-start', active: true },
            ]} />
          ) : (
            <Tabs label="Downwind views" items={[
              { id: 'runs', label: 'Runs', to: '/tauranga/downwind?view=list', active: false },
              { id: 'weather', label: 'Weather', to: '/tauranga/weather', active: true },
              { id: 'map', label: 'Map', to: '/tauranga/downwind?view=map', active: false },
            ]} />
          )}
        </div>
        <p className="crumbs"><Link to="/">Foil Spots</Link> / <Link to="/tauranga">Tauranga</Link> / Weather</p>
        <h1>Tauranga Weather</h1>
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

      {current && (
        <section className="overview" aria-label="Right now overview">
          <div className="ov-head"><span>Right now</span>
            {fetchedAt && <small className="updated">updated {dayKey(fetchedAt) === dayKey(new Date()) ? clockFmt.format(fetchedAt) : `${dayFmt.format(fetchedAt)} ${clockFmt.format(fetchedAt)}`}</small>}
          </div>
          <div className="ov-grid">
            <div className="kpi"><span className="kpi-icon"><DirArrow fromDeg={current.windDir} strength={current.windKn} max={30} token="accent-2" size={34} /></span><span className="ov-label">Wind</span><strong>{Math.round(current.windKn)} kn {compass(current.windDir)}</strong><small>{Math.round(current.windDir)}° · gusting {Math.round(current.gustKn)} kn</small></div>
            <div className="kpi"><span className="kpi-icon">{dom ? <DirArrow fromDeg={dom.dir} strength={swellTotal} max={2} token="green" size={34} /> : '—'}</span><span className="ov-label">Swell (coast)</span>
              {dom ? (
                <>
                  <strong>{ft(swellTotal)} {compass(dom.dir)}</strong>
                  <small>{dom.periodS > 0 ? `@ ${Math.round(dom.periodS)}s` : ''}{comps.length > 1 ? `${dom.periodS > 0 ? ' · ' : ''}${comps.length} components` : ''}</small>
                </>
              ) : <strong>—</strong>}
            </div>
            <div className="kpi">{tideKnown(current)
              ? <><TideCircle levelM={current.seaLevelM} tide={current.tide} clipId="weather-tide-clip" /><span className="ov-label">Tide</span><strong>{current.tide}</strong><small>{tideSince(current) ?? ''}</small></>
              : <><span className="kpi-icon">—</span><span className="ov-label">Tide</span><strong>—</strong><small>no sea-level data</small></>}</div>
            <div className="kpi"><span className="kpi-icon"><DirArrow fromDeg={current.windDir} strength={current.gustKn} max={45} token="amber" size={34} /></span><span className="ov-label">Gusts</span><strong>{Math.round(current.gustKn)} kn</strong><small>{current.gustKn - current.windKn >= 8 ? 'gusty — score uses sustained wind' : 'close to sustained wind'}</small></div>
          </div>
          {data && <WindGraph hours={data.harbour} defaultOpen />}
        </section>
      )}

      {extrema.length > 0 && (
        <section className="overview" aria-label="Tide times">
          <div className="ov-head"><span>Tide times</span><small className="updated">modelled, not official LINZ</small></div>
          <ul className="tide-times">
            {extrema.map((m) => (
              <li key={m.time.getTime()}>
                <span className="tide-time-day">{dayLabel(m.time)}</span>
                <span>{m.type === 'high' ? '▲ High' : '▼ Low'}</span>
                <strong>{fmtClock(m.time)}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}

      {comps.length > 0 && (
        <section className="overview" aria-label="Swell detail">
          <div className="ov-head"><span>Swell detail (coast)</span></div>
          <ul className="swell-detail">
            {comps.map((c) => (
              <li key={c.kind}>
                <DirArrow fromDeg={c.dir} strength={c.heightM} max={2} token={c.kind === 'wind' ? 'muted-2' : 'green'} />
                <span>{c.kind === 'wind' ? 'Wind wave' : c.kind === 'primary' ? 'Swell' : 'Swell 2'}</span>
                <strong>{ft(c.heightM)} {compass(c.dir)}{periodText(c.periodS)}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="weather-live"><LiveHarbourLink /></p>

      <footer>
        Forecast data by <a href="https://open-meteo.com">Open-Meteo</a> (CC BY 4.0; free tier is
        non-commercial). Tide timing is modelled from sea level, not official LINZ predictions.
        Arrows point where wind and swell are heading.
      </footer>
    </main>
  );
}
