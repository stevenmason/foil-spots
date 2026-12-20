import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchForecast, type Hour } from './weather';
import { light } from './scoring';
import { cssVar } from './theme';
import WindGraph from './WindGraph';

// Pump foil / dock start spots around Tauranga (Steven's map, Dec 2026).
// All work best in no/little wind; mid wind from a good direction can
// still rate well, very high wind rates low everywhere.
interface Spot {
  name: string; lat: number; lng: number; notes: string;
  // Wind directions (from, degrees) that shelter/help; empty = any.
  goodWind?: [number, number][];
  badWind?: [number, number][];
  tide: 'high-best' | 'high-only' | 'any';
}
const SPOTS: Spot[] = [
  { name: 'Tauranga Marina', lat: -37.673862, lng: 176.1775893, tide: 'high-best',
    badWind: [[225, 315]],
    notes: 'Well sheltered spot on non-westerly wind. Works on any tide, 1 hour either side of high is best. Start from the long dock wrapping the marina.' },
  { name: 'Tauranga Strand', lat: -37.682666, lng: 176.171151, tide: 'high-best',
    goodWind: [[225, 315]],
    notes: 'Beginner friendly dock start. Best on westerly wind and slack tide; 1 hour either side of high best, low works but water can be murky. Busy in summer with people jumping off the wharf. Four wharfs to foil between.' },
  { name: 'Salisbury Wharf', lat: -37.6402702, lng: 176.1809562, tide: 'high-only',
    goodWind: [[45, 135]],
    notes: 'Best at high tide, too shallow at low. Drop start works best, difficult for beginners. Best on easterly wind. Very busy with kids swimming in summer.' },
  { name: 'Leisure Island Rock Start', lat: -37.6313901, lng: 176.1840826, tide: 'any',
    badWind: [[315, 405]],
    notes: 'Very difficult start, difficulty changes with tide; spots on both sides of the island. Fun during small swell. Non-northerly wind best. Any tide, change which rock you start from.' },
  { name: 'Sulphur Point Boat Ramp', lat: -37.6707459, lng: 176.1644089, tide: 'high-best',
    badWind: [[270, 405]],
    notes: 'Best on slack tide as tide rips through here; high best for water clarity. Best on non north/west wind.' },
];

// How strongly a direction counts as in a good/bad range: full inside
// the stated range, tapering to nothing 20° outside it. Shelter doesn't
// switch on at a compass point — a binary in/out dropped Marina 18
// points when the wind crossed 224° → 225° at 12 kn (and lifted Strand
// 12 points at the same crossing), the direction twin of the 5 kn
// cliff the dirFactor ramp below already smooths. Scores inside the
// stated ranges are unchanged; only the approach to the edge softens.
function rangeWeight(dir: number, ranges?: [number, number][]): number {
  if (!ranges) return 0;
  let best = 0;
  for (const [a, b] of ranges) {
    // Ranges may wrap past 360 (315–405 = NW through N to NE), so try
    // the direction either side of the wrap and keep the nearest:
    // shifting only when dir < a put 314° at 674°, 269° outside that
    // range instead of 1° below its start.
    for (const d of [dir, dir + 360, dir - 360]) {
      const outside = d < a ? a - d : d > b ? d - b : 0;
      best = Math.max(best, Math.max(0, 1 - outside / 20));
    }
  }
  return best;
}

export function scoreSpot(spot: Spot, h: Hour): number {
  // Calm is king: full marks to ~5 kn, fading through mid wind,
  // poor in very high wind.
  let score = h.windKn <= 5 ? 100
    : h.windKn <= 12 ? 100 - (h.windKn - 5) * 4
    : h.windKn <= 20 ? 72 - (h.windKn - 12) * 4
    : Math.max(5, 40 - (h.windKn - 20) * 3);
  // Mid wind from a good direction helps (shelter/assist); bad direction
  // hurts. Ramp the modifier in from 5 to 10 kn: applying it in full the
  // moment wind passes 5 kn dropped a bad-direction spot ~18 points for
  // a 0.1 kn change (Marina in a westerly: 100 at 5.0 kn, 82 at 5.1).
  const dirFactor = Math.max(0, Math.min(1, (h.windKn - 5) / 5));
  if (dirFactor > 0) {
    score += 12 * dirFactor * rangeWeight(h.windDir, spot.goodWind);
    score -= 18 * dirFactor * rangeWeight(h.windDir, spot.badWind);
  }
  // Tide: near high best; high-only spots are unusable near low.
  // "Approaching" must be gated on tide direction: hoursSinceLow keeps
  // counting past high (and vice versa), so a bare `>= 5` stayed true
  // for most of the cycle — high-best spots got -12 mid-incoming and
  // +5 on the way down to low, and Salisbury was capped at 15 in the
  // hour before high, its best hour. Both sentinels (99) means the
  // tide direction is unknown, so neither window applies.
  const sinceHigh = h.hoursSinceHigh, sinceLow = h.hoursSinceLow;
  const tideKnown = sinceHigh < 99 || sinceLow < 99;
  const nearHigh = tideKnown && (sinceHigh <= 1 || (h.tide === 'incoming' && sinceLow >= 5));
  const nearLow = tideKnown && (sinceLow <= 1 || (h.tide === 'outgoing' && sinceHigh >= 5));
  if (spot.tide === 'high-only' && nearLow) score = Math.min(score, 15);
  else if (spot.tide !== 'any') score += nearHigh ? 5 : nearLow ? -12 : 0;
  return Math.max(0, Math.min(100, Math.round(score)));
}

const fmtHour = (d: Date) => new Intl.DateTimeFormat('en-NZ', { hour: 'numeric', hourCycle: 'h12', timeZone: 'Pacific/Auckland' }).format(d).toLowerCase().replace(' ', '');

const dayFmt = new Intl.DateTimeFormat('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Pacific/Auckland' });
// Strip labels share downwind's narrow label column: "Mon, 21 Dec"
// overflowed it on phones and was clipped by the cells.
const stripDayFmt = new Intl.DateTimeFormat('en-NZ', { weekday: 'short', day: 'numeric', timeZone: 'Pacific/Auckland' });
const verdict = (score: number) => score >= 70 ? 'ON' : score >= 40 ? 'MARGINAL' : 'OFF';
const compass = (deg: number) => ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'][Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];

// NZ calendar-day key, so "today" is Tauranga's today even if the
// viewer's device is in another timezone (matches Downwind).
const nzDateFmt = new Intl.DateTimeFormat('en-NZ', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Pacific/Auckland' });
const dayKey = (d: Date): string => {
  const parts = Object.fromEntries(nzDateFmt.formatToParts(d).map((x) => [x.type, x.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};
const nzHourFmt = new Intl.DateTimeFormat('en-NZ', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Pacific/Auckland' });
const nzMinuteFmt = new Intl.DateTimeFormat('en-NZ', { minute: 'numeric', timeZone: 'Pacific/Auckland' });
const nzHour = (d: Date) => Number(nzHourFmt.format(d)) % 24;
const clockFmt = new Intl.DateTimeFormat('en-NZ', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Pacific/Auckland' });
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

// Same Right-now circles as the downwind page: wind arrow pointing where
// the wind is heading, tide as a wave fill inside the disc.
function WindCircle({ fromDeg, windKn }: { fromDeg: number; windKn: number }) {
  const scale = 0.6 + Math.min(1, windKn / 30) * 0.7;
  return (
    <span className="kpi-icon" aria-hidden>
      <svg className="dir-arrow" width={34} height={34} viewBox="0 0 24 24"
        style={{ transform: `rotate(${(fromDeg + 180) % 360}deg) scale(${scale})`, opacity: 0.45 + Math.min(1, windKn / 30) * 0.55, color: cssVar('accent-2') }}>
        <path d="M12 2 L17 14 L12 11 L7 14 Z" fill="currentColor" />
        <rect x="11" y="11" width="2" height="9" fill="currentColor" />
      </svg>
    </span>
  );
}
function TideCircle({ levelM, tide }: { levelM: number; tide: 'incoming' | 'outgoing' }) {
  const pct = Math.max(4, Math.min(96, ((levelM + 1.1) / 2.2) * 100));
  const y = 56 - (pct / 100) * 56;
  return (
    <span className="kpi-icon tide-circle" aria-hidden>
      <svg viewBox="0 0 56 56" width="56" height="56">
        <defs><clipPath id="pump-tide-clip"><circle cx="28" cy="28" r="28" /></clipPath></defs>
        <g clipPath="url(#pump-tide-clip)">
          <path className="tide-wave" d={`M0 ${y} Q 14 ${y - 5} 28 ${y} T 56 ${y} V56 H0 Z`} />
        </g>
      </svg>
      <span className="tide-circle-arrow">{tide === 'incoming' ? '▲' : '▼'}</span>
    </span>
  );
}
// hoursSinceLow/High is 99 when no tide extremum exists in the series.
const tideKnown = (h: Hour) => h.hoursSinceLow < 99 || h.hoursSinceHigh < 99;
const tideSince = (h: Hour): string | null => {
  const since = h.tide === 'incoming' ? h.hoursSinceLow : h.hoursSinceHigh;
  return since >= 99 ? null : `~${since}h after ${h.tide === 'incoming' ? 'low' : 'high'}`;
};

// Desktop list layout breakpoint, matching the CSS in styles.css
// (same hook as Downwind).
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

export default function Pump() {
  const forecast = useQuery({
    queryKey: ['forecast'],
    queryFn: fetchForecast,
    staleTime: 30 * 60_000,
    // Same as Downwind: a tab left open otherwise keeps showing the
    // morning's "Right now" until manually refreshed.
    refetchInterval: 30 * 60_000,
    select: (d) => ({
      harbour: d.harbour.map((h) => ({ ...h, time: new Date(h.time) })),
      coast: d.coast.map((h) => ({ ...h, time: new Date(h.time) })),
    }),
  });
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
  const upcoming = hours.filter((h) => h.time.getTime() + 3600_000 > now);
  // Nearest forecast hour, not upcoming[0] (the current clock hour's
  // start): at 7:59pm that labelled the 7pm conditions "Right now"
  // while 8pm was a minute away. Downwind already does this.
  const current = upcoming.reduce<Hour | undefined>((a, b) =>
    !a || Math.abs(b.time.getTime() - now) < Math.abs(a.time.getTime() - now) ? b : a, undefined);
  const board = SPOTS.map((spot) => {
    const scored = upcoming.map((h) => ({ h, score: scoreSpot(spot, h) }));
    const daylight = scored.filter(({ h }) => h.isDay);
    const best = [...daylight].sort((a, b) => b.score - a.score)[0];
    const bestToday = daylight.filter(({ h }) => dayKey(h.time) === dayKey(new Date()))
      .sort((a, b) => b.score - a.score)[0];
    return { spot, scored, best, bestToday, nowScore: current ? scoreSpot(spot, current) : 0 };
  }).sort((a, b) => (b.best?.score ?? 0) - (a.best?.score ?? 0));
  const bestNow = [...board].sort((a, b) => b.nowScore - a.nowScore)[0];
  const bestToday = board.filter((b) => b.bestToday)
    .sort((a, b) => (b.bestToday?.score ?? 0) - (a.bestToday?.score ?? 0))[0];
  // Group by NZ calendar date (not display label) so rows never merge.
  const dayRows: { key: string; label: string; date: Date }[] = [];
  for (const h of upcoming) {
    const key = dayKey(h.time);
    if (!dayRows.some((d) => d.key === key)) dayRows.push({ key, label: dayFmt.format(h.time), date: h.time });
  }
  const days = dayRows.slice(0, 4);
  // Scroll after the expansion renders, not before: opening this card
  // (and closing one above it) shifts the target, so scrolling in the
  // click handler landed at the pre-expansion position.
  const [pendingJump, setPendingJump] = useState<string | null>(null);
  useEffect(() => {
    if (!pendingJump) return;
    document.getElementById(`spot-${slug(pendingJump)}`)?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start',
    });
    setPendingJump(null);
  }, [pendingJump]);
  const jumpTo = (name: string) => { setOpen(name); setPendingJump(name); };
  const deepLinkRef = useRef(open);
  useEffect(() => {
    if (deepLinkRef.current && forecast.data) {
      setPendingJump(deepLinkRef.current);
      deepLinkRef.current = null;
    }
  }, [forecast.data]);
  return (
    <main>
      <p className="crumbs"><Link to="/">Foil Spots</Link> / <Link to="/tauranga">Tauranga</Link> / Dock start / pump foil</p>
      <h1>Tauranga Dock Start / Pump Foil</h1>
      {current && bestNow && (
        <section className="overview" aria-label="Right now overview">
          <div className="ov-head"><span>Right now</span>
              {forecast.dataUpdatedAt > 0 && <small className="updated">updated {dayKey(new Date(forecast.dataUpdatedAt)) === dayKey(new Date()) ? clockFmt.format(new Date(forecast.dataUpdatedAt)) : `${dayFmt.format(new Date(forecast.dataUpdatedAt))} ${clockFmt.format(new Date(forecast.dataUpdatedAt))}`}</small>}</div>
          <div className="ov-grid ov-grid-3">
            <div className="kpi"><WindCircle fromDeg={current.windDir} windKn={current.windKn} /><span className="ov-label">Wind</span>
              <strong>{Math.round(current.windKn)} kn {compass(current.windDir)}</strong>
              <small>{Math.round(current.windDir)}° · gusting {Math.round(current.gustKn)} kn</small></div>
            <div className="kpi">{tideKnown(current)
              ? <><TideCircle levelM={current.seaLevelM} tide={current.tide} /><span className="ov-label">Tide</span><strong>{current.tide}</strong><small>{tideSince(current) ?? ''}</small></>
              : <><span className="kpi-icon">—</span><span className="ov-label">Tide</span><strong>—</strong><small>no sea-level data</small></>}</div>
            <div className="kpi"><span className={`kpi-icon kpi-score ${light(bestNow.nowScore)}`}>{bestNow.nowScore}</span>
              <span className="ov-label">Best right now{current.isDay ? '' : ' (night)'}</span><strong>{bestNow.spot.name}</strong>
              <small><span className={`score-chip ${light(bestNow.nowScore)}`}>{verdict(bestNow.nowScore)}</span></small></div>
          </div>
          <div className="ov-foot">
            {bestToday?.bestToday && <p className="best-bet">Best today: <button type="button" className="jump-link" onClick={() => jumpTo(bestToday.spot.name)}>{bestToday.spot.name}</button>
              <small className="best-sub">{fmtHour(bestToday.bestToday.h.time)} · score {bestToday.bestToday.score}</small></p>}
            {board[0]?.best && <p className="best-bet">Best upcoming: <button type="button" className="jump-link" onClick={() => jumpTo(board[0].spot.name)}>{board[0].spot.name}</button>
              <small className="best-sub">{dayFmt.format(board[0].best.h.time)} {fmtHour(board[0].best.h.time)} · score {board[0].best.score}</small></p>}
            <p className="best-bet"><a className="jump-link" href="https://www.port-tauranga.co.nz/cameras/potsum.jpg" target="_blank" rel="noreferrer"
              onClick={(e) => { e.currentTarget.href = `https://www.port-tauranga.co.nz/cameras/potsum.jpg?t=${Date.now()}`; }}>Live harbour data ↗</a></p>
          </div>
          <WindGraph hours={hours} />
        </section>
      )}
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
              <span className="name">{spot.name}</span>
              <span className={`pill ${light(best?.score ?? 0)}`}>{best?.score ?? '—'}<small>{best ? verdict(best.score) : '—'}</small></span>
              <span className="chevron" aria-hidden>{open === spot.name ? '▾' : '▸'}</span>
            </button>
            <p className="meta">
              {best ? `Best ${dayFmt.format(best.h.time)} ${fmtHour(best.h.time)} · ${Math.round(best.h.windKn)} kn ${compass(best.h.windDir)}` : ''}
              {bestToday ? ` · today ${fmtHour(bestToday.h.time)} (${bestToday.score})` : ''}
              {current ? ` · now ${nowScore}` : ''}
            </p>
            {days.map((day) => (
              <div className="strip-row" key={day.key}>
                <span className="strip-day">{day.key === dayKey(new Date()) ? 'Today'
                  : day.key === dayKey(new Date(Date.now() + 86400_000)) ? 'Tomorrow'
                  : stripDayFmt.format(day.date)}</span>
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
                      style={{ left: `${((nzHour(new Date()) + Number(nzMinuteFmt.format(new Date())) / 60) / 24) * 100}%` }} />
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
      <footer>Best in no or little wind; mid wind from a good direction can still work, very high wind rates low everywhere. Forecast data by <a href="https://open-meteo.com">Open-Meteo</a> (CC BY 4.0; free tier is non-commercial). Tide timing is modelled, not official LINZ predictions. Scores are estimates — check depth and other water users before starting.</footer>
    </main>
  );
}
