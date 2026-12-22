import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { surfSpotHours, type Hour } from './weather';
import { useForecast } from './useForecast';
import { useWideLayout } from './hooks';
import {
  HOUR_MS, clockFmt, compactDayFmt, dayFmt, dayKey, fmtDayLabel, fmtHour,
  nzHour, nzMinutes, tomorrowKey,
} from './nztime';
import { light } from './scoring';
import { verdictWord } from './verdict';
import type { SurfSpot } from './surf-spots';
import type { LocationConfig } from './locations';
import { scoreSurfSpot, type SurfScoredHour } from './surf-scoring';
import Tabs from './Tabs';
import MapBoundary from './MapBoundary';
import UnifiedMap from './UnifiedMap';
import { esc, surfWhy, swellWindowText } from './map-content';
import { orderSpotBoards, windowText } from './spot-board';
import { compass, ft, periodText, tideKnown, tideSince } from './conditions';
import { cssVar, scoreToken, type TokenName } from './theme';

// Leaflet only for expanded-card mini-maps; the full map lazy-loads
// inside UnifiedMap.
const SpotMiniMap = lazy(() => import('./MiniMap').then((m) => ({ default: m.SpotMiniMap })));

// Surf foil (beta): Spots | Weather | Map tabs like the other
// disciplines, verdict-led header, sorted expandable cards dealt
// into two desktop columns, hourly day strips. Spots/pins are
// Steven's KMZ (22 Dec 2026); scoring numbers are still
// public-source placeholders (surf-spots.ts), hence (beta). The map
// is the unified map (UnifiedMap), opening on surf spots.

const verdictDay = (d: Date): string =>
  dayKey(d) === tomorrowKey(Date.now()) ? 'tomorrow' : dayFmt.format(d);

interface SurfBoard {
  spot: SurfSpot;
  scored: SurfScoredHour[];
  nowScore: number;
}

export default function Surf({ location }: { location: LocationConfig }) {
  const forecast = useForecast(location);
  const spots = location.surfSpots;
  // Open spot in the URL (?spot=playgrounds), matching dock start's
  // ?spot= and downwind's ?run=. Replace, not push.
  const [searchParams, setSearchParams] = useSearchParams();
  const view = searchParams.get('view') === 'map' ? 'map' : 'spots';
  const open = spots.find((sp) => sp.id === searchParams.get('spot'))?.id ?? null;
  const setOpen = (id: string | null) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (id) next.set('spot', id); else next.delete('spot');
      return next;
    }, { replace: true });
  };
  useEffect(() => {
    const badView = searchParams.has('view') && !['spots', 'map'].includes(searchParams.get('view') ?? '');
    const badSpot = searchParams.has('spot') && !open;
    if (badView || badSpot) {
      setSearchParams((prev) => {
        const n = new URLSearchParams(prev);
        if (badView) n.delete('view');
        if (badSpot) n.delete('spot');
        return n;
      }, { replace: true });
    }
  }, [searchParams, open, setSearchParams]);
  // Tab hrefs carry the open spot + unified-map choices across
  // Spots/Map toggles; a fresh arrival has none, so the map defaults
  // to surf spots (arrival discipline wins, see UnifiedMap).
  const tabHref = (v: 'spots' | 'map') => {
    const next = new URLSearchParams();
    next.set('view', v);
    if (open) next.set('spot', open);
    for (const k of ['show', 'layer', 'filter']) {
      const val = searchParams.get(k);
      if (val) next.set(k, val);
    }
    return `/${location.slug}/surf-foil?${next.toString()}`;
  };
  const tabItems = [
    { id: 'spots', label: 'Spots', to: tabHref('spots'), active: view === 'spots' },
    { id: 'weather', label: 'Weather', to: `/${location.slug}/weather?from=surf-foil`, active: false },
    { id: 'map', label: 'Map', to: tabHref('map'), active: view === 'map' },
  ];
  const onSelectSpot = useCallback((id: string | null, closedId?: string) => {
    if (id?.startsWith('surf:')) setOpen(id.slice('surf:'.length));
    else if (id === null && closedId?.startsWith('surf:')) setOpen(null);
    // setOpen is recreated per render but only writes URL state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setSearchParams]);
  const wideLayout = useWideLayout();

  const rawBoards = useMemo<SurfBoard[]>(() => {
    // Coast series per spot: swell components live there; wind/tide
    // ride along on the same hours (tide is the shared LINZ
    // harmonic). A spot with its own forecast point (Titahi Bay)
    // reads that series instead of the location's coast point.
    const now = Date.now();
    return spots.map((spot) => {
      const hours = forecast.data ? surfSpotHours(forecast.data, spot) : [];
      const upcoming = hours.filter((h) => h.time.getTime() + HOUR_MS > now);
      const current = upcoming.reduce<Hour | undefined>((a, b) =>
        !a || Math.abs(b.time.getTime() - now) < Math.abs(a.time.getTime() - now) ? b : a, undefined);
      return {
        spot,
        scored: upcoming.map((h) => scoreSurfSpot(spot, h, location.tideHatM)),
        nowScore: current ? scoreSurfSpot(spot, current, location.tideHatM).score : 0,
      };
    });
  }, [forecast.data, spots, location.tideHatM]);
  // List order + pill follow the verdict day (best remaining today,
  // tomorrow after sunset), not best overall — shared with pump and
  // Best today via orderSpotBoards, so list head, verdict and
  // summary row always name the same spot, ties included.
  const now = Date.now();
  const { day: rankDay, entries: board } = orderSpotBoards(
    rawBoards.map((b) => ({ board: b, hours: b.scored })), now,
  );

  const hasData = rawBoards.some((b) => b.scored.length > 0);
  const dayRows: { key: string; label: string; date: Date }[] = [];
  for (const s of rawBoards[0]?.scored ?? []) {
    const key = dayKey(s.hour.time);
    if (!dayRows.some((d) => d.key === key)) {
      dayRows.push({ key, label: dayFmt.format(s.hour.time), date: s.hour.time });
    }
  }
  const days = dayRows.slice(0, 4);

  // Verdict: head of the day-ordered list — best today while
  // daylight remains, tomorrow after sunset, else best upcoming.
  const head = board[0];
  const headPeak = head?.dayPeak ?? head?.best;
  const verdict = head && headPeak
    ? { label: head.dayPeak && rankDay ? `Best ${rankDay}` : `Best ${verdictDay(headPeak.hour.time)}`,
        board: head.board, scored: headPeak }
    : null;

  // Scroll to a card after its expansion renders (same pending-jump
  // dance as Pump/Downwind: the ?spot= change goes through React
  // Router's transition, so scrolling in the click handler lands at
  // the pre-expansion position).
  const [pendingJump, setPendingJump] = useState<{ id: string; from: string | null } | null>(null);
  useEffect(() => {
    if (!pendingJump || view !== 'spots') return;
    if (open !== pendingJump.id) {
      if (open !== pendingJump.from) setPendingJump(null);
      return;
    }
    document.getElementById(`surf-spot-${pendingJump.id}`)?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start',
    });
    setPendingJump(null);
  }, [pendingJump, open, view]);
  const jumpTo = (id: string) => { setOpen(id); setPendingJump({ id, from: open }); };
  const deepLinkRef = useRef(open);
  useEffect(() => {
    if (deepLinkRef.current && forecast.data && view === 'spots') {
      setPendingJump({ id: deepLinkRef.current, from: deepLinkRef.current });
      deepLinkRef.current = null;
    }
  }, [forecast.data, view]);

  // Strip tooltip: one imperative node like Downwind's, so hovering
  // across hour cells never re-renders the board.
  const tipRef = useRef<HTMLDivElement>(null);
  const moveTip = useCallback((x: number, y: number) => {
    const el = tipRef.current;
    if (!el) return;
    const cx = Math.min(Math.max(x, 140), Math.max(140, window.innerWidth - 140));
    const h = el.offsetHeight;
    const above = y - h - 12;
    const below = y + 12;
    const top = above >= 8 ? above
      : below + h <= window.innerHeight - 8 ? below
      : Math.max(8, Math.min(above, window.innerHeight - h - 8));
    el.style.transform = `translate(${cx}px, ${top}px) translate(-50%, 0)`;
  }, []);
  const hideTip = useCallback(() => { if (tipRef.current) tipRef.current.style.display = 'none'; }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') hideTip(); };
    const onPointerDown = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.('button.cell')) hideTip();
    };
    window.addEventListener('touchmove', hideTip, { passive: true });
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
  const showTip = useCallback((spot: SurfSpot, s: SurfScoredHour, x: number, y: number) => {
    const el = tipRef.current;
    if (!el) return;
    const h = s.hour;
    const arrow = (from: number, strength: number, max: number, token: TokenName) => {
      const scale = 0.6 + Math.min(1, strength / max) * 0.7;
      const op = 0.45 + Math.min(1, strength / max) * 0.55;
      return `<svg class="dir-arrow" width="22" height="22" viewBox="0 0 24 24" style="transform:rotate(${(from + 180) % 360}deg) scale(${scale});opacity:${op};color:${cssVar(token)}"><path d="M12 2 L17 14 L12 11 L7 14 Z" fill="currentColor"/><rect x="11" y="11" width="2" height="9" fill="currentColor"/></svg>`;
    };
    const tidePct = Math.max(4, Math.min(96, (h.seaLevelM / location.tideHatM) * 100));
    const bar = (name: string, v: number) =>
      `<div class="tip-bar"><span>${name}</span><span class="bar"><span class="${light(v)}" style="width:${Math.round(v)}%"></span></span><span>${Math.round(v)}</span></div>`;
    const tideCounts = spot.tidePreference !== 'any' && spot.tideStrength > 0;
    el.innerHTML = `
      <div class="tip-head"><strong>${esc(spot.name)}</strong>
        <span class="pill ${light(s.score)}">${s.score}<small>${verdictWord(s.score)}</small></span></div>
      <p class="tip-time">${fmtDayLabel(h.time)} ${fmtHour(h.time)}</p>
      <ul>
        ${h.swells.map((c) => `<li>${arrow(c.dir, c.heightM, 2, c.kind === 'wind' ? 'muted-2' : 'green')} ${c.kind === 'wind' ? 'Wind wave' : c.kind === 'primary' ? 'Swell' : 'Swell 2'} ${ft(c.heightM)} ${compass(c.dir)}${periodText(c.periodS)}</li>`).join('')}
        <li>${arrow(h.windDir, h.windKn, 30, 'accent-2')} Wind ${Math.round(h.windKn)} kn ${compass(h.windDir)} (${s.windClass}), gusting ${Math.round(h.gustKn)} kn</li>
        <li>${tideKnown(h)
          ? `<span class="tide-gauge"><span class="tide-fill" style="height:${tidePct}%"></span><span class="tide-arrow">${h.tide === 'incoming' ? '▲' : '▼'}</span></span>
          Tide ${h.tide}${tideSince(h) ? ` · ${tideSince(h)}` : ''} · ${h.seaLevelM.toFixed(1)} m`
          : 'Tide unknown'}</li>
      </ul>
      <div class="tip-bars">${bar('Swell', s.parts.swell)}${bar('Wind', s.parts.wind)}${tideCounts ? bar('Tide', s.parts.tide) : ''}</div>
      <ul class="tip-why">${surfWhy(spot, s, location.tideHatM).map((w) => `<li>${esc(w)}</li>`).join('')}</ul>`;
    el.style.display = 'block';
    moveTip(x, y);
  }, [moveTip, location.tideHatM]);

  return (
    <main className={view === 'map' && forecast.data ? 'map-open' : undefined}>
      <header>
        <div className="view-toggle-top">
          <Tabs label="Surf foil views" items={tabItems} />
        </div>
        <h1>{location.name} surf foil (beta)</h1>
        <p className="crumbs"><Link to="/">Foil Spots</Link> / <Link to={`/${location.slug}`}>{location.name}</Link> / Surf foil{forecast.dataUpdatedAt > 0 && <> · updated {dayKey(new Date(forecast.dataUpdatedAt)) === dayKey(new Date()) ? clockFmt.format(new Date(forecast.dataUpdatedAt)) : `${dayFmt.format(new Date(forecast.dataUpdatedAt))} ${clockFmt.format(new Date(forecast.dataUpdatedAt))}`}</>}</p>
        {view === 'spots' && hasData && verdict && (
          <section className="verdict" aria-label="Best spot verdict">
            <button type="button" className="verdict-main" onClick={() => jumpTo(verdict.board.spot.id)}>
              <span className="verdict-chevron" aria-hidden>›</span>
              <span className="verdict-line">{verdict.label}: <strong className={light(verdict.scored.score)}>{verdict.board.spot.name}, {verdict.scored.score}</strong> · {windowText(verdict.board.scored, verdict.scored, now)}</span>
              <span className="verdict-sub">
                {ft(verdict.scored.effectiveSwellM)} swell
                {verdict.scored.dominant ? ` ${compass(verdict.scored.dominant.dir)}${periodText(verdict.scored.dominant.periodS)}` : ''}
                {' · '}{Math.round(verdict.scored.hour.windKn)} kn {compass(verdict.scored.hour.windDir)} ({verdict.scored.windClass})
                {tideKnown(verdict.scored.hour) ? ` · tide ${verdict.scored.hour.tide}` : ''}
              </span>
            </button>
            <p className="verdict-links">
              <Link to={`/${location.slug}/weather?from=surf-foil`}>Forecast now →</Link>
            </p>
          </section>
        )}
      </header>
      {forecast.isLoading && <p aria-live="polite">Loading forecast…</p>}
      {forecast.isError && (
        <p className="error" role="alert">
          Couldn't load forecast{forecast.error instanceof Error ? `: ${forecast.error.message}` : ''}.
          {forecast.data ? ' Showing the last forecast received.' : ''}{' '}
          <button type="button" className="retry-btn" onClick={() => forecast.refetch()}
            disabled={forecast.isFetching}>
            {forecast.isFetching ? 'Retrying…' : 'Retry'}
          </button>
        </p>
      )}
      {forecast.data && !hasData && (
        <p className="error" role="alert">
          This forecast no longer covers the coming hours.{' '}
          <button type="button" className="retry-btn" onClick={() => forecast.refetch()}
            disabled={forecast.isFetching}>
            {forecast.isFetching ? 'Refreshing…' : 'Refresh'}
          </button>
        </p>
      )}
      {view === 'map' && forecast.data && (
        <UnifiedMap
          location={location}
          discipline="surf"
          tabItems={tabItems}
          data={forecast.data}
          selectedId={open ? `surf:${open}` : null}
          onSelect={onSelectSpot}
        />
      )}
      {view === 'spots' && hasData && (
        <p className="strip-legend">
          Hourly: <span className="legend-swatch green" /> go
          <span className="legend-swatch amber" /> maybe
          <span className="legend-swatch red" /> no
          <span className="legend-now" /> white = now
          <span aria-hidden>·</span> dimmed = night
          <span aria-hidden>·</span> tap hour for detail
        </p>
      )}
      {view === 'spots' && (
      <div className="card-grid">
        {(wideLayout ? [0, 1] : [0]).map((col) => (
          <div className="card-col" key={col}>
            {board.filter((_, i) => !wideLayout || i % 2 === col).map(({ board: { spot, scored, nowScore }, best, pillScore, pillLabel }) => (
              <article className="card" id={`surf-spot-${spot.id}`} key={spot.id}>
                <button type="button" className="card-head" aria-expanded={open === spot.id}
                  aria-controls={`surf-spot-detail-${spot.id}`}
                  onClick={() => setOpen(open === spot.id ? null : spot.id)}>
                  <span className="name">{spot.name}
                    {best && <span className={`window-line ${light(best.score)}`}>Best window {fmtDayLabel(best.hour.time)} {windowText(scored, best, now)}</span>}
                  </span>
                  {/* Pill is the verdict day's score (today/tomorrow),
                      matching list order and verdict; "best" only as
                      the data-gap fallback. */}
                  <span className={`pill ${light(pillScore ?? 0)}`} title={pillScore !== null ? `${pillLabel}: ${pillScore}` : undefined}>
                    {pillScore ?? '—'}<small>{pillScore !== null ? verdictWord(pillScore) : '—'}</small>
                    {pillScore !== null && <small className="pill-context">{pillLabel}</small>}
                  </span>
                  <span className="chevron" aria-hidden>{open === spot.id ? '▾' : '▸'}</span>
                </button>
                <p className="meta">
                  {best ? `${ft(best.effectiveSwellM)} swell${best.dominant ? ` ${compass(best.dominant.dir)}${periodText(best.dominant.periodS)}` : ''} · ${Math.round(best.hour.windKn)} kn ${compass(best.hour.windDir)} (${best.windClass}) at best (${best.score})` : ''}
                  {hasData ? ` · now ${nowScore}` : ''}
                </p>
                {days.map((day) => {
                  const dayCells = scored.filter((s) => dayKey(s.hour.time) === day.key);
                  const firstH = dayCells.length ? Math.min(...dayCells.map((s) => nzHour(s.hour.time))) : -1;
                  return (
                    <div className="strip-row" key={day.key}>
                      <span className="strip-day">{day.key === dayKey(new Date()) ? 'Today'
                        : day.key === tomorrowKey(Date.now()) ? 'Tomorrow'
                        : compactDayFmt.format(day.date)}</span>
                      <div className="strip">
                        {Array.from({ length: 24 }, (_, hr) => {
                          const cell = dayCells.find((s) => nzHour(s.hour.time) === hr);
                          return cell ? (
                            <button key={hr} type="button" tabIndex={hr === firstH ? 0 : -1}
                              aria-label={`${spot.name} ${day.label} ${fmtHour(cell.hour.time)} score ${cell.score}. Arrow keys move between hours.`}
                              className={`cell ${light(cell.score)}${cell.hour.isDay ? '' : ' night'}`}
                              onMouseEnter={(e) => showTip(spot, cell, e.clientX, e.clientY)}
                              onMouseMove={(e) => moveTip(e.clientX, e.clientY)}
                              onMouseLeave={hideTip}
                              onFocus={(e) => { const r = e.currentTarget.getBoundingClientRect(); showTip(spot, cell, r.left + r.width / 2, r.top); }}
                              onBlur={hideTip}
                              onKeyDown={(e) => {
                                if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
                                const rowCells = [...(e.currentTarget.closest('.strip')?.querySelectorAll<HTMLButtonElement>('button.cell') ?? [])];
                                const cardCells = [...(e.currentTarget.closest('.card')?.querySelectorAll<HTMLButtonElement>('button.cell') ?? rowCells)];
                                const i = cardCells.indexOf(e.currentTarget);
                                const next = e.key === 'Home' ? rowCells[0]
                                  : e.key === 'End' ? rowCells[rowCells.length - 1]
                                  : cardCells[i + (e.key === 'ArrowRight' ? 1 : -1)];
                                if (next) { e.preventDefault(); next.focus(); }
                              }}
                              onClick={(e) => showTip(spot, cell, e.clientX, e.clientY)} />
                          ) : <span key={hr} className="cell empty" />;
                        })}
                        {day.key === dayKey(new Date()) && (
                          <span className="now-marker" title={`Now — ${nowScore}`}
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
                {open === spot.id && (
                  <div className="detail" id={`surf-spot-detail-${spot.id}`}>
                    <MapBoundary fallback={<div className="mini-map-wrap"><div className="mini-map map-unavailable">Map unavailable — reload the page to retry.</div></div>}>
                      <Suspense fallback={<div className="mini-map-wrap"><div className="mini-map" aria-hidden /></div>}>
                        <SpotMiniMap name={spot.name} lat={spot.lat} lng={spot.lng}
                          others={spots.filter((o) => o.id !== spot.id)}
                          token={scoreToken(light(best?.score ?? 0))} />
                      </Suspense>
                    </MapBoundary>
                    {best && (
                      <p className="meta">
                        Best upcoming {fmtDayLabel(best.hour.time)} {windowText(scored, best, now)} · score {best.score}
                        {' '}· gusting {Math.round(best.hour.gustKn)} kn
                        {tideKnown(best.hour) ? ` · tide ${best.hour.tide}${tideSince(best.hour) ? ` (${tideSince(best.hour)})` : ''}` : ' · tide unknown'}
                        {' '}(swell {Math.round(best.parts.swell)}, wind {Math.round(best.parts.wind)}
                        {spot.tidePreference !== 'any' && spot.tideStrength > 0 ? `, tide ${Math.round(best.parts.tide)}` : ', tide any'})
                      </p>
                    )}
                    {best && surfWhy(spot, best, location.tideHatM).map((w) => <p key={w}>{w}</p>)}
                    <p>
                      Rules: swell {swellWindowText(spot)},{' '}
                      {ft(spot.swellHeightM.minM)} works / {ft(spot.swellHeightM.idealMinM)}–{ft(spot.swellHeightM.idealMaxM)} ideal /{' '}
                      {ft(spot.swellHeightM.maxM)} max, period {spot.idealPeriodS}s+ ideal,{' '}
                      offshore {compass(spot.offshoreDirDeg)} (strong offshore hurts past {spot.strongOffshoreKn} kn),{' '}
                      tide {spot.tidePreference === 'any' ? 'any' : spot.tidePreference.replace('-', ' to ')}.
                    </p>
                    <p>{spot.notes}</p>
                    {spot.source && (
                      <p>Source: <a href={spot.source.url} target="_blank" rel="noreferrer">{spot.source.label} ↗</a></p>
                    )}
                    <p>
                      <Link to={`/${location.slug}/surf-foil?view=map&spot=${spot.id}`}>View on map →</Link>
                      {' · '}
                      <a href={`https://www.google.com/maps?q=${spot.lat},${spot.lng}`}
                        target="_blank" rel="noreferrer">
                        Open in Google Maps ↗
                      </a>
                    </p>
                  </div>
                )}
              </article>
            ))}
          </div>
        ))}
      </div>
      )}
      <div className="tooltip" role="tooltip" ref={tipRef} style={{ display: 'none' }} />
      <footer>
        Forecast data by <a href="https://open-meteo.com">Open-Meteo</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>; free tier is non-commercial).
        Tide from LINZ harmonic constituents (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>), computed locally; not for navigation.
        Scores are estimates — check banks, rips, crowds and other water users before paddling out.
      </footer>
    </main>
  );
}
