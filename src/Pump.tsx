import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { Hour } from './weather';
import { useForecast } from './useForecast';
import { useWideLayout } from './hooks';
import {
  HOUR_MS, clockFmt, compactDayFmt, dayFmt, dayKey, fmtDayLabel, fmtHour, nzHour, nzMinutes, tomorrowKey,
} from './nztime';
import { light } from './scoring';
import { verdictWord } from './verdict';
import { scoreSpot, spotSlug, type Spot } from './pump-scoring';
import Tabs from './Tabs';
import MapBoundary from './MapBoundary';
import UnifiedMap from './UnifiedMap';
import type { LocationConfig } from './locations';
import { esc, pumpIdealText, pumpTideTiming, pumpWhy } from './map-content';
import { orderSpotBoards, windowText } from './spot-board';
import { cssVar, scoreToken, type TokenName } from './theme';
import { LiveHarbourLink, compass as compassShared, tideKnown as tideKnownShared, tideSince } from './conditions';

// Leaflet is ~150 kB and only the map view / an expanded card's
// mini-map need it, so load both on demand (same split as Downwind /
// RunCard) instead of taxing every spots-list visit.
const SpotMiniMap = lazy(() => import('./MiniMap').then((m) => ({ default: m.SpotMiniMap })));

const verdict = verdictWord;
const compass = compassShared;
// "tomorrow" wording for the verdict, matching Downwind (dayFmt alone
// said "Best Sun, 21 Dec" the evening before).
const verdictDay = (d: Date): string =>
  dayKey(d) === tomorrowKey(Date.now()) ? 'tomorrow' : dayFmt.format(d);
const slug = spotSlug;

export default function Pump({ location }: { location: LocationConfig }) {
  const spots = location.pumpSpots;
  const forecast = useForecast(location);
  // View + open spot in the URL (?view=map&spot=tauranga-strand) so a
  // spot can be shared/bookmarked in either view, matching downwind's
  // ?view=map&run=. Tab switches PUSH (Back returns to the previous
  // tab, via the Tabs links); opening/closing a spot REPLACEs, so
  // expanding cards or tapping pins doesn't bury the previous page.
  const [searchParams, setSearchParams] = useSearchParams();
  const view = searchParams.get('view') === 'map' ? 'map' : 'spots';
  const open = spots.find((sp) => slug(sp.name) === searchParams.get('spot'))?.name ?? null;
  const setOpen = useCallback((name: string | null) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (name) next.set('spot', slug(name)); else next.delete('spot');
      return next;
    }, { replace: true });
  }, [setSearchParams]);
  // Map pin selection writes the same ?spot= (slug in, slug out).
  const onSelectSpot = useCallback((spotSlugValue: string | null) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (spotSlugValue) next.set('spot', spotSlugValue); else next.delete('spot');
      return next;
    }, { replace: true });
  }, [setSearchParams]);
  // Strip malformed view/spot params rather than letting them linger
  // (a typo'd ?view=maps would otherwise sit in a shared link forever
  // while quietly showing the list).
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
  // Tab hrefs carry the open spot across, so Spots → Map opens that
  // spot's popup and Map → Spots lands on its expanded card.
  const tabHref = (v: 'spots' | 'map') => {
    const next = new URLSearchParams();
    next.set('view', v);
    if (open) next.set('spot', slug(open));
    // Carry the unified map's choices across Spots/Map toggles on
    // this page; a fresh arrival has none, so the map defaults to
    // pump spots (arrival discipline wins, see UnifiedMap).
    for (const k of ['show', 'layer', 'filter']) {
      const val = searchParams.get(k);
      if (val) next.set(k, val);
    }
    return `/${location.slug}/dock-start?${next.toString()}`;
  };
  const tabItems = [
    { id: 'spots', label: 'Spots', to: tabHref('spots'), active: view === 'spots' },
    { id: 'weather', label: 'Weather', to: `/${location.slug}/weather?from=dock-start`, active: false },
    { id: 'map', label: 'Map', to: tabHref('map'), active: view === 'map' },
  ];
  const wideLayout = useWideLayout();
  const hours = forecast.data?.harbour ?? [];
  const now = Date.now();
  const upcoming = hours.filter((h) => h.time.getTime() + HOUR_MS > now);
  // Nearest forecast hour, not upcoming[0] (the current clock hour's
  // start): at 7:59pm that labelled the 7pm conditions "Right now"
  // while 8pm was a minute away. Downwind already does this.
  const current = upcoming.reduce<Hour | undefined>((a, b) =>
    !a || Math.abs(b.time.getTime() - now) < Math.abs(a.time.getTime() - now) ? b : a, undefined);
  const rawBoards = spots.map((spot) => ({
    spot,
    scored: upcoming.map((hour) => ({ hour, score: scoreSpot(spot, hour) })),
    nowScore: current ? scoreSpot(spot, current) : 0,
  }));
  // List order + pill follow the verdict day (best remaining today,
  // tomorrow after sunset), not best overall: the head of the list
  // is the verdict pick, ties break the way Best today breaks them
  // (shared orderSpotBoards), and the pill shows that day's score
  // labelled today/tomorrow. Best overall stays on the card's
  // window line/meta.
  const { day: rankDay, entries: board } = orderSpotBoards(
    rawBoards.map((b) => ({ board: b, hours: b.scored })), now,
  );
  const bestNow = [...rawBoards].sort((a, b) => b.nowScore - a.nowScore)[0];
  // Group by NZ calendar date (not display label) so rows never merge.
  const dayRows: { key: string; label: string; date: Date }[] = [];
  for (const h of upcoming) {
    const key = dayKey(h.time);
    if (!dayRows.some((d) => d.key === key)) dayRows.push({ key, label: dayFmt.format(h.time), date: h.time });
  }
  const days = dayRows.slice(0, 4);

  // Strip-cell tooltip, imperative like Downwind's (one DOM node, no
  // React state) so hovering across hour cells never re-renders the
  // board. Dock start previously relied on the native title=, which
  // touch devices never show — tap parity needs the real tooltip.
  const tipRef = useRef<HTMLDivElement>(null);
  const moveTip = useCallback((x: number, y: number) => {
    const el = tipRef.current;
    if (el) {
      const cx = Math.min(Math.max(x, 140), Math.max(140, window.innerWidth - 140));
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
  const showTip = useCallback((spot: Spot, h: Hour, score: number, x: number, y: number) => {
    const el = tipRef.current;
    if (!el) return;
    const arrow = (from: number, strength: number, max: number, token: TokenName) => {
      const scale = 0.6 + Math.min(1, strength / max) * 0.7;
      const op = 0.45 + Math.min(1, strength / max) * 0.55;
      return `<svg class="dir-arrow" width="22" height="22" viewBox="0 0 24 24" style="transform:rotate(${(from + 180) % 360}deg) scale(${scale});opacity:${op};color:${cssVar(token)}"><path d="M12 2 L17 14 L12 11 L7 14 Z" fill="currentColor"/><rect x="11" y="11" width="2" height="9" fill="currentColor"/></svg>`;
    };
    const tidePct = Math.max(4, Math.min(96, (h.seaLevelM / location.tideHatM) * 100));
    el.innerHTML = `
      <div class="tip-head"><strong>${esc(spot.name)}</strong>
        <span class="pill ${light(score)}">${score}<small>${verdict(score)}</small></span></div>
      <p class="tip-time">${fmtDayLabel(h.time)} ${fmtHour(h.time)}</p>
      <ul>
        <li>${arrow(h.windDir, h.windKn, 30, 'accent-2')} Wind ${Math.round(h.windKn)} kn ${compass(h.windDir)} (${Math.round(h.windDir)}°), gusting ${Math.round(h.gustKn)} kn</li>
        <li>${spot.tideWeight === 0
          ? 'No tide or current (lake)'
          : tideKnownShared(h)
            ? `<span class="tide-gauge"><span class="tide-fill" style="height:${tidePct}%"></span><span class="tide-arrow">${h.tide === 'incoming' ? '▲' : '▼'}</span></span>
          Tide ${h.tide}${tideSince(h) ? ` · ${tideSince(h)}` : ''} · ${h.seaLevelM.toFixed(1)} m`
            : 'Tide unknown'}</li>
      </ul>
      <ul class="tip-why">${pumpWhy(spot, h).map((w) => `<li>${esc(w)}</li>`).join('')}</ul>`;
    el.style.display = 'block';
    moveTip(x, y);
  }, [moveTip, location.tideHatM]);

  // Scroll after the expansion renders, not before: opening this card
  // (and closing one above it) shifts the target, so scrolling in the
  // click handler landed at the pre-expansion position. Waiting for
  // the click handler wasn't enough either: setPendingJump is urgent
  // but the ?spot= change goes through React Router's
  // startTransition, so an effect keyed only on pendingJump still
  // scrolled against the pre-jump layout and the collapse above the
  // target landed mid-scroll, leaving the tapped card above the
  // viewport. Gate on `open` actually becoming the target (same fix
  // as Downwind); `from` distinguishes "URL update not rendered yet"
  // from the user opening/closing something else meanwhile, which
  // cancels the jump instead of letting it fire later by surprise.
  const [pendingJump, setPendingJump] = useState<{ name: string; from: string | null } | null>(null);
  useEffect(() => {
    if (!pendingJump || view !== 'spots') return;
    if (open !== pendingJump.name) {
      if (open !== pendingJump.from) setPendingJump(null);
      return;
    }
    document.getElementById(`spot-${slug(pendingJump.name)}`)?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start',
    });
    setPendingJump(null);
  }, [pendingJump, open, view]);
  const jumpTo = (name: string) => { setOpen(name); setPendingJump({ name, from: open }); };
  const deepLinkRef = useRef(open);
  useEffect(() => {
    // List deep link only: on the map, ?spot= opens the popup instead
    // of scrolling a list that isn't on screen.
    if (deepLinkRef.current && forecast.data && view === 'spots') {
      setPendingJump({ name: deepLinkRef.current, from: deepLinkRef.current });
      deepLinkRef.current = null;
    }
  }, [forecast.data, view]);
  return (
    <main className={view === 'map' && forecast.data ? 'map-open' : undefined}>
      <header>
        <div className="view-toggle-top">
          <Tabs label="Dock start views" items={tabItems} />
        </div>
      <h1>{location.name} dock start</h1>
      <p className="crumbs"><Link to="/">Foil Spots</Link> / <Link to={`/${location.slug}`}>{location.name}</Link> / Dock start / pump foil{forecast.dataUpdatedAt > 0 && <> · updated {dayKey(new Date(forecast.dataUpdatedAt)) === dayKey(new Date()) ? clockFmt.format(new Date(forecast.dataUpdatedAt)) : `${dayFmt.format(new Date(forecast.dataUpdatedAt))} ${clockFmt.format(new Date(forecast.dataUpdatedAt))}`}</>}</p>
      {view === 'spots' && current && bestNow && (() => {
        // Verdict-led like Runs; circles/graph live on the Weather tab.
        // Today while daylight remains, tomorrow after sunset —
        // same verdict logic as Runs, not best upcoming overall.
        const head = board[0];
        const peak = head?.dayPeak ?? head?.best;
        const v = head && peak
          ? { label: head.dayPeak && rankDay ? `Best ${rankDay}` : `Best ${verdictDay(peak.hour.time)}`,
              name: head.board.spot.name, spot: head.board.spot, score: peak.score,
              when: windowText(head.board.scored, peak, now), hour: peak.hour }
          : null;
        return (
          <section className="verdict" aria-label="Best spot verdict">
            {v && (
              <button type="button" className="verdict-main" onClick={() => jumpTo(v.name)}>
                <span className="verdict-chevron" aria-hidden>›</span>
                <span className="verdict-line">{v.label}: <strong className={light(v.score)}>{v.name}, {v.score}</strong> · {v.when}</span>
                <span className="verdict-sub">
                  {Math.round(v.hour.windKn)} kn {compass(v.hour.windDir)}
                  {' · '}{pumpTideTiming(v.spot, v.hour)}
                </span>
              </button>
            )}
            <p className="verdict-links">
              <Link to={`/${location.slug}/weather?from=dock-start`}>Forecast now →</Link>
              {location.liveHarbour && <>
                <span aria-hidden>·</span>
                <LiveHarbourLink className="verdict-live" />
              </>}
            </p>
          </section>
        );
      })()}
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
      {forecast.data && upcoming.length === 0 && (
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
          discipline="pump"
          tabItems={tabItems}
          data={forecast.data}
          selectedId={open ? `pump:${slug(open)}` : null}
          onSelect={(id, closedId) => {
            if (id?.startsWith('pump:')) onSelectSpot(id.slice('pump:'.length));
            else if (id === null && closedId?.startsWith('pump:')) onSelectSpot(null);
          }}
        />
      )}

      {/* Desktop: two independent columns dealt alternately (1,3,5… /
          2,4,6…) like Downwind, so the ranking still reads across the
          top row while an expanded card only pushes its own column
          down. Plain grid rows left a card-height empty gap under the
          neighbour of an expanded card. Mobile keeps one column. */}
      {view === 'spots' && forecast.data && board.length > 0 && (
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
          <article className="card" id={`spot-${slug(spot.name)}`} key={spot.name}>
            <button type="button" className="card-head" aria-expanded={open === spot.name}
              aria-controls={`spot-detail-${slug(spot.name)}`}
              onClick={() => setOpen(open === spot.name ? null : spot.name)}>
              {/* span.name like Downwind: an <h2> here kept UA heading
                  size/margins and no flex, so the pill sat beside the
                  name instead of at the card's right edge. */}
              <span className="name">{spot.name}
                {best && <span className={`window-line ${light(best.score)}`}>Best window {fmtDayLabel(best.hour.time)} {windowText(scored, best, now)}</span>}
              </span>
              {/* Pill is the verdict day's score (today/tomorrow),
                  matching the list order and verdict; "best" only
                  as the data-gap fallback. Best overall is on the
                  window line/meta. */}
              <span className={`pill ${light(pillScore ?? 0)}`} title={pillScore !== null ? `${pillLabel}: ${pillScore}` : undefined}>{pillScore ?? '—'}<small>{pillScore !== null ? verdict(pillScore) : '—'}</small>{pillScore !== null && <small className="pill-context">{pillLabel}</small>}</span>
              <span className="chevron" aria-hidden>{open === spot.name ? '▾' : '▸'}</span>
            </button>
            <p className="meta">
              {best ? `${Math.round(best.hour.windKn)} kn ${compass(best.hour.windDir)} at best (${best.score})` : ''}
              {current ? ` · now ${nowScore}` : ''}
            </p>
            {days.map((day) => {
              // One tab stop per day row (roving tabindex + arrow
              // keys), same as RunCard: 5 spots × ~96 cells would
              // otherwise be ~480 stops.
              const dayCells = scored.filter(({ hour }) => dayKey(hour.time) === day.key);
              const firstH = dayCells.length ? Math.min(...dayCells.map(({ hour }) => nzHour(hour.time))) : -1;
              return (
              <div className="strip-row" key={day.key}>
                <span className="strip-day">{day.key === dayKey(new Date()) ? 'Today'
                  : day.key === dayKey(new Date(Date.now() + 86400_000)) ? 'Tomorrow'
                  : compactDayFmt.format(day.date)}</span>
                <div className="strip">
                  {Array.from({ length: 24 }, (_, hr) => {
                    const cell = scored.find(({ hour }) => dayKey(hour.time) === day.key && nzHour(hour.time) === hr);
                    return cell ? (
                      <button key={hr} type="button" tabIndex={hr === firstH ? 0 : -1}
                        aria-label={`${spot.name} ${day.label} ${fmtHour(cell.hour.time)} score ${cell.score}. Arrow keys move between hours.`}
                        className={`cell ${light(cell.score)}${cell.hour.isDay ? '' : ' night'}`}
                        onMouseEnter={(e) => showTip(spot, cell.hour, cell.score, e.clientX, e.clientY)}
                        onMouseMove={(e) => moveTip(e.clientX, e.clientY)}
                        onMouseLeave={hideTip}
                        onFocus={(e) => { const r = e.currentTarget.getBoundingClientRect(); showTip(spot, cell.hour, cell.score, r.left + r.width / 2, r.top); }}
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
                        onClick={(e) => showTip(spot, cell.hour, cell.score, e.clientX, e.clientY)} />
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
            {open === spot.name && (
              <div className="detail" id={`spot-detail-${slug(spot.name)}`}>
                <MapBoundary fallback={<div className="mini-map-wrap"><div className="mini-map map-unavailable">Map unavailable — reload the page to retry.</div></div>}>
                  <Suspense fallback={<div className="mini-map-wrap"><div className="mini-map" aria-hidden /></div>}>
                    <SpotMiniMap name={spot.name} lat={spot.lat} lng={spot.lng}
                      others={spots.filter((o) => o.name !== spot.name)}
                      token={scoreToken(light(best?.score ?? 0))} />
                  </Suspense>
                </MapBoundary>
                {best && <p className="meta">Best upcoming {fmtDayLabel(best.hour.time)} {windowText(scored, best, now)} · {Math.round(best.hour.windKn)} kn {compass(best.hour.windDir)}, gusting {Math.round(best.hour.gustKn)} kn{spot.tideWeight > 0 ? <> · tide {best.hour.tide}{tideSince(best.hour) ? ` (${tideSince(best.hour)})` : ''}</> : ' · no tide or current'} · score {best.score}</p>}
                {best && pumpWhy(spot, best.hour).map((w) => <p key={w}>{w}</p>)}
                <p>{pumpIdealText(spot)}</p>
                <p>{spot.notes}</p>
                <p>
                  <Link to={`/${location.slug}/dock-start?view=map&spot=${slug(spot.name)}`}>View on map →</Link>
                  {' · '}
                  <a href={`https://www.google.com/maps?q=${spot.lat},${spot.lng}`} target="_blank" rel="noreferrer">Open in Google Maps ↗</a>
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
      {/* No LINZ tide credit when every spot is a lake (Auckland's
          Lake Pupuke): the page names no tide anywhere else. */}
      <footer>Best in no or little wind; mid wind from a good direction can still work, very high wind rates low everywhere. Forecast data by <a href="https://open-meteo.com">Open-Meteo</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>; free tier is non-commercial).{spots.some((s) => s.tideWeight > 0) && <> Tide from LINZ harmonic constituents (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>), computed locally; not for navigation.</>} Scores are estimates — check depth and other water users before starting.</footer>
    </main>
  );
}
