import { useId, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { Hour } from './weather';
import { useForecast } from './useForecast';
import { HOUR_MS, clockFmt, dayFmt, dayKey, fmtClock } from './nztime';
import WindGraph, { SwellGraph } from './WindGraph';
import Tabs from './Tabs';
import { TabHeading } from './Logo';
import LiveHarbourCard from './LiveHarbourCard';
import type { LocationConfig } from './locations';
import { DirArrow, TideCircle, compass, ft, periodText, tideKnown, tideSince } from './conditions';
import { combinedSwellFt, dominantSwell, tideExtrema } from './windgraph';
import { WeatherLoading } from './Loading';

// Weather tab: the "what's it doing?" job, split out of the runs list
// (20 Dec 2026) so Runs can lead with the verdict. Forecast-now
// circles with direction arrows, wind/swell-by-hour graphs, swell
// detail, tide high/low times. Every card except Forecast now is
// collapsible with the choice remembered, same toggle as the graphs.
// Shared by downwind, dock start and surf foil; ?from=dock-start /
// ?from=surf-foil keeps the tab bar pointing back at the spots list
// instead of the runs.

const dayLabel = (d: Date) => (dayKey(d) === dayKey(new Date()) ? 'Today' : dayFmt.format(d));

// Collapsible Weather card, mirroring the graph toggle (WindGraph):
// starts open, a remembered choice always wins over the default.
function CollapsibleCard({ title, note, storageKey, children }: {
  title: string; note?: string; storageKey: string; children: ReactNode;
}) {
  const [open, setOpen] = useState(() => {
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored === 'open' || stored === 'closed') return stored === 'open';
    } catch { /* private mode */ }
    return true;
  });
  const panelId = useId();
  const toggle = () => {
    setOpen((prev) => {
      try { localStorage.setItem(storageKey, prev ? 'closed' : 'open'); } catch { /* private mode */ }
      return !prev;
    });
  };
  return (
    <section className="overview collapsible-card" aria-label={title}>
      <button type="button" className="wg-toggle" aria-expanded={open} aria-controls={panelId} onClick={toggle}>
        <span>{title}{note && <> <small className="updated">{note}</small></>}</span>
        <span className="chevron" aria-hidden>{open ? '▾' : '▸'}</span>
      </button>
      {open && <div id={panelId}>{children}</div>}
    </section>
  );
}

export default function Weather({ location }: { location: LocationConfig }) {
  const [searchParams] = useSearchParams();
  const fromDock = searchParams.get('from') === 'dock-start' && location.pumpSpots.length > 0;
  const fromSurf = searchParams.get('from') === 'surf-foil' && location.surfSpots.length > 0;
  const forecast = useForecast(location);
  const data = forecast.data ?? null;
  const error = forecast.error instanceof Error ? forecast.error.message : forecast.error ? String(forecast.error) : null;
  // Nearest forecast hour, matching the old Right-now overview.
  const nearest = (hs: Hour[] | undefined) => hs?.reduce((a, b) =>
    Math.abs(b.time.getTime() - Date.now()) < Math.abs(a.time.getTime() - Date.now()) ? b : a, hs[0]);
  const current = nearest(data?.harbour);
  const currentCoast = nearest(data?.coast);
  const fetchedAt = forecast.dataUpdatedAt ? new Date(forecast.dataUpdatedAt) : null;
  const comps = currentCoast?.swells ?? [];
  // Shared helpers so the circle, swell graph and tooltips agree.
  const swellTotalFt = currentCoast ? combinedSwellFt(currentCoast) : 0;
  const dom = currentCoast ? dominantSwell(currentCoast) : null;
  // Upcoming harmonic tide extrema (next ~2 days), grouped by day.
  const extrema = data && location.tideStation
    ? tideExtrema(data.harbour, location.tideStation).filter((m) => m.time.getTime() > Date.now() - HOUR_MS).slice(0, 8)
    : [];

  return (
    <main>
      <header>
        <div className="view-toggle-top">
          {fromDock ? (
            <Tabs label="Dock start views" items={[
              { id: 'spots', label: 'Spots', to: `/${location.slug}/dock-start?view=spots`, active: false },
              { id: 'weather', label: 'Weather', to: `/${location.slug}/weather?from=dock-start`, active: true },
              { id: 'map', label: 'Map', to: `/${location.slug}/dock-start?view=map`, active: false },
            ]} />
          ) : fromSurf ? (
            <Tabs label="Surf foil views" items={[
              { id: 'spots', label: 'Spots', to: `/${location.slug}/surf-foil?view=spots`, active: false },
              { id: 'weather', label: 'Weather', to: `/${location.slug}/weather?from=surf-foil`, active: true },
              { id: 'map', label: 'Map', to: `/${location.slug}/surf-foil?view=map`, active: false },
            ]} />
          ) : (
            <Tabs label="Downwind views" items={[
              { id: 'runs', label: 'Runs', to: `/${location.slug}/downwind?view=list`, active: false },
              { id: 'weather', label: 'Weather', to: `/${location.slug}/weather`, active: true },
              { id: 'map', label: 'Map', to: `/${location.slug}/downwind?view=map`, active: false },
            ]} />
          )}
        </div>
        <TabHeading title={`${location.name} weather`}>
          <Link to={`/${location.slug}`}>{location.name}</Link> / Weather{fetchedAt && <> · updated {dayKey(fetchedAt) === dayKey(new Date()) ? clockFmt.format(fetchedAt) : `${dayFmt.format(fetchedAt)} ${clockFmt.format(fetchedAt)}`}</>}
        </TabHeading>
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
      {!data && !error && <WeatherLoading lake={!location.tideStation} />}

      {current && (
        <section className="overview" aria-label="Forecast now overview">
          <div className="ov-head"><span>Forecast now{location.weatherPointLabel && <> <small className="updated">{location.weatherPointLabel}</small></>}</span></div>
          <div className={`ov-grid${location.tideStation ? '' : ' two'}`}>
            <div className="kpi"><span className="kpi-icon"><DirArrow fromDeg={current.windDir} strength={current.windKn} max={30} token="accent-2" size={26} /></span><span className="ov-label">Wind</span><strong>{Math.round(current.windKn)} kn {compass(current.windDir)}</strong><small>gusts {Math.round(current.gustKn)} kn</small></div>
            {/* "Waves", not "Swell": the height is the combined total
                incl. wind wave, and the dominant component can be
                offshore wind sea. Blue like wind — green is the
                score "go" colour and would read as a verdict here.
                Swell by hour / Swell detail keep component naming. */}
            {location.tideStation && <div className="kpi"><span className="kpi-icon">{dom ? <DirArrow fromDeg={dom.dir} strength={swellTotalFt} max={6} token="accent-2" size={26} /> : '—'}</span><span className="ov-label">Waves</span>
              {dom ? (
                <>
                  <strong>{swellTotalFt.toFixed(1)} ft {compass(dom.dir)}</strong>
                  <small>{dom.periodS > 0 ? `@ ${Math.round(dom.periodS)}s` : 'combined'}</small>
                </>
              ) : <strong>—</strong>}
            </div>}
            {!location.tideStation && <div className="kpi"><span className="kpi-icon">—</span><span className="ov-label">Lake</span><strong>no tide</strong><small>no ocean swell</small></div>}
            {location.tideStation && <div className="kpi">{tideKnown(current)
              ? <><TideCircle levelM={current.seaLevelM} tide={current.tide} clipId="weather-tide-clip" hatM={location.tideHatM} /><span className="ov-label">Tide</span><strong>{current.tide}</strong><small>{tideSince(current) ?? ''}</small></>
              : <><span className="kpi-icon">—</span><span className="ov-label">Tide</span><strong>—</strong><small>no tide data</small></>}</div>}
          </div>
        </section>
      )}

      {location.liveHarbour && <LiveHarbourCard liveHarbour={location.liveHarbour} />}

      {current && data && (
        <section className="overview graph-card" aria-label="Wind by hour">
          <WindGraph hours={data.harbour} defaultOpen tideStation={location.tideStation} />
        </section>
      )}

      {current && data && location.tideStation && (
        <section className="overview graph-card" aria-label="Swell by hour">
          {/* Coast point: swell is a coast story, harbour marine grid
              is sheltered/coarse. Tide marks ride along from the same
              series' tide. */}
          <SwellGraph hours={data.coast} defaultOpen tideStation={location.tideStation} />
        </section>
      )}

      {location.tideStation && comps.length > 0 && (
        <CollapsibleCard title="Swell detail" storageKey="foil-spots:swell-detail">
          <ul className="swell-detail">
            {comps.map((c) => (
              <li key={c.kind}>
                <DirArrow fromDeg={c.dir} strength={c.heightM} max={2} token={c.kind === 'wind' ? 'muted-2' : 'green'} />
                <span>{c.kind === 'wind' ? 'Wind wave' : c.kind === 'primary' ? 'Swell' : 'Swell 2'}</span>
                <strong>{ft(c.heightM)} {compass(c.dir)}{periodText(c.periodS)}</strong>
              </li>
            ))}
          </ul>
        </CollapsibleCard>
      )}

      {extrema.length > 0 && (
        <CollapsibleCard title="Tide times" note="LINZ harmonic · m above chart datum" storageKey="foil-spots:tide-times">
          <ul className="tide-times">
            {extrema.map((m) => (
              <li key={m.time.getTime()}>
                <span className="tide-time-day">{dayLabel(m.time)}</span>
                <span>{m.type === 'high' ? '▲ High' : '▼ Low'}</span>
                <strong>{fmtClock(m.time)} · {m.heightM.toFixed(1)} m</strong>
              </li>
            ))}
          </ul>
        </CollapsibleCard>
      )}

      <footer>
        Forecast data by <a href="https://open-meteo.com">Open-Meteo</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>; free tier is
        non-commercial). {location.tideStation && <>Tide computed locally from LINZ harmonic constituents (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>); astronomical prediction only, not for navigation.</>}
        {location.tideStation ? 'Arrows point where wind and waves are heading.' : 'Arrows point where the wind is heading.'}
        {location.weatherSeriesNote && <> {location.weatherSeriesNote}</>}
      </footer>
    </main>
  );
}
