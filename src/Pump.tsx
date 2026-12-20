import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { Hour } from './weather';
import { useForecast } from './useForecast';
import { useWideLayout } from './hooks';
import {
  HOUR_MS, clockFmt, compactDayFmt, dayFmt, dayKey, fmtHour, nzHour, nzMinutes, tomorrowKey,
} from './nztime';
import { light } from './scoring';
import { SPOTS, scoreSpot } from './pump-scoring';
import Tabs from './Tabs';
import { LiveHarbourLink, compass as compassShared, tideKnown as tideKnownShared, tideSince } from './conditions';

const verdict = (score: number) => score >= 70 ? 'ON' : score >= 40 ? 'MARGINAL' : 'OFF';
const compass = compassShared;
// "tomorrow" wording for the verdict, matching Downwind (dayFmt alone
// said "Best Sun, 21 Dec" the evening before).
const verdictDay = (d: Date): string =>
  dayKey(d) === tomorrowKey(Date.now()) ? 'tomorrow' : dayFmt.format(d);
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

export default function Pump() {
  const forecast = useForecast();
  // Open spot in the URL (?spot=tauranga-strand) so a spot can be
  // shared/bookmarked, matching downwind's ?run=. Replace, not push:
  // expanding cards shouldn't bury the previous page in history.
  const [searchParams, setSearchParams] = useSearchParams();
  const open = SPOTS.find((sp) => slug(sp.name) === searchParams.get('spot'))?.name ?? null;
  const setOpen = (name: string | null) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (name) next.set('spot', slug(name)); else next.delete('spot');
      return next;
    }, { replace: true });
  };
  // Strip a malformed spot param rather than letting it linger.
  useEffect(() => {
    if (searchParams.has('spot') && !open) {
      setSearchParams((prev) => { const n = new URLSearchParams(prev); n.delete('spot'); return n; }, { replace: true });
    }
  }, [searchParams, open, setSearchParams]);
  const wideLayout = useWideLayout();
  const hours = forecast.data?.harbour ?? [];
  const now = Date.now();
  const upcoming = hours.filter((h) => h.time.getTime() + HOUR_MS > now);
  // Nearest forecast hour, not upcoming[0] (the current clock hour's
  // start): at 7:59pm that labelled the 7pm conditions "Right now"
  // while 8pm was a minute away. Downwind already does this.
  const current = upcoming.reduce<Hour | undefined>((a, b) =>
    !a || Math.abs(b.time.getTime() - now) < Math.abs(a.time.getTime() - now) ? b : a, undefined);
  const todayKey = dayKey(new Date());
  const tomorrow = tomorrowKey(Date.now());
  const board = SPOTS.map((spot) => {
    const scored = upcoming.map((h) => ({ h, score: scoreSpot(spot, h) }));
    const daylight = scored.filter(({ h }) => h.isDay);
    const best = [...daylight].sort((a, b) => b.score - a.score)[0];
    const bestToday = daylight.filter(({ h }) => dayKey(h.time) === todayKey)
      .sort((a, b) => b.score - a.score)[0];
    const bestTomorrow = daylight.filter(({ h }) => dayKey(h.time) === tomorrow)
      .sort((a, b) => b.score - a.score)[0];
    return { spot, scored, best, bestToday, bestTomorrow, nowScore: current ? scoreSpot(spot, current) : 0 };
  }).sort((a, b) => (b.best?.score ?? 0) - (a.best?.score ?? 0));
  const bestNow = [...board].sort((a, b) => b.nowScore - a.nowScore)[0];
  const bestToday = board.filter((b) => b.bestToday)
    .sort((a, b) => (b.bestToday?.score ?? 0) - (a.bestToday?.score ?? 0))[0];
  const bestTomorrow = board.filter((b) => b.bestTomorrow)
    .sort((a, b) => (b.bestTomorrow?.score ?? 0) - (a.bestTomorrow?.score ?? 0))[0];
  // Group by NZ calendar date (not display label) so rows never merge.
  const dayRows: { key: string; label: string; date: Date }[] = [];
  for (const h of upcoming) {
    const key = dayKey(h.time);
    if (!dayRows.some((d) => d.key === key)) dayRows.push({ key, label: dayFmt.format(h.time), date: h.time });
  }
  const days = dayRows.slice(0, 4);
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
    if (!pendingJump) return;
    if (open !== pendingJump.name) {
      if (open !== pendingJump.from) setPendingJump(null);
      return;
    }
    document.getElementById(`spot-${slug(pendingJump.name)}`)?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start',
    });
    setPendingJump(null);
  }, [pendingJump, open]);
  const jumpTo = (name: string) => { setOpen(name); setPendingJump({ name, from: open }); };
  const deepLinkRef = useRef(open);
  useEffect(() => {
    if (deepLinkRef.current && forecast.data) {
      setPendingJump({ name: deepLinkRef.current, from: deepLinkRef.current });
      deepLinkRef.current = null;
    }
  }, [forecast.data]);
  return (
    <main>
      <header>
        <div className="view-toggle-top">
          <Tabs label="Dock start views" items={[
            { id: 'spots', label: 'Spots', to: '/tauranga/dock-start', active: true },
            { id: 'weather', label: 'Weather', to: '/tauranga/weather?from=dock-start', active: false },
          ]} />
        </div>
      <h1>Tauranga dock start</h1>
      <p className="crumbs"><Link to="/">Foil Spots</Link> / <Link to="/tauranga">Tauranga</Link> / Dock start / pump foil{forecast.dataUpdatedAt > 0 && <> · updated {dayKey(new Date(forecast.dataUpdatedAt)) === dayKey(new Date()) ? clockFmt.format(new Date(forecast.dataUpdatedAt)) : `${dayFmt.format(new Date(forecast.dataUpdatedAt))} ${clockFmt.format(new Date(forecast.dataUpdatedAt))}`}</>}</p>
      {current && bestNow && (() => {
        // Verdict-led like Runs; circles/graph live on the Weather tab.
        // No Map tab here: dock start has no map view yet, and a dead
        // tab would be worse than a two-tab bar.
        // Today while daylight remains, tomorrow after sunset —
        // same verdict logic as Runs, not best upcoming overall.
        const v = bestToday?.bestToday
          ? { label: 'Best today', name: bestToday.spot.name, score: bestToday.bestToday.score,
              when: fmtHour(bestToday.bestToday.h.time), hour: bestToday.bestToday.h }
          : bestTomorrow?.bestTomorrow
            ? { label: 'Best tomorrow', name: bestTomorrow.spot.name, score: bestTomorrow.bestTomorrow.score,
                when: fmtHour(bestTomorrow.bestTomorrow.h.time), hour: bestTomorrow.bestTomorrow.h }
            : board[0]?.best
              ? { label: `Best ${verdictDay(board[0].best.h.time)}`, name: board[0].spot.name,
                  score: board[0].best.score, when: fmtHour(board[0].best.h.time), hour: board[0].best.h }
              : null;
        return (
          <section className="verdict" aria-label="Best spot verdict">
            {v && (
              <button type="button" className="verdict-main" onClick={() => jumpTo(v.name)}>
                <span className="verdict-line">{v.label}: <strong className={light(v.score)}>{v.name}, {v.score}</strong> · {v.when}</span>
                <span className="verdict-sub">
                  {Math.round(v.hour.windKn)} kn {compass(v.hour.windDir)}
                  {tideKnownShared(v.hour) ? ` · tide ${v.hour.tide}` : ''}
                  {' · best in little or no wind'}
                </span>
              </button>
            )}
            <p className="verdict-links">
              <Link to="/tauranga/weather?from=dock-start">Forecast now →</Link>
              <span aria-hidden>·</span>
              <LiveHarbourLink className="verdict-live" />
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
      {/* Desktop: two independent columns dealt alternately (1,3,5… /
          2,4,6…) like Downwind, so the ranking still reads across the
          top row while an expanded card only pushes its own column
          down. Plain grid rows left a card-height empty gap under the
          neighbour of an expanded card. Mobile keeps one column. */}
      {forecast.data && board.length > 0 && (
        <p className="strip-legend">
          Hourly: <span className="legend-swatch green" /> go
          <span className="legend-swatch amber" /> maybe
          <span className="legend-swatch red" /> no
          <span className="legend-now" /> white = now
        </p>
      )}
      <div className="card-grid">
        {(wideLayout ? [0, 1] : [0]).map((col) => (
          <div className="card-col" key={col}>
            {board.filter((_, i) => !wideLayout || i % 2 === col).map(({ spot, scored, best, bestToday, nowScore }) => (
          <article className="card" id={`spot-${slug(spot.name)}`} key={spot.name}>
            <button type="button" className="card-head" aria-expanded={open === spot.name}
              aria-controls={`spot-detail-${slug(spot.name)}`}
              onClick={() => setOpen(open === spot.name ? null : spot.name)}>
              {/* span.name like Downwind: an <h2> here kept UA heading
                  size/margins and no flex, so the pill sat beside the
                  name instead of at the card's right edge. */}
              <span className="name">{spot.name}
                {best && <span className={`window-line ${light(best.score)}`}>Best {dayFmt.format(best.h.time)} {fmtHour(best.h.time)}</span>}
              </span>
              <span className={`pill ${light(best?.score ?? 0)}`}>{best?.score ?? '—'}<small>{best ? verdict(best.score) : '—'}</small></span>
              <span className="chevron" aria-hidden>{open === spot.name ? '▾' : '▸'}</span>
            </button>
            <p className="meta">
              {best ? `${Math.round(best.h.windKn)} kn ${compass(best.h.windDir)} at best` : ''}
              {bestToday ? ` · today ${fmtHour(bestToday.h.time)} (${bestToday.score})` : ''}
              {current ? ` · now ${nowScore}` : ''}
            </p>
            {days.map((day) => (
              <div className="strip-row" key={day.key}>
                <span className="strip-day">{day.key === dayKey(new Date()) ? 'Today'
                  : day.key === dayKey(new Date(Date.now() + 86400_000)) ? 'Tomorrow'
                  : compactDayFmt.format(day.date)}</span>
                <div className="strip">
                  {Array.from({ length: 24 }, (_, hr) => {
                    const cell = scored.find(({ h }) => dayKey(h.time) === day.key && nzHour(h.time) === hr);
                    return cell ? (
                      <span key={hr} className={`cell ${light(cell.score)}${cell.h.isDay ? '' : ' night'}`}
                        title={`${day.label} ${fmtHour(cell.h.time)} · ${Math.round(cell.h.windKn)} kn ${compass(cell.h.windDir)} · tide ${cell.h.tide} · score ${cell.score}`} />
                    ) : <span key={hr} className="cell empty" />;
                  })}
                  {day.key === dayKey(new Date()) && (
                    <span className="now-marker" title={`Now — ${nowScore}`}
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
            {open === spot.name && (
              <div className="detail" id={`spot-detail-${slug(spot.name)}`}>
                {best && <p className="meta">Best upcoming {dayFmt.format(best.h.time)} {fmtHour(best.h.time)} · {Math.round(best.h.windKn)} kn {compass(best.h.windDir)} · tide {best.h.tide}{tideSince(best.h) ? ` (${tideSince(best.h)})` : ''} · score {best.score}</p>}
                <p>{spot.notes}</p>
                <p><a href={`https://www.google.com/maps?q=${spot.lat},${spot.lng}`} target="_blank" rel="noreferrer">Open in Google Maps ↗</a></p>
              </div>
            )}
          </article>
            ))}
          </div>
        ))}
      </div>
      <footer>Best in no or little wind; mid wind from a good direction can still work, very high wind rates low everywhere. Forecast data by <a href="https://open-meteo.com">Open-Meteo</a> (CC BY 4.0; free tier is non-commercial). Tide from LINZ harmonic constituents (CC BY 4.0), computed locally; not for navigation. Scores are estimates — check depth and other water users before starting.</footer>
    </main>
  );
}
