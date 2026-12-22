import { Link } from 'react-router-dom';
import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Run } from './runs';
import type { LocationConfig } from './locations';
import type { Hour } from './weather';
import { useForecast } from './useForecast';
import { useWideLayout } from './hooks';
import { useDownwindNav } from './useDownwindNav';
import {
  HOUR_MS, clockFmt, dayFmt, dayKey, fmtDayLabel, fmtHour,
} from './nztime';
import { scoreRun, light, type ScoredHour } from './scoring';
import { downwindWhy } from './map-content';
import UnifiedMap from './UnifiedMap';
import {
  accessNote, bestWindow, byRankPeak, contextScore, isScoreSort, sortBoards, sortDay,
  type RunBoard,
} from './daylogic';
import { pickVerdict, rankVerdictWindows, verdictWord } from './verdict';
import Tabs from './Tabs';
import { LiveHarbourLink, compass, ft, periodText, tideKnown, tideSince } from './conditions';
import { cssVar, type TokenName } from './theme';
import { RunCard } from './RunCard';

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

export default function Downwind({ location }: { location: LocationConfig }) {
  const forecast = useForecast(location);
  const data = forecast.data ?? null;
  const error = forecast.error instanceof Error ? forecast.error.message : forecast.error ? String(forecast.error) : null;
  const {
    searchParams, view, filter, sort, layer, openId,
    setFilter, setSort, setLayer, toggleCard, setOpenRun, jumpToRun, setStoredView,
  } = useDownwindNav(data !== null, location.runs);
  const [speedKmh, setSpeedKmh] = useState(() => {
    const v = Number(localStorage.getItem('foil-spots:speed'));
    return v >= 5 && v <= 20 ? v : 12;
  });
  // Ability only sets each card's ~time estimate, so it sits behind
  // a labelled toggle instead of competing with filter/sort (the
  // controls that change the list) on first load. The current value
  // stays visible on the toggle, and the open state is remembered
  // so anyone who wants the slider out keeps it out.
  const [abilityOpen, setAbilityOpen] = useState(
    () => localStorage.getItem('foil-spots:ability-open') === '1',
  );
  const toggleAbility = () => {
    setAbilityOpen((open) => {
      localStorage.setItem('foil-spots:ability-open', open ? '0' : '1');
      return !open;
    });
  };
  const wideLayout = useWideLayout();
  // Tooltip is fully imperative (one DOM node, no React state) so hovering
  // across hour cells never re-renders the board.
  const tipRef = useRef<HTMLDivElement>(null);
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
  }, [hideTip]);
  const showTip = useCallback((run: Run, s: ScoredHour, x: number, y: number) => {
    const el = tipRef.current;
    if (!el) return;
    const h = s.hour;
    const arrow = (from: number, strength: number, max: number, token: TokenName) => {
      const scale = 0.6 + Math.min(1, strength / max) * 0.7;
      const op = 0.45 + Math.min(1, strength / max) * 0.55;
      return `<svg class="dir-arrow" width="22" height="22" viewBox="0 0 24 24" style="transform:rotate(${(from + 180) % 360}deg) scale(${scale});opacity:${op};color:${cssVar(token)}"><path d="M12 2 L17 14 L12 11 L7 14 Z" fill="currentColor"/><rect x="11" y="11" width="2" height="9" fill="currentColor"/></svg>`;
    };
    const tidePct = Math.max(4, Math.min(96, (h.seaLevelM / location.tideHatM) * 100)); // m above chart datum
    const bar = (name: string, v: number) =>
      `<div class="tip-bar"><span>${name}</span><span class="bar"><span class="${light(v)}" style="width:${Math.round(v)}%"></span></span><span>${Math.round(v)}</span></div>`;
    el.innerHTML = `
      <div class="tip-head"><strong>${run.name}</strong>
        <span class="pill ${light(s.score)}">${s.score}<small>${verdictWord(s.score)}</small></span></div>
      <p class="tip-time">${fmtDayLabel(h.time)} ${fmtHour(h.time)}${s.variantLabel ? ` · ${s.variantLabel}` : ''}</p>
      <ul>
        <li>${arrow(h.windDir, h.windKn, 30, 'accent-2')} Wind ${Math.round(h.windKn)} kn ${compass(h.windDir)} (${Math.round(h.windDir)}°), gusting ${Math.round(h.gustKn)} kn</li>
        ${run.area === 'coast' ? h.swells.map((c) => `<li>${arrow(c.dir, c.heightM, 2, c.kind === 'wind' ? 'muted-2' : 'green')} ${c.kind === 'wind' ? 'Wind wave' : c.kind === 'primary' ? 'Swell' : 'Swell 2'} ${ft(c.heightM)} ${compass(c.dir)}${periodText(c.periodS)}</li>`).join('')
          // Coast runs ignore tide; naming it implies it scored.
          : `<li>${tideKnown(h)
            ? `<span class="tide-gauge"><span class="tide-fill" style="height:${tidePct}%"></span><span class="tide-arrow">${h.tide === 'incoming' ? '▲' : '▼'}</span></span>
          Tide ${h.tide}${tideSince(h) ? ` · ${tideSince(h)}` : ''}`
            : 'Tide unknown'}</li>`}
      </ul>
      <div class="tip-bars">${bar('Direction', s.parts.direction)}${bar('Strength', s.parts.strength)}${run.area === 'coast' ? bar('Swell', s.parts.swell) : bar('Tide', s.parts.tide)}</div>
      <ul class="tip-why">${downwindWhy(run, s).map((w) => `<li>${w}</li>`).join('')}</ul>`;
    el.style.display = 'block';
    moveTip(x, y);
  }, [moveTip, location.tideHatM]);

  const fetchedAt = forecast.dataUpdatedAt ? new Date(forecast.dataUpdatedAt) : null;

  const board = useMemo<RunBoard[]>(() => {
    if (!data) return [];
    const now = Date.now();
    return location.runs.flatMap((run) => {
      const src = run.area === 'coast' ? data.coast : data.harbour;
      const hours = src
        .filter((h) => h.time.getTime() >= now - HOUR_MS && h.time.getTime() < now + 72 * HOUR_MS)
        .map((h) => scoreRun(run, h));
      // "Now" is the nearest forecast hour, not hours[0]: the window
      // starts up to an hour in the past, so at 10:59 hours[0] is the
      // 10am score while 11am is a minute away.
      const nowHour = hours.reduce((a, b) =>
        Math.abs(b.hour.time.getTime() - now) < Math.abs(a.hour.time.getTime() - now) ? b : a, hours[0]);
      return hours.length ? [{ run, hours, window: bestWindow(hours, now), now: nowHour }] : [];
    }).sort(byRankPeak);
  }, [data, location.runs]);

  // Nearest hour, not first-within-an-hour (which is the previous hour
  // for most of the clock hour). Overview only renders when the board
  // has in-window hours, so the nearest hour is always close to now.
  const nearestHour = (hs: Hour[] | undefined) => hs?.reduce((a, b) =>
    Math.abs(b.time.getTime() - Date.now()) < Math.abs(a.time.getTime() - Date.now()) ? b : a, hs[0]);
  const current = nearestHour(data?.harbour);
  const shown = useMemo(() => sortBoards(
    board.filter((b) => filter === 'all' || b.run.area === filter),
    sort, Date.now(), sortDay(board, Date.now()),
  ), [board, filter, sort]);
  const dayGroups = useMemo(
    () => new Map(board.map((b) => [b.run.id, groupByDay(b.hours)])),
    [board],
  );
  // Any shown run gates the verdict section; pickVerdict ranks its
  // own daylight-only fallback from the shown board (verdict.ts).
  const top = shown[0];
  // Verdict day windows ranked like the default sort (verdict.ts).
  const verdictDay = sortDay(board, Date.now());
  const verdictWindows = useMemo(
    () => rankVerdictWindows(shown, verdictDay, Date.now()),
    [shown, verdictDay],
  );
  // Runs | Weather | Map: Runs/Map are this route's view param (legacy
  // ?view=map links keep working), Weather is its own route. Tab
  // switches push history so Back returns to the previous tab.
  const tabHref = (v: 'list' | 'map') => {
    const next = new URLSearchParams(searchParams);
    next.set('view', v);
    return `/${location.slug}/downwind?${next.toString()}`;
  };
  // Label for the default sort + its pills: Best today while daylight
  // remains, Best tomorrow after (same helper the ranking uses).
  const sortDayLabel = verdictDay;
  const tabItems = [
    { id: 'runs', label: 'Runs', to: tabHref('list'), active: view === 'list', onClick: () => setStoredView('list') },
    { id: 'weather', label: 'Weather', to: `/${location.slug}/weather`, active: false },
    { id: 'map', label: 'Map', to: tabHref('map'), active: view === 'map', onClick: () => setStoredView('map') },
  ];

  return (
    <main className={view === 'map' && data ? 'map-open' : undefined}>
      <header>
        <div className="view-toggle-top">
          <Tabs items={tabItems} label="Downwind views" />
        </div>
        <h1>{location.name} downwind</h1>
        <p className="crumbs"><Link to="/">Foil Spots</Link> / <Link to={`/${location.slug}`}>{location.name}</Link> / Downwind{fetchedAt && <> · updated {dayKey(fetchedAt) === dayKey(new Date()) ? clockFmt.format(fetchedAt) : `${dayFmt.format(fetchedAt)} ${clockFmt.format(fetchedAt)}`}</>}</p>
        {current && top && view === 'list' && (() => {
          // Verdict-led Runs (layout A): answer "is it on, where, when"
          // in one sentence, with the window's own conditions. Current
          // conditions live on the Weather tab, not as pills here.
          const { verdict: v, second } = pickVerdict(verdictWindows, shown, verdictDay, Date.now());
          return (
            <section className="verdict" aria-label="Best run verdict">
              {/* v is null when no upcoming daylight window exists
                  (data gap ending tonight): no verdict line rather
                  than a night hour named best; links stay. */}
              {v && (
              <button type="button" className="verdict-main" onClick={() => jumpToRun(v.run.id)}>
                <span className="verdict-chevron" aria-hidden>›</span>
                <span className="verdict-line">{v.label}: <strong className={light(v.score)}>{v.run.name}, {v.score}</strong> · {v.when}</span>
                <span className="verdict-sub">
                  {Math.round(v.hour.windKn)} kn {compass(v.hour.windDir)}
                  {v.run.area === 'coast'
                    ? ` · swell ${ft(Math.sqrt(v.hour.swells.reduce((a, c) => a + c.heightM ** 2, 0)))}`
                    : tideKnown(v.hour) ? ` on the ${v.hour.tide} tide` : ''}
                  {v.hour.gustKn - v.hour.windKn >= 8 ? ` · gusts ${Math.round(v.hour.gustKn)} kn (score uses sustained wind)` : ''}
                  {/* Verdict/second are always rankScore-ordered, so
                      the marker always claims the −20 here: it
                      explains a second window outscoring the verdict,
                      and flags access when an inconvenient run wins
                      anyway. Scores shown stay actual. */}
                  {accessNote(v.run, true) && <> · <span className="access-note">{accessNote(v.run, true)}</span></>}
                </span>
                {second && (
                  <span className="verdict-second">
                    Second window: {second.run.name}, {second.scored.score} ·{' '}
                    {fmtDayLabel(second.scored.hour.time)} {fmtHour(second.start.hour.time)}–{fmtHour(new Date(second.end.hour.time.getTime() + HOUR_MS))}
                    {accessNote(second.run, true) && <> · <span className="access-note">{accessNote(second.run, true)}</span></>}
                  </span>
                )}
              </button>
              )}
              {/* No NOW condition pills here: they duplicated the
                  Weather tab and read as contradicting a future
                  verdict. One slim link row keeps the tap path. */}
              <p className="verdict-links">
                <Link to={`/${location.slug}/weather`}>Forecast now →</Link>
                {location.liveHarbour && <>
                  <span aria-hidden>·</span>
                  <LiveHarbourLink className="verdict-live" />
                </>}
              </p>
            </section>
          );
        })()}
        <nav className="list-nav">
          <Segmented options={(['all',
            ...(location.runs.some((r) => r.area === 'harbour') ? ['harbour'] : []),
            ...(location.runs.some((r) => r.area === 'coast') ? ['coast'] : []),
          ] as readonly ('all' | 'harbour' | 'coast')[])} value={filter} onChange={(v) => startTransition(() => setFilter(v))} label="Area filter" />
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
          <button type="button" className="ability-toggle" aria-expanded={abilityOpen}
            aria-controls="ability-panel" onClick={toggleAbility}>
            Ability <strong>{speedKmh} km/h</strong>
            <span className="chevron" aria-hidden>{abilityOpen ? '▾' : '▸'}</span>
          </button>
          {abilityOpen && (
            <div className="ability-panel" id="ability-panel">
              <span className="ability-hint">Sets each card's ~time estimate — scores don't change</span>
              <label className="sort-label ability">
                <span className="ability-end">Beginner</span>
                <input type="range" min={5} max={20} step={1} value={speedKmh} aria-label="Ability, average speed in kilometres per hour"
                  onChange={(e) => { const v = Number(e.target.value); setSpeedKmh(v); localStorage.setItem('foil-spots:speed', String(v)); }} />
                <span className="ability-end">Advanced</span>
                <span className="ability-val">{speedKmh} km/h</span>
              </label>
            </div>
          )}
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

      {view === 'map' && data && (
        <UnifiedMap
          location={location}
          discipline="downwind"
          tabItems={tabItems}
          data={data}
          area={filter}
          onArea={(v) => startTransition(() => setFilter(v))}
          layer={layer}
          onLayer={setLayer}
          selectedId={openId ? `downwind:${openId}` : null}
          onSelect={(id, closedId) => {
            if (id?.startsWith('downwind:')) setOpenRun(id.slice('downwind:'.length));
            else if (id === null && closedId?.startsWith('downwind:')) setOpenRun(null);
          }}
        />
      )}

      {view === 'list' && data && shown.length > 0 && (
        <p className="strip-legend">
          Hourly: <span className="legend-swatch green" /> go
          <span className="legend-swatch amber" /> maybe
          <span className="legend-swatch red" /> no
          <span className="legend-now" /> white = now
          <span aria-hidden>·</span> dimmed = night
          <span aria-hidden>·</span> tap hour for detail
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
                    pillLabel={cs === null ? 'best' : sort === 'today' ? sortDayLabel : 'next 2h'} speedKmh={speedKmh}
                    ranked={isScoreSort(sort)} showArea={filter === 'all'} />
                );
              })}
            </div>
          ))}
        </div>
      )}

      <div className="tooltip" role="tooltip" ref={tipRef} style={{ display: 'none' }} />

      <footer>
        Best windows use daylight hours only (sunrise–sunset); night hours are dimmed in the strip.
        Forecast data by <a href="https://open-meteo.com">Open-Meteo</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>; free tier is
        non-commercial). Tide from LINZ harmonic constituents (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>), computed locally; not for navigation. Scores are
        {location.downwindNote}
      </footer>
    </main>
  );
}
